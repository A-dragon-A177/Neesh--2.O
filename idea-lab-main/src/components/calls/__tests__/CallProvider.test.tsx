import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getCallStatus: vi.fn(), startCall: vi.fn(), acceptCall: vi.fn(), declineCall: vi.fn(), endCall: vi.fn() }));
const openMedia = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));
const rows = vi.hoisted(() => [] as ((change: { new: Record<string, string> }) => void)[]);

vi.mock("@/lib/videoCallApi", () => ({ ...api, callErrorText: (e: { data?: { message?: string } }) => e?.data?.message ?? "no" }));
vi.mock("@/lib/featureFlags", () => ({ isHuddlesEnabled: () => true }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../CallSession", () => ({ openMedia, CallSession: class {} }));
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: (_: string, __: unknown, run: (typeof rows)[number]) => (rows.push(run), channel), subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: vi.fn() } };
});

import { CallProvider } from "../CallProvider";
import { useCalls } from "../callContext";

const Page = () => {
  const { enabled, call } = useCalls();
  return enabled ? <button onClick={() => call("h1", "Explorer")}>Call</button> : <p>No calls</p>;
};
const show = () => render(<MemoryRouter><CallProvider><Page /></CallProvider></MemoryRouter>);

beforeEach(() => {
  rows.length = 0;
  [...Object.values(api), openMedia, toast, toast.error].forEach((f) => f.mockReset());
  api.getCallStatus.mockResolvedValue({ enabled: true, listen: true, incoming: null });
  api.declineCall.mockResolvedValue({});
  api.endCall.mockResolvedValue({});
});

describe("CallProvider", () => {
  it("shows nothing and does not listen when calls are off", async () => {
    api.getCallStatus.mockResolvedValue({ enabled: false, listen: false, incoming: null });
    show();
    await waitFor(() => expect(api.getCallStatus).toHaveBeenCalled());
    expect(screen.getByText("No calls")).toBeInTheDocument();
    expect(rows).toHaveLength(0);
  });

  it("rings when a call comes in, and stops when the caller gives up", async () => {
    show();
    await waitFor(() => expect(rows.length).toBeGreaterThan(0));
    const call = { id: "c1", huddle_id: "h1", callee_id: "me" };
    act(() => rows[0]({ new: { ...call, status: "RINGING" } }));
    expect(await screen.findByRole("button", { name: "Answer" })).toBeInTheDocument();
    act(() => rows[0]({ new: { ...call, status: "MISSED" } }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Answer" })).toBeNull());
  });

  it("rings when the app opens from the phone alert, and can decline", async () => {
    api.getCallStatus.mockResolvedValue({ enabled: true, listen: true, incoming: { id: "c2", huddleId: "h1" } });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    expect(api.declineCall).toHaveBeenCalledWith("c2");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Decline" })).toBeNull());
  });

  it("does not ring the other person when the microphone is refused", async () => {
    openMedia.mockRejectedValue(new Error("Allow the microphone"));
    show();
    fireEvent.click(await screen.findByText("Call"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Allow the microphone"));
    expect(api.startCall).not.toHaveBeenCalled();
  });

  it("switches the camera off when the server refuses the call, and says why", async () => {
    const stop = vi.fn();
    openMedia.mockResolvedValue({ getTracks: () => [{ stop }], getVideoTracks: () => [] });
    api.startCall.mockRejectedValue(Object.assign(new Error("HUDDLE_NOT_OPEN"), { status: 409, data: { message: "You can call only while the Huddle is open." } }));
    show();
    fireEvent.click(await screen.findByText("Call"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("You can call only while the Huddle is open."));
    expect(stop).toHaveBeenCalled();
  });
});
