import apiClient from '@/lib/api';

export interface ExplorerCardRole {
  title: string | null;
  company: string | null;
  status: 'VERIFIED' | 'SELF_REPORTED' | 'NONE';
}

export interface ExplorerCardPrice {
  durationMinutes: number;
  usualPricePaise: number;
  floorPaise: number;
}

export interface ExplorerCardShowcaseItem {
  found: string;
  nextSteps: string;
  resource: string | null;
  attribution: string;
  month: string;
}

export interface ExplorerHuddleCardDTO {
  displayName: string;
  role: ExplorerCardRole;
  assists: number;
  huddles: number;
  domainHuddles: {
    domainId: string;
    domainName: string;
    count: number;
  } | null;
  latestReview: { rating: number; text: string | null } | null;
  fromPricePaise: number | null;
  prices: ExplorerCardPrice[];
  freeHuddles: boolean;
  fixedPriceOnly: boolean;
  paidHuddles: boolean;
  showcase: ExplorerCardShowcaseItem[];
}

export interface HuddleOfferDTO {
  id: string;
  huddle_id: string;
  round: number;
  from_role: 'FOUNDER' | 'EXPLORER';
  price_paise: number;
  duration_minutes: number;
  starts_at: string | null;
  status: 'OPEN' | 'ACCEPTED' | 'COUNTERED' | 'DECLINED' | 'EXPIRED';
  expires_at: string;
  created_at?: string;
}

export interface HuddleDTO {
  id: string;
  founder_id: string;
  explorer_id: string;
  spark_id: string | null;
  domain_id: string | null;
  message: string;
  is_free: boolean;
  agreed_price_paise: number | null;
  agreed_duration_minutes: number | null;
  starts_at: string | null;
  closes_at: string | null;
  pay_by: string | null;
  paid_at: string | null;
  founder_msg_count: number;
  explorer_msg_count: number;
  note_found?: string | null;
  note_next_steps?: string | null;
  note_resource?: string | null;
  note_deadline_at?: string | null;
  note_submitted_at?: string | null;
  note_auto_accept_at?: string | null;
  reject_reason?: string | null;
  ever_disputed?: boolean;
  founder_fee_paise?: number;
  gst_on_fee_paise?: number;
  explorer_commission_paise?: number;
  review_rating?: number | null;
  review_text?: string | null;
  state: string;
  created_at?: string;
}

export interface HuddleMessageDTO {
  id: string;
  huddle_id: string;
  sender_id: string;
  body: string;
  counted: boolean;
  created_at: string;
}

export interface ExplorerShowcaseNoteSummaryDTO {
  huddleId: string;
  found: string | null;
  nextSteps: string | null;
  resource: string | null;
  submittedAt: string | null;
  domainName: string | null;
  attribution: 'ANONYMOUS' | 'NAMED';
  pinned: boolean;
}

export interface ExplorerHuddleSettingsDTO {
  paidEnabled: boolean;
  freeEnabled: boolean;
  fixedPriceOnly: boolean;
  upiId: string | null;
  phone?: string | null;
  panLast4: string | null;
  panVerified: boolean;
  panKycStatus?: 'NONE' | 'PENDING' | 'VERIFIED' | 'FAILED';
  gstRegistered: boolean;
  cashfreeVendorId: string | null;
  role: ExplorerCardRole & { verifiedAt: string | null };
  prices: ExplorerCardPrice[];
  availability: Array<{ weekday: number; startMinute: number; endMinute: number }>;
  showcaseNotes?: ExplorerShowcaseNoteSummaryDTO[];
}

export async function tapHelped(interactionId: string, changeNote: string) {
  return apiClient.post<{ success: boolean; assistsCount: number }>(
    `/api/interactions/${interactionId}/helped`,
    { changeNote }
  );
}

export async function undoHelped(interactionId: string) {
  return apiClient.delete<{ success: boolean; assistsCount: number }>(
    `/api/interactions/${interactionId}/helped`
  );
}

export async function getExplorerHuddleCard(explorerId: string, sparkId?: string) {
  const query = sparkId ? `?sparkId=${encodeURIComponent(sparkId)}` : '';
  return apiClient.get<ExplorerHuddleCardDTO>(
    `/api/explorers/${explorerId}/huddle-card${query}`
  );
}

export async function createHuddleOffer(payload: {
  explorerId: string;
  sparkId: string;
  sourceInteractionId?: string;
  question: string;
  offer: {
    listedDurationMinutes?: number;
    free?: boolean;
    startsAt?: string | null;
    custom?: { pricePaise: number; durationMinutes: number; startsAt?: string | null };
  };
}) {
  return apiClient.post<{ huddle: HuddleDTO; offer: HuddleOfferDTO; warnings: string[] }>(
    '/api/huddles',
    payload
  );
}

export async function counterHuddleOffer(
  huddleId: string,
  payload: { pricePaise: number; durationMinutes: number; startsAt?: string | null }
) {
  return apiClient.post<{ huddle: HuddleDTO; offer: HuddleOfferDTO; warnings: string[] }>(
    `/api/huddles/${huddleId}/counter`,
    payload
  );
}

export async function acceptHuddleOffer(huddleId: string) {
  return apiClient.post<{ huddle: HuddleDTO; offer: HuddleOfferDTO }>(
    `/api/huddles/${huddleId}/accept`
  );
}

