import { beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  receive: "prompt",
  answer: "granted",
  requestPermissions: vi.fn(),
  listeners: {} as Record<string, (v: unknown) => void>,
}));
const post = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock("@/lib/api", () => ({ default: { post } }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" } }));
vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    checkPermissions: async () => ({ receive: plugin.receive }),
    requestPermissions: async () => (plugin.requestPermissions(), { receive: plugin.answer }),
    addListener: async (name: string, fn: (v: unknown) => void) => ((plugin.listeners[name] = fn), { remove: () => {} }),
    register: async () => plugin.listeners.registration({ value: "phone-1" }),
    unregister: async () => {},
  },
}));

import { askForPushAfterSignIn, setPushByHand } from "../push";

describe("phone notifications after sign-in", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.stubEnv("VITE_PUSH_ENABLED", "true");
    Object.assign(plugin, { receive: "prompt", answer: "granted" });
  });

  it("asks and saves the phone when the person says yes", async () => {
    await askForPushAfterSignIn();
    expect(post).toHaveBeenCalledWith("/api/notifications/devices", { token: "phone-1", platform: "android" });
  });

  it("saves nothing when the person says no", async () => {
    plugin.answer = "denied";
    await askForPushAfterSignIn();
    expect(post).not.toHaveBeenCalled();
  });

  it.each(["denied", "prompt-with-rationale"])("never asks again after a no (%s)", async (receive) => {
    plugin.receive = receive;
    await askForPushAfterSignIn();
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
  });

  it("respects the switch being turned off, until it is turned on again", async () => {
    plugin.receive = "granted";
    await setPushByHand(false);
    await askForPushAfterSignIn();
    expect(post).not.toHaveBeenCalledWith("/api/notifications/devices", expect.anything());
    await setPushByHand(true);
    expect(post).toHaveBeenCalledWith("/api/notifications/devices", expect.anything());
  });

  it("does nothing before Firebase is set up", async () => {
    vi.stubEnv("VITE_PUSH_ENABLED", "false");
    await askForPushAfterSignIn();
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
  });
});
