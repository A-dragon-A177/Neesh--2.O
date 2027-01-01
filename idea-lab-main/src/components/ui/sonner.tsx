import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";
import "sonner/dist/styles.css";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="top-center"
      offset="calc(16px + env(safe-area-inset-top))"
      mobileOffset="calc(12px + env(safe-area-inset-top))"
      visibleToasts={1}
      style={{
        width: "calc(100% - 32px)",
        maxWidth: "440px",
      }}
      toastOptions={{
        unstyled: true,
        className: "flex justify-center items-center w-full pointer-events-auto",
      }}
      {...props}
    />
  );
};

type NeeshToastType = "success" | "error" | "info" | "warning";

const TOAST_ICON = { success: CheckCircle2, error: AlertCircle, info: Info, warning: AlertTriangle };

/** Shows the message exactly as written. It never guesses what happened. */
const createNeeshToast = (message: any, type: NeeshToastType, opts?: any) => {
  const Icon = TOAST_ICON[type];
  return toast.custom(
    (t) => (
      <div
        role={type === "error" ? "alert" : "status"}
        className="pointer-events-auto mx-auto my-1 flex w-full max-w-[420px] items-center gap-3 rounded-2xl border border-border bg-card py-2 pl-4 pr-1 text-left text-foreground shadow-lg"
      >
        <span
          aria-hidden="true"
          className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", type === "success" && "bg-brand text-brand-foreground", type === "info" && "bg-tint text-icon", type === "error" && "bg-destructive/10 text-destructive", type === "warning" && "bg-warning/20")}
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 py-1">
          <p className="break-words text-[15px] font-bold leading-snug">{message || "Something changed."}</p>
          {opts?.description && <p className="mt-0.5 break-words text-sm text-muted-foreground">{opts.description}</p>}
        </div>
        <button type="button" onClick={() => toast.dismiss(t)} aria-label="Close message" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    ),
    opts,
  );
};

// Monkey-patch sonner's exported toast methods directly so EVERY import of `toast` from "sonner" uses our custom template!
(toast as any).success = (msg: any, opts?: any) => createNeeshToast(msg, "success", opts);
(toast as any).error = (msg: any, opts?: any) => createNeeshToast(msg, "error", opts);
(toast as any).info = (msg: any, opts?: any) => createNeeshToast(msg, "info", opts);
(toast as any).warning = (msg: any, opts?: any) => createNeeshToast(msg, "warning", opts);
(toast as any).message = (msg: any, opts?: any) => createNeeshToast(msg, "info", opts);

export { Toaster, toast };
