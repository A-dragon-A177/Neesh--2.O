import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface CallButtonProps {
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  tone?: "dark" | "white" | "red" | "lime";
  pressed?: boolean;
  disabled?: boolean;
  big?: boolean;
}

const TONE = {
  dark: "bg-white/15 text-white hover:bg-white/25",
  white: "bg-white text-neutral-950 hover:bg-white/90",
  red: "bg-red-600 text-white hover:bg-red-700",
  lime: "bg-brand text-brand-foreground hover:bg-brand-hover",
};

/** Round button with its name under it. */
export function CallButton({ label, icon: Icon, onClick, tone = "dark", pressed, disabled, big }: CallButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      disabled={disabled}
      className="group flex w-16 flex-col items-center gap-2 text-[13px] font-semibold text-white outline-none disabled:opacity-60"
    >
      <span
        className={cn(
          "flex items-center justify-center rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-white group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-neutral-950",
          big ? "h-[72px] w-[72px]" : "h-14 w-14",
          TONE[tone],
        )}
      >
        <Icon className={big ? "h-7 w-7" : "h-6 w-6"} aria-hidden="true" />
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

/** Plays a live picture. React cannot set a stream as an attribute. */
export function StreamVideo({ stream, tracks, muted, mirrored, className }: { stream: MediaStream; tracks?: number; muted?: boolean; mirrored?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    void video.play().catch(() => {});
  }, [stream, tracks]);
  return <video ref={ref} autoPlay playsInline muted={muted} aria-hidden="true" className={cn(mirrored && "-scale-x-100", className)} />;
}
