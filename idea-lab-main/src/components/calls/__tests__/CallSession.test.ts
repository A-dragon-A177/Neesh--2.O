import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ on: true }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => native.on } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/videoCallApi", () => ({ beatCall: vi.fn() }));

import { CallSession } from "../CallSession";

class Track extends EventTarget {
  readyState = "live";
  enabled = true;
  constructor(public kind: string) {
    super();
  }
  stop() {
    this.readyState = "ended";
  }
}
class Stream {
  constructor(private list: Track[] = []) {}
  getTracks = () => this.list;
  getVideoTracks = () => this.list.filter((t) => t.kind === "video");
  getAudioTracks = () => this.list.filter((t) => t.kind === "audio");
  addTrack = (t: Track) => void this.list.push(t);
  removeTrack = (t: Track) => void (this.list = this.list.filter((x) => x !== t));
}

const show = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};
const settle = () => new Promise((r) => setTimeout(r, 10));
const getUserMedia = vi.fn();
let session: CallSession;
let camera: Track;

beforeEach(() => {
  native.on = true;
  getUserMedia.mockReset().mockImplementation(async ({ video }) => new Stream([new Track(video ? "video" : "audio")]));
  vi.stubGlobal("MediaStream", Stream);
  vi.stubGlobal("RTCPeerConnection", class { getTransceivers = () => []; close = () => {}; });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  camera = new Track("video");
  session = new CallSession({ callId: "c", iceServers: [], backup: false, closesAt: null }, true, new Stream([new Track("audio"), camera]) as unknown as MediaStream, () => {}, () => {});
});
afterEach(() => {
  session.end();
  show("visible");
  vi.unstubAllGlobals();
});

describe("CallSession camera", () => {
  it("turns off when the person leaves the app and back on when they return", async () => {
    show("hidden");
    await settle();
    expect(session.view.cameraOn).toBe(false);
    show("visible");
    await settle();
    expect(session.view.cameraOn).toBe(true);
    expect(session.view.local.getVideoTracks()).toHaveLength(1);
  });

  it("comes back even after a very quick switch", async () => {
    show("hidden");
    show("visible");
    await settle();
    expect(session.view.cameraOn).toBe(true);
    expect(session.view.local.getVideoTracks()[0].readyState).toBe("live");
  });

  it("stays off if the person had turned it off", async () => {
    await session.setCamera(false);
    show("hidden");
    show("visible");
    await settle();
    expect(session.view.cameraOn).toBe(false);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("keeps running when a computer user changes tabs", async () => {
    native.on = false;
    show("hidden");
    await settle();
    expect(session.view.cameraOn).toBe(true);
  });

  it("gets a stopped microphone back and keeps it muted", async () => {
    session.view.micOn = false;
    session.view.local.getAudioTracks()[0].stop();
    show("visible");
    await settle();
    const mic = session.view.local.getAudioTracks();
    expect(mic).toHaveLength(1);
    expect([mic[0].readyState, mic[0].enabled]).toEqual(["live", false]);
  });
});
