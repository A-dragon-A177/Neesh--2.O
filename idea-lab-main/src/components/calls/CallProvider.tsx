import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { isHuddlesEnabled } from "@/lib/featureFlags";
import { acceptCall, callErrorText, declineCall, endCall, getCallStatus, startCall, type CallStatus } from "@/lib/videoCallApi";
import { CallContext } from "./callContext";
import type { CallSession, CallView, EndReason } from "./CallSession";
import { startRing } from "./ring";

const CallScreen = lazy(() => import("./CallScreen"));
const RingScreen = lazy(() => import("./RingScreen"));

/** Loads only when someone really calls. */
const loadSession = () => import("./CallSession");

type Now =
  | { step: "idle" }
  | { step: "incoming"; callId: string; huddleId: string; joining?: boolean }
  | { step: "outgoing"; callId: string | null; huddleId: string; name: string }
  | { step: "talking"; callId: string; huddleId: string; closesAt: string | null; session: CallSession };

const OFF: CallStatus = { enabled: false, listen: false, incoming: null };
const IDLE: Now = { step: "idle" };

const GOODBYE: Record<EndReason, string> = {
  HANG_UP: "Call ended.",
  THEY_LEFT: "The other person left the call.",
  NO_CONNECTION: "We could not connect you. One of your networks may block video calls. Try another Wi-Fi or mobile data, or use the chat.",
  LOST: "The connection was lost. You can call again.",
  TIME_UP: "The call time is over.",
};

