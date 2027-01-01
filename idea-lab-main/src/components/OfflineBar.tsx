import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

/** Tells people why nothing loads when the internet is gone. */
export function OfflineBar() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[300] bg-foreground px-4 pb-2.5 pt-[calc(10px+env(safe-area-inset-top,0px))] text-background">
      <p className="flex items-center justify-center gap-2 text-sm font-semibold">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" /> You are offline. Some things will not load.
      </p>
    </div>
  );
}
