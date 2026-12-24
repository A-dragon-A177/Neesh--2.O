const BASE_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8082';

// Token lives in module memory only — never persisted to localStorage.
// This prevents XSS-based token theft at the cost of requiring re-login on page refresh,
// which is the correct trade-off for an admin panel.
let _adminTokenMemory: string | null = null;

export function storeAdminToken(token: string | null): void {
  _adminTokenMemory = token;
}

function getToken(): string | null {
  return _adminTokenMemory;
}

async function adminFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) {
    headers['Authorization'] = `AdminToken ${token}`;
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    storeAdminToken(null);
    window.location.href = '/login';
    throw new Error('Admin session expired');
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed with status ${response.status}`);
  }

  if (response.status === 204) return {} as T;
  return response.json();
}

// --- Auth ---
export async function adminLogin(username: string, password: string) {
  const response = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Login failed with status ${response.status}`);
  }

  return response.json() as Promise<{ token: string; displayName: string }>;
}

// --- Users ---
export async function getAdminUsers() {
  return adminFetch<AdminUser[]>('/api/admin/users');
}

// --- Roles ---
export async function getAdminRoles() {
  return adminFetch<AdminRoleDTO[]>('/api/admin/roles');
}

export async function createAdminRole(username: string, password: string, displayName: string) {
  return adminFetch<AdminRoleDTO>('/api/admin/roles', {
    method: 'POST',
    body: JSON.stringify({ username, password, displayName }),
  });
}

export async function deleteAdminRole(id: string) {
  return adminFetch<void>(`/api/admin/roles/${id}`, { method: 'DELETE' });
}

// --- Coupons ---
export async function getAdminCoupons() {
  return adminFetch<CouponDTO[]>('/api/admin/coupons');
}

