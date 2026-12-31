import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { SendHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChatRoomProps {
  title: string;
  subtitle?: string;
  aside?: ReactNode;
  /** Shown in place of messages. */
  empty?: string;
  /** Number of messages; the list scrolls to the newest when it changes. */
  count: number;
  error?: string | null;
  footer: ReactNode;
  listClassName?: string;
  children: ReactNode;
}

/** Private chat and Huddle chat share this room: header, messages on soft green to blue, message box. */
export function ChatRoom({ title, subtitle, aside, empty, count, error, footer, listClassName, children }: ChatRoomProps) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [count]);

  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <div className="min-w-0">
          <h2 className="break-words text-lg font-extrabold leading-snug tracking-tight">{title}</h2>
          {subtitle && <p className="break-words text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {aside}
      </header>
      <div ref={listRef} role="log" aria-label="Messages" tabIndex={0} className={cn("chat-bg flex max-h-[55dvh] min-h-64 flex-col gap-3 overflow-y-auto p-4 sm:p-5", listClassName)}>
        {empty ? <p className="m-auto max-w-xs text-center text-base text-foreground">{empty}</p> : children}
      </div>
      <div className="space-y-3 p-4">
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        {footer}
      </div>
    </section>
  );
}

interface ChatBubbleProps {
  mine: boolean;
  name: string;
  time: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function ChatBubble({ mine, name, time, note, action, children }: ChatBubbleProps) {
  return (
    <div className={cn("flex max-w-[85%] items-end gap-1", mine ? "self-end" : "self-start")}>
      <div className={cn("min-w-0 rounded-3xl px-4 py-3", mine ? "rounded-br-lg bg-link text-white" : "rounded-bl-lg bg-card")}>
        <p className="whitespace-pre-wrap break-words text-base leading-relaxed">{children}</p>
        <p className={cn("mt-1 text-xs", mine ? "text-white" : "text-muted-foreground")}>
          <span className="sr-only">{name}, </span>
          {time}
          {note && `, ${note.toLowerCase()}`}
        </p>
      </div>
      {action}
    </div>
  );
}

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  sending: boolean;
}

export function ChatInput({ value, onChange, onSubmit, sending }: ChatInputProps) {
  return (
    <form onSubmit={onSubmit} className="flex gap-2">
      <input
        type="text"
        maxLength={2000}
        aria-label="Message"
        placeholder="Write a message"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 min-w-0 flex-1 rounded-full bg-muted px-5 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <button
        type="submit"
        aria-label="Send"
        disabled={sending || !value.trim()}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-50"
      >
        <SendHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
    </form>
  );
}
