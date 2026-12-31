import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Eye, EyeOff, Flame, Loader2, MessageSquare, Star, X, type LucideIcon } from "lucide-react";
import { NeeshLogo } from "@/components/NeeshLogo";
import { Eyebrow } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { cn } from "@/lib/utils";

const POINTS = [
  { icon: Flame, title: "Post a Spark", text: "Share an idea or a problem in a few lines. It is free." },
  { icon: MessageSquare, title: "Hear from Explorers", text: "People who know the market tell you what they think." },
  { icon: Star, title: "Open a Spotlight", text: "After 5 Explorers respond, show your startup and collect leads." },
];

interface AuthShellProps {
  icon: LucideIcon;
  label: string;
  title: string;
  accent: string;
  text: string;
  children: ReactNode;
}

/** Page frame for sign in and sign up: what Neesh is on the left, the form on the right. */
export function AuthShell({ icon, label, title, accent, text, children }: AuthShellProps) {
  return (
    <div className="min-h-screen-mobile page-grid bg-background px-4 pb-10 text-foreground sm:px-6" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
      <header className="mx-auto flex h-20 max-w-5xl items-center justify-between">
        <Link to="/" className="flex h-11 items-center gap-2 rounded-full border border-border bg-card pl-3 pr-5 text-sm font-semibold hover:border-link/40">
          <ArrowLeft className="h-5 w-5 text-icon" aria-hidden="true" /> Home
        </Link>
        <NeeshLogo size="md" />
      </header>
      <main className="mx-auto grid max-w-5xl items-start gap-6 lg:grid-cols-2">
        <section className="hero-card hidden rounded-3xl border border-border p-10 lg:block">
          <Eyebrow boxed>How Neesh works</Eyebrow>
          <p className="mt-4 text-4xl font-extrabold leading-tight tracking-tight">
            Find out if people <span className="text-link">want it</span> before you build it.
          </p>
          <ol className="mt-8 space-y-6">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-link/25 bg-tint text-icon">
                  <p.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-base font-bold">{p.title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{p.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
        <section className="mx-auto w-full max-w-lg rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8">
          <Eyebrow icon={icon} boxed>
            {label}
          </Eyebrow>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight">
            {title} <span className="text-link">{accent}</span>
          </h1>
          <p className="mb-6 mt-2 text-base text-muted-foreground">{text}</p>
          {children}
        </section>
      </main>
    </div>
  );
}

/** Numbered steps. Finished steps are lime, the current one is blue. */
export function StepBar({ steps, current, className }: { steps: readonly string[]; current: number; className?: string }) {
  return (
    <ol aria-label="Steps" className={cn("flex items-start", className)}>
      {steps.map((s, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li key={s} aria-current={now ? "step" : undefined} className="relative flex flex-1 flex-col items-center gap-1.5 text-center">
            {i > 0 && <span aria-hidden="true" className={cn("absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2", i <= current ? "bg-brand" : "bg-border")} />}
            <span
              className={cn(
                "relative z-10 flex h-8 w-8 items-center justify-center rounded-full border text-sm font-bold",
                done && "border-brand bg-brand text-brand-foreground",
                now && "border-link bg-tint text-link",
                !done && !now && "border-border bg-card text-muted-foreground",
              )}
            >
              {done ? <Check className="h-4 w-4" aria-label="Done" /> : i + 1}
            </span>
            <span className={cn("text-[13px] font-semibold leading-tight", now ? "text-link" : done ? "text-foreground" : "text-muted-foreground")}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Field({ label, className, ...props }: { label: ReactNode } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold">
        {label}
      </label>
      <Input id={id} className={cn("h-12 text-base", className)} {...props} />
    </div>
  );
}

export function PasswordField({ label, className, ...props }: { label: string } & Omit<ComponentProps<typeof Input>, "type">) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <Input id={id} type={shown ? "text" : "password"} className={cn("h-12 pr-14 text-base", className)} {...props} />
        <button
          type="button"
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          onClick={() => setShown((v) => !v)}
          className="absolute right-0.5 top-0.5 flex h-11 w-11 items-center justify-center rounded-lg text-icon hover:bg-tint"
        >
          {shown ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
    </div>
  );
}

export function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex justify-center">
      <InputOTP maxLength={6} value={value} onChange={onChange} aria-label="6-digit code">
        <InputOTPGroup>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <InputOTPSlot key={i} index={i} className="h-12 w-11 text-lg font-bold" />
          ))}
        </InputOTPGroup>
      </InputOTP>
    </div>
  );
}