export async function createAdminCoupon(data: CreateCouponRequest) {
  return adminFetch<CouponDTO>('/api/admin/coupons', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function deleteAdminCoupon(id: string) {
  return adminFetch<void>(`/api/admin/coupons/${id}`, { method: 'DELETE' });
}

export async function validateCoupon(code: string) {
  return adminFetch<{ valid: boolean; discountPercentage: number; message: string }>('/api/admin/coupons/validate', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

// --- Grade Reviews ---
export async function getAdminGradeReviews() {
  return adminFetch<GradeReviewDTO[]>('/api/admin/grade-reviews');
}

export async function approveGradeReview(explorerId: string) {
  return adminFetch<{ success: boolean; newGrade: string; previousGrade: string; newPoints: number }>(
    `/api/admin/grade-approve/${explorerId}`,
    { method: 'POST' }
  );
}

export async function rejectGradeReview(explorerId: string, reason?: string) {
  return adminFetch<{ success: boolean }>(
    `/api/admin/grade-reject/${explorerId}`,
    { method: 'POST', body: JSON.stringify({ reason: reason || '' }) }
  );
}

// --- Types ---
export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  status: string;
  occupation: string | null;
  phone: string | null;
  location: string | null;
  profileImageUrl: string | null;
  createdAt: string;
  updatedAt: string;
  projectCount: number;
  subscriptionPlan: string;
  promotedBlogCount: number;
  promotionTags: string[];
  couponUsed: string | null;
  paymentAmount: number | null;
  paymentDate: string | null;
  subscriptionExpiresAt: string | null;
}

export interface AdminRoleDTO {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
}

export interface CouponDTO {
  id: string;
  code: string;
  name: string;
  discountPercentage: number;
  expiryDate: string | null;
  maxUses: number;
  usedCount: number;
  active: boolean;
  valid: boolean;
  createdAt: string;
}

export interface CreateCouponRequest {
  code: string;
  name: string;
  discountPercentage: number;
  expiryDate: string | null;
  maxUses: number;
}

export interface GradeReviewDTO {
  id: string;
  username: string;
  display_name: string;
  current_grade: string;
  next_grade: string;
  verified_interaction_count: number;
  avg_founder_rating: number;
  pioneer_points: number;
  domain_name: string;
  qualifies: boolean;
  requires_admin: boolean;
  war: number;
  spike_flagged: boolean;
}

// --- Huddles Admin (T12 / S12) ---
export interface AdminDisputedHuddleDTO {
  huddle: {
    id: string;
    founder_id: string;
    explorer_id: string;
    is_free: boolean;
    agreed_price_paise: number | null;
    state: string;
  };
  messages: Array<{ id: string; sender_id: string; body: string; created_at?: string }>;
  counters: { founderMsgCount: number; explorerMsgCount: number };
  note: {
    found: string | null;
    nextSteps: string | null;
    resource: string | null;
    submittedAt: string | null;
  };
  reason: string | null;
  ageWorkingDays: number;
}

export interface AdminPendingRoleDTO {
  explorerId: string;
  userId: string;
  username: string;
  displayName: string;
  roleTitle: string | null;
  roleCompany: string | null;
  roleStatus: string;
  linkedinProfileUrl: string | null;
  updatedAt: string | null;
}

export interface AdminFraudFlagsDTO {
  sameIpOrDevicePairs: Array<{
    huddleId: string;
    founderId: string;
    explorerId: string;
    matchedSignal: string;
  }>;
  freeBurstExplorers: Array<{
    explorerId: string;
    freeHuddlesLast24h: number;
  }>;
  youngAccountCompletions: Array<{
    huddleId: string;
    founderId: string;
    explorerId: string;
    founderAgeDays: number;
    completedAt: string | null;
  }>;
}

export async function getAdminHuddleDisputes() {
  return adminFetch<{ disputes: AdminDisputedHuddleDTO[] }>('/api/admin/huddles/disputes');
}

export async function resolveAdminHuddleDispute(
  huddleId: string,
  outcome: 'PAY' | 'REFUND' | 'COUNT' | 'NOT_COUNT',
  internalReason: string
) {
  return adminFetch<{ huddle: unknown }>(`/api/admin/huddles/${huddleId}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ outcome, internalReason }),
  });
}

export async function getAdminPendingRoles() {
  return adminFetch<{ pending: AdminPendingRoleDTO[] }>('/api/admin/roles/pending');
}

export async function decideAdminRole(explorerId: string, approve: boolean) {
  return adminFetch<{ explorerId: string; status: string }>(`/api/admin/roles/${explorerId}`, {
    method: 'POST',
    body: JSON.stringify({ approve }),
  });
}

export async function getAdminHuddleFlags() {
  return adminFetch<AdminFraudFlagsDTO>('/api/admin/huddles/flags');
}

// --- Stage 2: Founder Trust Approval ---
export interface DuplicateAccountWarningDTO {
  code: 'SHARED_PHONE' | 'SHARED_LINKEDIN';
  message: string;
  matchingUserIds: string[];
}

export interface AdminFounderTrustDTO {
  founder_id: string;
  email: string | null;
  name: string | null;
  accountCreatedAt: string | null;
  accountAgeDays: number;
  sparksCount: number;
  distinctExplorersHelped: number;
  phone_verified_at: string | null;
  linkedin_checked_at: string | null;
  check_method: 'MANUAL' | 'SMS_OTP' | 'LINKEDIN_OAUTH' | 'HYBRID';
  phone_check_note: string | null;
  linkedin_check_note: string | null;
  verified_linkedin_url: string | null;
  hasVerifiedPhoneHash: boolean;
  status: 'PENDING' | 'APPROVED' | 'REVOKED';
  approved_by: string | null;
  approved_at: string | null;
  reason: string | null;
  isCurrentlyTrusted: boolean;
  duplicateWarnings?: DuplicateAccountWarningDTO[];
}

export async function getAdminFounderTrust(status?: string) {
  const qs = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
  return adminFetch<{ founders: AdminFounderTrustDTO[] }>(`/api/admin/founder-trust${qs}`);
}

export async function recordFounderTrustChecks(
  founderId: string,
  payload: {
    phoneChecked?: boolean;
    phoneNote?: string;
    phoneIdentifier?: string;
    linkedinChecked?: boolean;
    linkedinNote?: string;
    linkedinUrl?: string;
  }
) {
  return adminFetch<{ founderTrust: AdminFounderTrustDTO; warnings: DuplicateAccountWarningDTO[] }>(
    `/api/admin/founder-trust/${founderId}/checks`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function decideFounderTrust(
  founderId: string,
  payload: { status: 'PENDING' | 'APPROVED' | 'REVOKED'; reason?: string }
) {
  return adminFetch<{ founderTrust: AdminFounderTrustDTO; warnings?: DuplicateAccountWarningDTO[] }>(
    `/api/admin/founder-trust/${founderId}/decision`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}
