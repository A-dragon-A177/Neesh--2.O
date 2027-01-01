import { useEffect, useRef, useState } from "react";
import { Maximize2, MessageSquare, Mic, MicOff, PhoneOff, SwitchCamera, UserRound, Video, VideoOff } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CallButton, StreamVideo } from "./CallParts";
import type { CallSession, CallView } from "./CallSession";

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
};

interface CallScreenProps {
  session: CallSession;
  view: CallView;
  closesAt: string | null;
  onOpenChat: () => void;
}

/** The running call. It fills the screen, or shrinks to a small window while you use the chat. */
export default function CallScreen({ session, view, closesAt, onOpenChat }: CallScreenProps) {
  const [small, setSmall] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [canFlip, setCanFlip] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!small) ref.current?.focus();
  }, [small]);

  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    navigator.mediaDevices.enumerateDevices().then((all) => setCanFlip(all.filter((d) => d.kind === "videoinput").length > 1), () => {});
  }, []);

  // Keep the phone screen awake. The lock drops when the app is hidden, so ask again on return.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const hold = async () => {
      if (document.visibilityState !== "visible") return;
      lock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
      if (gone) void lock?.release();
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);

  const left = closesAt ? new Date(closesAt).getTime() - now : Infinity;
  const word = view.phase === "connecting" ? "Connecting" : view.phase === "reconnecting" ? "Reconnecting" : clock(now - (view.connectedAt ?? now));
  const showThem = view.phase !== "connecting" && view.theirCameraOn;
  const camera = (on: boolean) => session.setCamera(on).catch(() => toast.error("Neesh cannot use your camera. Allow it in your settings."));

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal={!small}
      aria-label="Video call"
      onKeyDown={(e) => e.key === "Escape" && setSmall(true)}
      className={cn(
        "fixed z-[110] overflow-hidden bg-neutral-950 text-white outline-none",
        small
          ? "bottom-[calc(96px+env(safe-area-inset-bottom,0px))] right-4 h-52 w-36 rounded-3xl border border-white/20 shadow-lg md:bottom-6 md:right-6 md:h-44 md:w-72"
          : "inset-0 flex flex-col",
      )}
    >
      {/* This stays in place when the window shrinks, so the sound never stops. */}
      <StreamVideo stream={view.remote} tracks={view.remote.getTracks().length} className={cn("absolute inset-0 h-full w-full", small ? "object-cover" : "object-contain", !showThem && "opacity-0")} />

      {!showThem && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-4 text-center">
          <span className={cn("flex items-center justify-center rounded-full bg-white/10", small ? "h-14 w-14" : "h-28 w-28")}>
            <UserRound className={small ? "h-7 w-7" : "h-12 w-12"} aria-hidden="true" />
          </span>
          {!small && view.phase !== "connecting" && <p className="text-base text-white/80">Their camera is off.</p>}
        </div>
      )}

      {small ? (
        <>
          <button type="button" onClick={() => setSmall(false)} aria-label="Open the call" className="absolute inset-0 flex items-start justify-between p-3 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand">
            <span className="rounded-full bg-black/60 px-2.5 py-1">{word}</span>
            <Maximize2 className="mt-1 h-4 w-4 drop-shadow" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => session.end()} aria-label="End call" className="absolute bottom-3 left-1/2 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full bg-red-600 outline-none hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-white">
            <PhoneOff className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          <div className="relative flex flex-wrap items-center gap-2 p-4" style={{ paddingTop: "calc(16px + env(safe-area-inset-top, 0px))" }}>
            <p role={view.phase === "connected" ? undefined : "status"} className="rounded-full bg-black/60 px-4 py-2 text-sm font-bold tabular-nums">
              {word}
            </p>
            {!view.theirMicOn && view.phase === "connected" && (
              <p className="flex items-center gap-1.5 rounded-full bg-black/60 px-4 py-2 text-sm font-semibold">
                <MicOff className="h-4 w-4" aria-hidden="true" /> They are muted
              </p>
            )}
            {view.counted && <p role="status" className="rounded-full bg-brand px-4 py-2 text-sm font-bold text-brand-foreground">This call counts</p>}
            {left < 5 * 60_000 && <p className="rounded-full bg-white px-4 py-2 text-sm font-bold tabular-nums text-neutral-950">Ends in {clock(left)}</p>}
          </div>

          {view.cameraOn && (
            <div className="absolute right-4 top-[calc(72px+env(safe-area-inset-top,0px))] h-40 w-28 overflow-hidden rounded-3xl border border-white/20 bg-neutral-900 shadow-lg md:h-36 md:w-60">
              <StreamVideo stream={view.local} tracks={view.local.getVideoTracks().length} muted mirrored={session.mirrored} className="h-full w-full object-cover" />
            </div>
          )}

          <div className="relative mt-auto space-y-4 bg-gradient-to-t from-black/80 to-transparent px-4 pt-10" style={{ paddingBottom: "calc(24px + env(safe-area-inset-bottom, 0px))" }}>
            {view.weak && (
              <p role="status" className="mx-auto w-fit rounded-3xl bg-white px-4 py-2 text-center text-sm font-semibold text-neutral-950">
                Your internet is slow, so your camera is off. They can still hear you.
              </p>
            )}
            <div className="mx-auto flex max-w-md justify-center gap-1 sm:gap-4">
              <CallButton label={view.micOn ? "Mute" : "Unmute"} icon={view.micOn ? Mic : MicOff} tone={view.micOn ? "dark" : "white"} onClick={() => session.setMic(!view.micOn)} />
              <CallButton label={view.cameraOn ? "Camera off" : "Camera on"} icon={view.cameraOn ? Video : VideoOff} tone={view.cameraOn ? "dark" : "white"} onClick={() => camera(!view.cameraOn)} />
              {canFlip && <CallButton label="Flip" icon={SwitchCamera} disabled={!view.cameraOn} onClick={() => session.flipCamera().catch(() => {})} />}
              <CallButton
                label="Chat"
                icon={MessageSquare}
                onClick={() => {
                  setSmall(true);
                  onOpenChat();
                }}
              />
              <CallButton label="End" icon={PhoneOff} tone="red" onClick={() => session.end()} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