/** Sits above every page, so a call rings anywhere in Neesh and goes on while you move between pages. */
export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [status, setStatus] = useState<CallStatus>(OFF);
  const [now, setNowState] = useState<Now>(IDLE);
  const [view, setView] = useState<CallView | null>(null);
  const [preview, setPreview] = useState<MediaStream>();
  const [countedHuddle, setCountedHuddle] = useState<string | null>(null);
  const nowRef = useRef<Now>(IDLE);
  const checkedAt = useRef(0);
  const current = () => nowRef.current;

  const setNow = useCallback((next: Now) => {
    nowRef.current = next;
    setNowState(next);
  }, []);

  const showIncoming = useCallback(
    (callId: string, huddleId: string) => {
      if (nowRef.current.step === "idle") setNow({ step: "incoming", callId, huddleId });
    },
    [setNow],
  );

  const check = useCallback(
    async (force = false) => {
      if (!userId || !isHuddlesEnabled() || (!force && Date.now() - checkedAt.current < 60_000)) return;
      checkedAt.current = Date.now();
      try {
        const next = await getCallStatus();
        setStatus(next);
        if (next.incoming) showIncoming(next.incoming.id, next.incoming.huddleId);
      } catch {
        // Calls stay hidden until the server answers.
      }
    },
    [userId, showIncoming],
  );

  // Opening a Huddle always checks, for example after tapping the phone alert.
  useEffect(() => {
    void check(pathname.startsWith("/huddles/"));
  }, [check, pathname]);

  useEffect(() => {
    const back = () => document.visibilityState === "visible" && void check(nowRef.current.step === "idle");
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [check]);

  const finish = useCallback(
    (message?: string) => {
      setNow(IDLE);
      setView(null);
      setPreview(undefined);
      if (message) toast(message);
    },
    [setNow],
  );

  // Listening costs one of the free live connections, so only people with an open Huddle do it.
  const listening = Boolean(userId && status.enabled && (status.listen || now.step !== "idle"));
  useEffect(() => {
    if (!listening || !userId) return;
    const onRow = ({ new: row }: { new: Record<string, string> }) => {
      const at = nowRef.current;
      if (row.status === "RINGING" && row.callee_id === userId) return showIncoming(row.id, row.huddle_id);
      if (at.step === "idle" || at.callId !== row.id) return;
      if (at.step === "incoming" && !at.joining && row.status !== "RINGING") finish();
      if (at.step === "outgoing" && row.status === "DECLINED") finish("They cannot talk right now. Send a message in the chat.");
      if (at.step === "talking" && row.status === "ENDED") at.session.end("THEY_LEFT");
    };
    const channel = supabase
      .channel(`calls-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "huddle_calls", filter: `callee_id=eq.${userId}` }, onRow)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "huddle_calls", filter: `caller_id=eq.${userId}` }, onRow)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [listening, userId, showIncoming, finish]);

  // Ringing stops by itself.
  const ringingId = now.step === "incoming" && !now.joining ? now.callId : null;
  const callingHuddle = now.step === "outgoing" ? now.huddleId : null;
  useEffect(() => {
    if (!ringingId && !callingHuddle) return;
    const quiet = startRing(Boolean(ringingId));
    const timer = window.setTimeout(() => ringingId && finish(), 50_000);
    return () => {
      quiet();
      clearTimeout(timer);
    };
  }, [ringingId, callingHuddle, finish]);

  // Closing the page hangs up. Otherwise the other person would look at a frozen picture.
  useEffect(() => {
    const leave = () => {
      const at = nowRef.current;
      if (at.step === "talking") at.session.end();
      else if (at.step === "outgoing" && at.callId) void endCall(at.callId).catch(() => {});
    };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  const signedOutCleanup = useRef(userId);
  useEffect(() => {
    if (signedOutCleanup.current === userId) return;
    signedOutCleanup.current = userId;
    if (nowRef.current.step === "talking") nowRef.current.session.end();
    checkedAt.current = 0;
    setStatus(OFF);
    setNow(IDLE);
    void check(true);
  }, [userId, check, setNow]);

  const join = useCallback(
    async (setup: Awaited<ReturnType<typeof acceptCall>>, caller: boolean, media: MediaStream) => {
      const { CallSession } = await loadSession();
      const { callId, huddleId } = setup;
      const session = new CallSession(
        setup,
        caller,
        media,
        (next) => {
          setView(next);
          if (next.counted) setCountedHuddle(huddleId);
        },
        (reason) => {
          const at = nowRef.current;
          if (at.step !== "idle" && at.callId === callId) finish(GOODBYE[reason]);
          void endCall(callId).catch(() => {});
        },
      );
      return session;
    },
    [finish],
  );

  const call = useCallback(
    async (huddleId: string, name: string) => {
      if (nowRef.current.step !== "idle") return;
      setNow({ step: "outgoing", callId: null, huddleId, name });
      const still = () => current().step === "outgoing";
      let media: MediaStream | null = null;
      const drop = () => media?.getTracks().forEach((t) => t.stop());
      try {
        const { openMedia } = await loadSession();
        media = await openMedia();
        if (!still()) return drop();
        setPreview(media);
        const setup = await startCall(huddleId);
        if (!still()) {
          drop();
          return void endCall(setup.callId).catch(() => {});
        }
        setNow({ step: "outgoing", callId: setup.callId, huddleId, name });

        const answered = await waitForAnswer(setup.callId, setup.ringSeconds, still);
        if (!still()) return drop();
        if (!answered) {
          drop();
          void endCall(setup.callId).catch(() => {});
          return finish("No answer. They will see that you called.");
        }
        const session = await join({ ...setup, huddleId }, true, media);
        setView(session.view);
        setNow({ step: "talking", callId: setup.callId, huddleId, closesAt: setup.closesAt, session });
        await session.open();
      } catch (err) {
        drop();
        const at = current();
        if (at.step === "outgoing" && at.callId) void endCall(at.callId).catch(() => {});
        if (at.step !== "idle") finish();
        const busy = (err as { data?: { error?: string } })?.data?.error === "CALL_ALREADY_ON";
        if (busy) return void check(true);
        toast.error((err as { status?: number })?.status || !(err instanceof Error) ? callErrorText(err) : err.message);
      }
    },
    [setNow, join, finish, check],
  );

  const answer = useCallback(async () => {
    const at = nowRef.current;
    if (at.step !== "incoming" || at.joining) return;
    setNow({ ...at, joining: true });
    let media: MediaStream | null = null;
    try {
      const { openMedia } = await loadSession();
      media = await openMedia();
      const setup = await acceptCall(at.callId);
      if (current().step !== "incoming") {
        media.getTracks().forEach((t) => t.stop());
        return void endCall(at.callId).catch(() => {});
      }
      const session = await join(setup, false, media);
      setView(session.view);
      setNow({ step: "talking", callId: at.callId, huddleId: at.huddleId, closesAt: setup.closesAt, session });
      if (!window.location.pathname.startsWith(`/huddles/${at.huddleId}`)) navigate(`/huddles/${at.huddleId}`);
      await session.open();
    } catch (err) {
      media?.getTracks().forEach((t) => t.stop());
      const known = Boolean((err as { status?: number })?.status);
      // Without a microphone they cannot answer, so the caller should not keep waiting.
      if (!known) void declineCall(at.callId).catch(() => {});
      finish();
      toast.error(known || !(err instanceof Error) ? callErrorText(err) : err.message);
    }
  }, [setNow, join, finish, navigate]);

  const decline = useCallback(() => {
    const at = nowRef.current;
    if (at.step !== "incoming") return;
    void declineCall(at.callId).catch(() => {});
    finish();
  }, [finish]);

  const cancel = useCallback(() => {
    const at = nowRef.current;
    if (at.step !== "outgoing") return;
    preview?.getTracks().forEach((t) => t.stop());
    if (at.callId) void endCall(at.callId).catch(() => {});
    finish();
  }, [finish, preview]);

  const value = useMemo(
    () => ({ enabled: status.enabled, busy: now.step !== "idle", countedHuddle, call: (id: string, name: string) => void call(id, name) }),
    [status.enabled, now.step, countedHuddle, call],
  );

  return (
    <CallContext.Provider value={value}>
      {children}
      <Suspense fallback={null}>
        {now.step === "incoming" && <RingScreen incoming joining={now.joining} onAnswer={answer} onDecline={decline} />}
        {now.step === "outgoing" && <RingScreen name={now.name} preview={preview} onDecline={cancel} />}
        {now.step === "talking" && view && (
          <CallScreen session={now.session} view={view} closesAt={now.closesAt} onOpenChat={() => navigate(`/huddles/${now.huddleId}`)} />
        )}
      </Suspense>
    </CallContext.Provider>
  );
}

/** True once the other person answers. The live update is quick; asking every 3 seconds covers a lost one. */
async function waitForAnswer(callId: string, seconds: number, still: () => boolean): Promise<boolean> {
  const stopAt = Date.now() + seconds * 1000;
  let active = false;
  const channel = supabase
    .channel(`answer-${callId}`)
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "huddle_calls", filter: `id=eq.${callId}` }, ({ new: row }: { new: { status?: string } }) => {
      if (row.status === "ACTIVE") active = true;
    })
    .subscribe();
  let asked = Date.now();
  try {
    while (!active && still() && Date.now() < stopAt) {
      await new Promise((r) => setTimeout(r, 200));
      if (Date.now() - asked < 3000) continue;
      asked = Date.now();
      const { data } = await supabase.from("huddle_calls").select("status").eq("id", callId).maybeSingle();
      if (data?.status === "ACTIVE") active = true;
      else if (data && data.status !== "RINGING") return false;
    }
    return active;
  } finally {
    supabase.removeChannel(channel);
  }
}
