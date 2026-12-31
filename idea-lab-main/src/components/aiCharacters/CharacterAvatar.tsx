import { cn } from "@/lib/utils";

/** Initials with an AI badge. Never a photo or a drawn face of anybody. */
export function CharacterAvatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("");
  return (
    <span
      aria-hidden="true"
      className={cn("relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-link font-extrabold text-white", className)}
    >
      {initials}
      <span className="absolute -bottom-1 -right-1 rounded-md border-2 border-card bg-brand px-1 text-[11px] font-extrabold leading-4 text-brand-foreground">AI</span>
    </span>
  );
}