export async function declineHuddleOffer(huddleId: string) {
  return apiClient.post<{ huddle: HuddleDTO; offer: HuddleOfferDTO }>(
    `/api/huddles/${huddleId}/decline`
  );
}

export async function listHuddles(asRole: 'founder' | 'explorer', tab?: string) {
  const params = new URLSearchParams({ as: asRole });
  if (tab) params.set('tab', tab);
  return apiClient.get<{ huddles: HuddleDTO[] }>(`/api/huddles?${params.toString()}`);
}

export async function getHuddleDetails(huddleId: string) {
  return apiClient.get<{
    huddle: HuddleDTO;
    role: 'FOUNDER' | 'EXPLORER';
    offers: HuddleOfferDTO[];
    messagesCount: number;
  }>(`/api/huddles/${huddleId}`);
}

export async function initiateHuddlePayment(huddleId: string, phone?: string) {
  return apiClient.post<{
    orderId: string;
    cfOrderId: string;
    paymentSessionId: string;
    amountPaise: string;
    payBy: string | null;
  }>(`/api/huddles/${huddleId}/pay`, phone ? { phone } : {});
}

export async function listHuddleMessages(huddleId: string, before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiClient.get<{
    messages: HuddleMessageDTO[];
    founderMsgCount: number;
    explorerMsgCount: number;
    noteUnlocked: boolean;
  }>(`/api/huddles/${huddleId}/messages${query}`);
}

export async function sendHuddleMessage(huddleId: string, body: string) {
  return apiClient.post<{
    message: HuddleMessageDTO;
    founderMsgCount: number;
    explorerMsgCount: number;
    noteUnlocked: boolean;
  }>(`/api/huddles/${huddleId}/messages`, { body });
}

export async function submitClosingNote(
  huddleId: string,
  payload: { found: string; nextSteps: string; resource?: string | null }
) {
  return apiClient.post<{ huddle: HuddleDTO }>(`/api/huddles/${huddleId}/note`, payload);
}

export async function acceptClosingNote(huddleId: string) {
  return apiClient.post<{ huddle: HuddleDTO }>(`/api/huddles/${huddleId}/note/accept`);
}

export async function rejectClosingNote(huddleId: string, reason: string) {
  return apiClient.post<{ huddle: HuddleDTO }>(`/api/huddles/${huddleId}/note/reject`, {
    reason,
  });
}

export async function submitHuddleReview(
  huddleId: string,
  payload: { rating: number; text?: string; reason?: string }
) {
  return apiClient.post<{ huddle: HuddleDTO }>(`/api/huddles/${huddleId}/review`, payload);
}

export async function updateShowcaseConsent(
  huddleId: string,
  payload: { consent: boolean; attribution?: 'ANONYMOUS' | 'NAMED' }
) {
  return apiClient.put<{
    consentRow: {
      huddle_id: string;
      founder_consent: boolean;
      explorer_consent: boolean;
      attribution: 'ANONYMOUS' | 'NAMED';
      pinned: boolean;
      content_check_passed: boolean;
    };
    contentCheckFailed: boolean;
    visibleInShowcase: boolean;
  }>(`/api/huddles/${huddleId}/showcase-consent`, payload);
}

export async function pinShowcaseNote(huddleId: string, pinned: boolean) {
  return apiClient.put(`/api/explorer/showcase/${huddleId}/pin`, { pinned });
}

export async function getExplorerHuddleSettings() {
  return apiClient.get<ExplorerHuddleSettingsDTO>('/api/explorer/huddle-settings');
}

export async function updateExplorerHuddleSettings(payload: {
  paidEnabled?: boolean;
  freeEnabled?: boolean;
  fixedPriceOnly?: boolean;
  upiId?: string | null;
  gstRegistered?: boolean;
}) {
  return apiClient.put<ExplorerHuddleSettingsDTO>('/api/explorer/huddle-settings', payload);
}

export async function updateExplorerHuddlePrices(prices: ExplorerCardPrice[]) {
  return apiClient.put<{ prices: ExplorerCardPrice[] }>(
    '/api/explorer/huddle-prices',
    prices
  );
}

export async function updateExplorerAvailability(
  windows: Array<{ weekday: number; startMinute: number; endMinute: number }>
) {
  return apiClient.put<{
    availability: Array<{ weekday: number; startMinute: number; endMinute: number }>;
  }>('/api/explorer/availability', windows);
}

export async function updateExplorerRole(payload: { title: string; company: string }) {
  return apiClient.put<{ role: { title: string; company: string; status: string } }>(
    '/api/explorer/role',
    payload
  );
}

export async function submitExplorerPan(pan: string, phone: string) {
  return apiClient.post<{
    panLast4: string;
    panVerified: boolean;
    panKycStatus: 'PENDING' | 'VERIFIED' | 'FAILED';
    cashfreeVendorId: string;
  }>('/api/explorer/pan', { pan, phone });
}

export async function getExplorerPanStatus() {
  return apiClient.get<{
    panLast4: string | null;
    panVerified: boolean;
    panKycStatus: 'NONE' | 'PENDING' | 'VERIFIED' | 'FAILED';
    cashfreeVendorId: string | null;
  }>('/api/explorer/pan/status');
}
