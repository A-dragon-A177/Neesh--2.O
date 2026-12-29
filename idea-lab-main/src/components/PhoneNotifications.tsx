import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";
import { SectionTitle } from "@/components/feed/FeedParts";
import { panel } from "@/components/PublicPage";
import { Switch } from "@/components/ui/switch";
import { getPushState, pushAvailable, turnOffPush, turnOnPush, type PushState } from "@/lib/native/push";

/** Shows only inside the phone app. */
export function PhoneNotifications() {
  const available = pushAvailable();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (available) getPushState().then(setState).catch(() => setState("off"));
  }, [available]);

  if (!available || !state) return null;

  const change = async (on: boolean) => {
    setBusy(true);
    try {
      if (on) {
        setState(await turnOnPush());
      } else {
        await turnOffPush();
        setState("off");
      }
    } catch {
      setState("off");
      toast.error("We could not turn on notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="phone-title" className={panel}>
      <SectionTitle icon={Smartphone} id="phone-title">
        This phone
      </SectionTitle>
      <label className="mt-2 flex min-h-16 cursor-pointer items-center justify-between gap-4">
        <span className="min-w-0">
          <span className="block font-bold">Phone notifications</span>
          <span className="block text-[15px] text-muted-foreground">
            {state === "blocked" ? "Your phone blocks them. Turn on notifications for Neesh in your phone settings." : "For the things you choose below."}
          </span>
        </span>
        <Switch aria-label="Phone notifications" checked={state === "on"} disabled={busy || state === "blocked"} onCheckedChange={change} />
      </label>
    </section>
  );
}
