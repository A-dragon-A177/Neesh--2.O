import { useEffect, useRef } from "react";
import { Phone, PhoneOff, Video } from "lucide-react";
import { CallButton, StreamVideo } from "./CallParts";

interface RingScreenProps {
  incoming?: boolean;
  joining?: boolean;
  name?: string;
  preview?: MediaStream;
  onAnswer?: () => void;
  onDecline: () => void;
}

/** Someone is calling, or you are calling and waiting. */
export default function RingScreen({ incoming, joining, name, preview, onAnswer, onDecline }: RingScreenProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={incoming ? "alertdialog" : "dialog"}
      aria-modal="true"
      aria-labelledby="ring-title"
      className="fixed inset-0 z-[110] flex flex-col items-center justify-between bg-neutral-950 px-6 text-white outline-none"
      style={{ paddingTop: "calc(64px + env(safe-area-inset-top, 0px))", paddingBottom: "calc(48px + env(safe-area-inset-bottom, 0px))" }}
    >
      {preview && preview.getVideoTracks().length > 0 && <StreamVideo stream={preview} muted mirrored className="absolute inset-0 h-full w-full object-cover opacity-40" />}
      <div className="relative flex flex-col items-center gap-5 text-center">
        <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-brand text-brand-foreground">
          <span className="absolute inset-0 rounded-full bg-brand/40 motion-safe:animate-ping" aria-hidden="true" />
          <Video className="relative h-10 w-10" aria-hidden="true" />
        </span>
        <div>
          <h2 id="ring-title" className="text-3xl font-extrabold tracking-tight">
            {incoming ? "Video call" : `Calling the ${name}`}
          </h2>
          <p role="status" className="mt-2 text-base text-white/80">
            {joining ? "Joining" : incoming ? "Someone in your Huddle is calling you." : "Waiting for them to answer."}
          </p>
        </div>
      </div>

      <div className="relative flex gap-12">
        <CallButton label={incoming ? "Decline" : "Cancel"} tone="red" onClick={onDecline} icon={PhoneOff} big />
        {incoming && <CallButton label="Answer" tone="lime" onClick={onAnswer} icon={Phone} disabled={joining} big />}
      </div>
    </div>
  );
}
