import { createContext, useContext } from "react";

interface Calls {
  /** The server has video calls switched on. */
  enabled: boolean;
  /** A call is ringing or running on this device. */
  busy: boolean;
  /** Calls this Huddle has had long enough to count. Changes once, so the page can reload. */
  countedHuddle: string | null;
  call: (huddleId: string, otherName: string) => void;
}

export const CallContext = createContext<Calls>({ enabled: false, busy: false, countedHuddle: null, call: () => {} });
export const useCalls = () => useContext(CallContext);
