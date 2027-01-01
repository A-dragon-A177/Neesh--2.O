import { Capacitor } from "@capacitor/core";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { beatCall, type CallSetup } from "@/lib/videoCallApi";

/** About 1 Mbps each way with sound, so a backup call stays near 0.9 GB an hour. */
const MAX_VIDEO_BITS = 900_000;
const CONNECT_SECONDS = 30;
const BEAT_MS = 15_000;
const CHECK_MS = 5_000;
/** Below this the picture freezes, so the camera pauses and the voice goes on. */
const TOO_SLOW_BITS = 130_000;

export type CallPhase = "connecting" | "connected" | "reconnecting";
export type EndReason = "HANG_UP" | "THEY_LEFT" | "NO_CONNECTION" | "LOST" | "TIME_UP";

export interface CallView {
  phase: CallPhase;
  connectedAt: number | null;
  micOn: boolean;
  cameraOn: boolean;
  theirCameraOn: boolean;
  theirMicOn: boolean;
  weak: boolean;
  /** The call has run long enough to count for the Huddle. */
  counted: boolean;
  local: MediaStream;
  remote: MediaStream;
}

type Signal =
  | { type: "ready" | "restart" | "bye" }
  | { type: "offer" | "answer"; sdp: string }
  | { type: "ice"; candidate: RTCIceCandidateInit }
  | { type: "media"; camera: boolean; mic: boolean };

const cameraWish = (facing: "user" | "environment"): MediaTrackConstraints => ({
  facingMode: facing,
  width: { ideal: 960 },
  height: { ideal: 540 },
  frameRate: { ideal: 24, max: 30 },
});

const MIC_WISH: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/** Asks for the camera and microphone. Without a camera the call is voice only. Without a microphone there is no call. */
export async function openMedia(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot make video calls. Try the latest Chrome, Edge or Safari.");
  const audio = MIC_WISH;
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: cameraWish("user") });
  } catch {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio });
    } catch {
      throw new Error("Neesh cannot use your microphone. Allow the microphone and camera in your settings, then try again.");
    }
  }
}

/** One call between two people. The caller makes the offer once the other person is ready. */
export class CallSession {
  view: CallView;
  private pc: RTCPeerConnection;
  private channel: RealtimeChannel | null = null;
  private timers: number[] = [];
  private waiting = 0;
  private iceQueue: RTCIceCandidateInit[] = [];
  private work: Promise<void> = Promise.resolve();
  private lastOffer = "";
  private lastRestart = 0;
  private facing: "user" | "environment" = "user";
  private relayed = false;
  private slowChecks = 0;
  private cameraWork: Promise<void> = Promise.resolve();
  /** The phone took the camera because the person left the app. It comes back with them. */
  private cameraTaken = false;
  private over = false;

  constructor(
    private setup: CallSetup,
    private isCaller: boolean,
    media: MediaStream,
    private onChange: (view: CallView) => void,
    private onEnd: (reason: EndReason) => void,
  ) {
    this.view = {
      phase: "connecting",
      connectedAt: null,
      micOn: true,
      cameraOn: media.getVideoTracks().length > 0,
      theirCameraOn: true,
      theirMicOn: true,
      weak: false,
      counted: false,
      local: media,
      remote: new MediaStream(),
    };
    media.getVideoTracks().forEach((t) => this.watchCamera(t));
    document.addEventListener("visibilitychange", this.awayOrBack);
    this.pc = new RTCPeerConnection({ iceServers: setup.iceServers });
    this.pc.onicecandidate = ({ candidate }) => candidate && this.send({ type: "ice", candidate: candidate.toJSON() });
    this.pc.ontrack = ({ track }) => {
      this.view.remote.addTrack(track);
      this.update({});
    };
    this.pc.onconnectionstatechange = () => this.connectionChanged();
  }