export const passwordRules = [
  { label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { label: "One capital letter", test: (p: string) => /[A-Z]/.test(p) },
  { label: "One small letter", test: (p: string) => /[a-z]/.test(p) },
  { label: "One number", test: (p: string) => /[0-9]/.test(p) },
  { label: "One symbol, such as ! or #", test: (p: string) => /[^A-Za-z0-9]/.test(p) },
];

/** What the password still needs. */
export function PasswordRules({ password }: { password: string }) {
  if (!password) return null;
  return (
    <ul className="grid gap-1.5 rounded-xl border border-link/25 bg-tint p-4 text-sm sm:grid-cols-2">
      {passwordRules.map((r) => {
        const ok = r.test(password);
        return (
          <li key={r.label} className={cn("flex items-center gap-2", ok ? "font-semibold" : "text-muted-foreground")}>
            {ok ? <Check className="h-4 w-4 shrink-0 text-link" aria-label="Done" /> : <X className="h-4 w-4 shrink-0" aria-label="Not yet" />}
            {r.label}
          </li>
        );
      })}
    </ul>
  );
}

export function BusyLabel({ busy, icon: Icon, children, busyText }: { busy: boolean; icon?: LucideIcon; children: ReactNode; busyText: string }) {
  if (busy)
    return (
      <>
        <Loader2 className="animate-spin" aria-hidden="true" /> {busyText}
      </>
    );
  return (
    <>
      {Icon && <Icon aria-hidden="true" />} {children}
    </>
  );
}

export function OrDivider({ children = "or" }: { children?: ReactNode }) {
  return (
    <div className="my-6 flex items-center gap-3 text-sm text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {children}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function SocialButtons({ disabled, onGoogle, onGithub }: { disabled?: boolean; onGoogle: () => void; onGithub: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {/* Apple asks for this button in iPhone apps that offer Google or GitHub sign-in. */}
      {Capacitor.getPlatform() === "ios" && (
        <Button
          type="button"
          variant="dark"
          size="lg"
          className="col-span-2"
          disabled={disabled}
          onClick={async () => {
            const { signInInBrowser } = await import("@/lib/native/app");
            const { error } = await signInInBrowser("apple");
            if (error) toast.error("Apple sign-in did not open. Please try again.");
          }}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M17.05 12.54c-.03-2.6 2.12-3.85 2.22-3.91-1.21-1.77-3.09-2.01-3.76-2.04-1.6-.16-3.12.94-3.94.94-.81 0-2.07-.92-3.4-.89-1.75.03-3.36 1.02-4.26 2.58-1.82 3.15-.47 7.82 1.3 10.38.87 1.25 1.9 2.66 3.26 2.61 1.31-.05 1.8-.85 3.38-.85s2.03.85 3.41.82c1.41-.03 2.3-1.28 3.16-2.54 1-1.45 1.41-2.86 1.43-2.93-.03-.01-2.77-1.06-2.8-4.17zM14.45 4.88c.72-.87 1.21-2.09 1.07-3.3-1.04.04-2.29.69-3.04 1.56-.67.77-1.25 2.01-1.1 3.2 1.16.09 2.35-.59 3.07-1.46z" />
          </svg>
          Continue with Apple
        </Button>
      )}
      <Button type="button" variant="outline" size="lg" disabled={disabled} onClick={onGoogle}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </svg>
        Google
      </Button>
      <Button type="button" variant="outline" size="lg" disabled={disabled} onClick={onGithub}>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="!text-foreground">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
        </svg>
        GitHub
      </Button>
    </div>
  );
}

/** Text buttons that sit under a code box. */
export const textButton = "inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline";

/** Shows the code only when the server hands it back, which happens on a developer machine. */
export function DevCode({ code, onUse }: { code: string; onUse: (code: string) => void }) {
  if (!code || !import.meta.env.DEV) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border p-3 text-sm">
      <span>
        Developer only: <strong className="font-mono">{code}</strong>
      </span>
      <button type="button" className={textButton} onClick={() => onUse(code)}>
        Use it
      </button>
    </div>
  );
}
