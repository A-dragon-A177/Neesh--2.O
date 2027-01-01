import apiClient from "@/lib/api";

export interface CallSetup {
  callId: string;
  iceServers: RTCIceServer[];
  /** False when only the direct way is available. */
  backup: boolean;
  closesAt: string | null;
}

export interface IncomingCall {
  id: string;
  huddleId: string;
}

export interface CallStatus {
  enabled: boolean;
  /** True when this person has an open Huddle, so someone could call. */
  listen: boolean;
  incoming: IncomingCall | null;
}

export const getCallStatus = () => apiClient.get<CallStatus>("/api/video-calls/status");
export const startCall = (huddleId: string) => apiClient.post<CallSetup & { ringSeconds: number }>(`/api/huddles/${huddleId}/calls`);
export const acceptCall = (callId: string) => apiClient.post<CallSetup & { huddleId: string }>(`/api/video-calls/${callId}/accept`);
export const declineCall = (callId: string) => apiClient.post(`/api/video-calls/${callId}/decline`);
/** keepalive lets this finish while the page is closing. */
export const endCall = (callId: string) => apiClient.post(`/api/video-calls/${callId}/end`, undefined, { keepalive: true });
export const beatCall = (callId: string, relayed: boolean) =>
  apiClient.post<{ ended: boolean; talkSeconds: number; counted: boolean }>(`/api/video-calls/${callId}/beat`, { relayed });

/** The server's sentence for people. apiClient puts the short code in err.message. */
export const callErrorText = (err: unknown) =>
  (err as { data?: { message?: string } })?.data?.message || "The call did not work. Check your connection and try again.";