  async open() {
    if (this.isCaller) {
      const { local } = this.view;
      this.pc.addTransceiver(local.getAudioTracks()[0], { direction: "sendrecv" });
      this.pc.addTransceiver(local.getVideoTracks()[0] ?? "video", { direction: "sendrecv", sendEncodings: [{ maxBitrate: MAX_VIDEO_BITS }] });
    }
    this.waitForConnection("NO_CONNECTION");
    await supabase.realtime.setAuth();
    if (this.over) return;
    this.channel = supabase
      .channel(`huddle-call:${this.setup.callId}`, { config: { private: true } })
      .on("broadcast", { event: "signal" }, ({ payload }) => {
        // One at a time, in the order they arrive.
        this.work = this.work.then(() => this.receive(payload as Signal)).catch((err) => console.warn("[call] signal:", err));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && !this.isCaller) this.send({ type: "ready" });
      });
    // The other person may still be joining, so keep saying hello until their offer comes.
    if (!this.isCaller) this.every(2000, () => !this.lastOffer && this.send({ type: "ready" }));
    this.every(BEAT_MS, () => void this.beat());
    this.every(CHECK_MS, () => void this.checkQuality());
  }

  setMic(on: boolean) {
    this.view.local.getAudioTracks().forEach((t) => (t.enabled = on));
    this.update({ micOn: on });
    this.sayMedia();
  }

  /** Turning the camera off also switches off its light. */
  setCamera(on: boolean): Promise<void> {
    this.cameraTaken = false;
    return this.queueCamera(on);
  }

  /** One change at a time. Leaving the app and coming straight back must not lose the second change. */
  private queueCamera(on: boolean): Promise<void> {
    const job = this.cameraWork.then(() => this.switchCamera(on));
    this.cameraWork = job.catch(() => {});
    return job;
  }

  private async switchCamera(on: boolean) {
    if (this.over || this.view.cameraOn === on) return;
    const { local } = this.view;
    if (!on) {
      await this.videoSender()?.replaceTrack(null);
      local.getVideoTracks().forEach((t) => (t.stop(), local.removeTrack(t)));
    } else {
      const fresh = (await navigator.mediaDevices.getUserMedia({ video: cameraWish(this.facing) })).getVideoTracks()[0];
      if (this.over) return fresh.stop();
      this.watchCamera(fresh);
      local.addTrack(fresh);
      await this.videoSender()?.replaceTrack(fresh);
      await this.limitVideo();
    }
    this.slowChecks = 0;
    this.update({ cameraOn: on, weak: false });
    this.sayMedia();
  }

  /** "ended" comes only when the system stops the camera, not when we do. */
  private watchCamera(track: MediaStreamTrack) {
    track.addEventListener("ended", () => this.cameraGone());
  }

  private cameraGone() {
    if (this.over || !this.view.cameraOn) return;
    this.cameraTaken = true;
    void this.queueCamera(false);
  }

  /** Android stops the camera of an app that is not on screen. Without this the other person sees a frozen picture. */
  private awayOrBack = () => {
    if (document.visibilityState === "hidden") {
      if (Capacitor.isNativePlatform()) this.cameraGone();
      return;
    }
    if (this.cameraTaken) {
      this.cameraTaken = false;
      void this.queueCamera(true).catch(() => {});
    }
    void this.repairMic();
  };

  private async repairMic() {
    const { local } = this.view;
    const old = local.getAudioTracks()[0];
    if (this.over || old?.readyState !== "ended") return;
    try {
      const fresh = (await navigator.mediaDevices.getUserMedia({ audio: MIC_WISH })).getAudioTracks()[0];
      if (this.over) return fresh.stop();
      fresh.enabled = this.view.micOn;
      local.removeTrack(old);
      local.addTrack(fresh);
      await this.pc.getTransceivers().find((t) => t.receiver.track.kind === "audio")?.sender.replaceTrack(fresh);
    } catch {
      this.setMic(false);
    }
  }

  /** Front or back camera. Phones can open only one at a time, so the old one closes first. */
  async flipCamera() {
    if (!this.view.cameraOn) return;
    this.facing = this.facing === "user" ? "environment" : "user";
    await this.setCamera(false);
    await this.setCamera(true);
  }

  get mirrored() {
    return this.facing === "user";
  }

  end(reason: EndReason = "HANG_UP") {
    if (this.over) return;
    if (reason !== "THEY_LEFT") this.send({ type: "bye" });
    this.over = true;
    this.timers.forEach((t) => clearInterval(t));
    clearTimeout(this.waiting);
    document.removeEventListener("visibilitychange", this.awayOrBack);
    this.view.local.getTracks().forEach((t) => t.stop());
    this.pc.close();
    const channel = this.channel;
    // A moment for "bye" to leave.
    if (channel) setTimeout(() => supabase.removeChannel(channel), 500);
    this.onEnd(reason);
  }

  private every(ms: number, run: () => void) {
    this.timers.push(window.setInterval(run, ms));
  }

  private update(change: Partial<CallView>) {
    if (this.over) return;
    this.view = { ...this.view, ...change };
    this.onChange(this.view);
  }

  private send(payload: Signal) {
    if (this.over) return;
    void this.channel?.send({ type: "broadcast", event: "signal", payload });
  }

  private sayMedia() {
    this.send({ type: "media", camera: this.view.cameraOn, mic: this.view.micOn });
  }

  private videoSender() {
    return this.pc.getTransceivers().find((t) => t.receiver.track.kind === "video")?.sender;
  }

  private async limitVideo() {
    const sender = this.videoSender();
    if (!sender) return;
    const params = sender.getParameters();
    if (!params.encodings?.length) params.encodings = [{}];
    params.encodings[0].maxBitrate = MAX_VIDEO_BITS;
    await sender.setParameters(params).catch(() => {});
  }

  private async offer(fresh: boolean) {
    await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart: fresh }));
    this.send({ type: "offer", sdp: this.pc.localDescription!.sdp });
  }

  private async receive(signal: Signal) {
    if (this.over) return;
    switch (signal.type) {
      case "ready":
        if (!this.isCaller) return;
        if (this.pc.signalingState === "have-local-offer") this.send({ type: "offer", sdp: this.pc.localDescription!.sdp });
        else if (!this.pc.remoteDescription) await this.offer(false);
        return;
      case "restart":
        if (this.isCaller && this.pc.signalingState === "stable") await this.offer(true);
        return;
      case "offer": {
        if (this.isCaller) return;
        // The caller repeats the offer when our answer got lost.
        if (signal.sdp !== this.lastOffer) {
          this.lastOffer = signal.sdp;
          await this.pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
          const { local } = this.view;
          for (const t of this.pc.getTransceivers()) {
            const track = t.receiver.track.kind === "audio" ? local.getAudioTracks()[0] : local.getVideoTracks()[0];
            t.direction = "sendrecv";
            if (t.sender.track !== (track ?? null)) await t.sender.replaceTrack(track ?? null);
          }
          await this.pc.setLocalDescription(await this.pc.createAnswer());
          await this.limitVideo();
          await this.addQueuedIce();
        }
        this.send({ type: "answer", sdp: this.pc.localDescription!.sdp });
        this.sayMedia();
        return;
      }
      case "answer":
        if (!this.isCaller || this.pc.signalingState !== "have-local-offer") return;
        await this.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
        await this.addQueuedIce();
        this.sayMedia();
        return;
      case "ice":
        if (!this.pc.remoteDescription) this.iceQueue.push(signal.candidate);
        else await this.pc.addIceCandidate(signal.candidate).catch(() => {});
        return;
      case "media":
        this.update({ theirCameraOn: signal.camera, theirMicOn: signal.mic });
        return;
      case "bye":
        this.end("THEY_LEFT");
    }
  }

  private async addQueuedIce() {
    for (const candidate of this.iceQueue.splice(0)) await this.pc.addIceCandidate(candidate).catch(() => {});
  }

  private waitForConnection(reason: EndReason) {
    clearTimeout(this.waiting);
    this.waiting = window.setTimeout(() => this.end(reason), CONNECT_SECONDS * 1000);
  }

  private connectionChanged() {
    const state = this.pc.connectionState;
    if (this.over) return;
    if (state === "connected") {
      clearTimeout(this.waiting);
      this.waiting = 0;
      this.update({ phase: "connected", connectedAt: this.view.connectedAt ?? Date.now() });
      this.sayMedia();
      void this.checkQuality().then(() => this.beat());
      return;
    }
    if (state !== "failed" && state !== "disconnected") return;
    if (this.view.connectedAt) {
      if (!this.waiting) this.waitForConnection("LOST");
      this.update({ phase: "reconnecting" });
    }
    this.restart();
  }

  /** Looks for a new way to reach the other person, for example after moving from Wi-Fi to mobile data. */
  private restart() {
    if (this.over || this.pc.connectionState === "connected" || Date.now() - this.lastRestart < 7000) return;
    this.lastRestart = Date.now();
    if (!this.isCaller) this.send({ type: "restart" });
    else if (this.pc.signalingState === "stable") this.work = this.work.then(() => this.offer(true)).catch(() => {});
  }

  private async beat() {
    if (this.over || this.pc.connectionState !== "connected") return;
    try {
      const { ended, counted } = await beatCall(this.setup.callId, this.relayed);
      if (ended) this.end("TIME_UP");
      else if (counted !== this.view.counted) this.update({ counted });
    } catch {
      // The next beat tries again.
    }
  }

  private async checkQuality() {
    if (this.over) return;
    if (this.view.phase === "reconnecting") return this.restart();
    if (this.pc.connectionState !== "connected") return;
    const stats = await this.pc.getStats();
    // The browser types leave these fields out.
    const all = new Map<string, Record<string, string & number>>();
    stats.forEach((s) => all.set(s.id, s));
    const transport = [...all.values()].find((s) => s.type === "transport" && s.selectedCandidatePairId);
    const pair = transport ? all.get(transport.selectedCandidatePairId) : [...all.values()].find((s) => s.type === "candidate-pair" && (s.selected || (s.nominated && s.state === "succeeded")));
    if (!pair) return;
    this.relayed = [pair.localCandidateId, pair.remoteCandidateId].some((id) => all.get(id)?.candidateType === "relay");

    // The first seconds always look slow while the phone is still measuring.
    const settled = this.view.connectedAt && Date.now() - this.view.connectedAt > 15_000;
    const slow = settled && this.view.cameraOn && pair.availableOutgoingBitrate > 0 && pair.availableOutgoingBitrate < TOO_SLOW_BITS;
    this.slowChecks = slow ? this.slowChecks + 1 : 0;
    if (this.slowChecks >= 3) {
      await this.setCamera(false);
      this.update({ weak: true });
    }
  }
}
