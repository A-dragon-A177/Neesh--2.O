import { supabase } from '../config/supabase';
import {
  HUDDLE_DURATIONS,
  HUDDLE_MIN_PAID_PAISE,
} from '../constants/huddlePricing';
import {
  canCharge,
  gradeMaxPricePaise,
  GRADE_ANTI_CHEAT_RULES,
} from '../constants/gradeRules';
import { AbuseCaseService } from './AbuseCaseService';
import { CashfreeService } from './CashfreeService';

export class HuddleSettingsError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'HuddleSettingsError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface ExplorerSettingsProfile {
  id: string;
  user_id: string;
  display_name?: string;
  verified_legal_name?: string | null;
  pioneer_grade?: string;
  is_banned?: boolean;
  linkedin_profile_url?: string | null;
  linkedin_verified?: boolean;
  role_title: string | null;
  role_company: string | null;
  role_status: 'NONE' | 'SELF_REPORTED' | 'VERIFIED';
  role_verified_at: string | null;
  paid_huddles_enabled: boolean;
  free_huddles_enabled: boolean;
  fixed_price_only: boolean;
  upi_id: string | null;
  pan_last4: string | null;
  pan_verified: boolean;
  pan_kyc_status?: 'NONE' | 'PENDING' | 'VERIFIED' | 'FAILED';
  phone?: string | null;
  gst_registered: boolean;
  cashfree_vendor_id: string | null;
  payout_paused_until?: string | null;
  payout_review_status?: string | null;
  cashfree_verified_name?: string | null;
  paid_blocked?: boolean;
  penalty_paid_paused_until?: string | null;
  complaint_paused_until?: string | null;
}

export interface HuddlePriceInput {
  durationMinutes: number;
  usualPricePaise: number | string | bigint;
  floorPaise: number | string | bigint;
}

export interface NormalizedHuddlePriceRow {
  durationMinutes: number;
  usualPricePaise: number;
  floorPaise: number;
}

export interface AvailabilityWindowInput {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface ExplorerShowcaseNoteSummary {
  huddleId: string;
  found: string | null;
  nextSteps: string | null;
  resource: string | null;
  submittedAt: string | null;
  domainName: string | null;
  attribution: 'ANONYMOUS' | 'NAMED';
  pinned: boolean;
}

export interface ExplorerHuddleSettingsResponse {
  paidEnabled: boolean;
  freeEnabled: boolean;
  fixedPriceOnly: boolean;
  upiId: string | null;
  phone: string | null;
  panLast4: string | null;
  panVerified: boolean;
  panKycStatus: 'NONE' | 'PENDING' | 'VERIFIED' | 'FAILED';
  gstRegistered: boolean;
  cashfreeVendorId: string | null;
  role: {
    title: string | null;
    company: string | null;
    status: 'NONE' | 'SELF_REPORTED' | 'VERIFIED';
    verifiedAt: string | null;
  };
  prices: NormalizedHuddlePriceRow[];
  availability: AvailabilityWindowInput[];
  showcaseNotes?: ExplorerShowcaseNoteSummary[];
}

export interface HuddleSettingsStoreAdapter {
  getProfileByUserId(userId: string): Promise<ExplorerSettingsProfile | null>;
  getUserContact?(userId: string): Promise<{ email?: string; phone?: string }>;
  getPrices(explorerId: string): Promise<NormalizedHuddlePriceRow[]>;
  getAvailability(explorerId: string): Promise<AvailabilityWindowInput[]>;
  getShowcaseNotes?(explorerId: string): Promise<ExplorerShowcaseNoteSummary[]>;
  updateProfile(explorerId: string, patch: Partial<ExplorerSettingsProfile>): Promise<ExplorerSettingsProfile>;
  replacePrices(explorerId: string, prices: NormalizedHuddlePriceRow[]): Promise<NormalizedHuddlePriceRow[]>;
  replaceAvailability(explorerId: string, windows: AvailabilityWindowInput[]): Promise<AvailabilityWindowInput[]>;
  submitVendorPanKyc(params: {
    explorerId: string;
    existingVendorId?: string | null;
    pan: string;
    name?: string;
    email?: string;
    phone?: string;
    upiId?: string | null;
  }): Promise<{
    vendorId: string;
    panLast4: string;
    panVerified: boolean;
    kycStatus?: 'PENDING' | 'VERIFIED' | 'FAILED';
    verifiedName?: string | null;
  }>;
  fetchVendorKycStatus?(vendorId: string): Promise<{
    panVerified: boolean;
    kycStatus: 'PENDING' | 'VERIFIED' | 'FAILED';
    verifiedName?: string | null;
  }>;
  queueRoleReview(explorerId: string, data: { title: string; company: string; linkedinUrl?: string | null }): Promise<void>;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
const ALLOWED_DURATION_SET = new Set<number>(HUDDLE_DURATIONS);

function parsePositiveBigIntPaise(value: unknown, fieldName: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) {
      throw new HuddleSettingsError(400, 'INVALID_PRICE', `${fieldName} must be an integer paise amount`);
    }
    return BigInt(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  throw new HuddleSettingsError(400, 'INVALID_PRICE', `${fieldName} must be an integer paise amount`);
}

const PRIVATE_PROFILE_FIELDS = new Set<string>([
  'upi_id',
  'pan_last4',
  'pan_verified',
  'pan_kyc_status',
  'phone',
  'gst_registered',
  'cashfree_vendor_id',
  'payout_paused_until',
  'payout_review_status',
  'cashfree_verified_name',
]);

const defaultSupabaseStore: HuddleSettingsStoreAdapter = {
  async getProfileByUserId(userId: string) {
    const { data, error } = await supabase
      .from('explorer_profiles')
      .select(
        'id, user_id, display_name, verified_legal_name, pioneer_grade, is_banned, linkedin_profile_url, linkedin_verified, role_title, role_company, role_status, role_verified_at, paid_huddles_enabled, free_huddles_enabled, fixed_price_only'
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw new HuddleSettingsError(500, 'DB_ERROR', error.message);
    }
    if (!data) return null;

    const [{ data: priv, error: privError }, { data: gs }] = await Promise.all([
      supabase
        .from('explorer_private')
        .select('upi_id, pan_last4, pan_verified, pan_kyc_status, phone, gst_registered, cashfree_vendor_id, payout_paused_until, payout_review_status, cashfree_verified_name')
        .eq('explorer_id', data.id)
        .maybeSingle(),
      supabase
        .from('explorer_grade_state')
        .select('paid_blocked, penalty_paid_paused_until, complaint_paused_until')
        .eq('explorer_id', data.id)
        .maybeSingle(),
    ]);

    if (privError) {
      throw new HuddleSettingsError(500, 'DB_ERROR', privError.message);
    }

    return {
      ...(data as any),
      upi_id: priv?.upi_id ?? null,
      pan_last4: priv?.pan_last4 ?? null,
      pan_verified: Boolean(priv?.pan_verified),
      pan_kyc_status: (priv?.pan_kyc_status as any) || 'NONE',
      phone: priv?.phone ?? null,
      gst_registered: Boolean(priv?.gst_registered),
      cashfree_vendor_id: priv?.cashfree_vendor_id ?? null,
      payout_paused_until: priv?.payout_paused_until ?? null,
      payout_review_status: priv?.payout_review_status ?? 'NONE',
      cashfree_verified_name: priv?.cashfree_verified_name ?? null,
      paid_blocked: Boolean(gs?.paid_blocked),
      penalty_paid_paused_until: gs?.penalty_paid_paused_until ?? null,
      complaint_paused_until: gs?.complaint_paused_until ?? null,
    } as ExplorerSettingsProfile;
  },

  async getUserContact(userId: string) {
    try {
      const { data } = await supabase.auth.admin.getUserById(userId);
      const u = data?.user;
      const meta = (u?.user_metadata || {}) as Record<string, any>;
      return {
        email: u?.email || undefined,
        phone: u?.phone || meta.phone || undefined,
      };
    } catch {
      return {};
    }
  },

  async getPrices(explorerId: string) {
    const { data, error } = await supabase
      .from('explorer_huddle_prices')
      .select('duration_minutes, usual_price_paise, floor_paise')
      .eq('explorer_id', explorerId)
      .order('duration_minutes', { ascending: true });

    if (error) {
      throw new HuddleSettingsError(500, 'DB_ERROR', error.message);
    }
    return (data || []).map((r: any) => ({
      durationMinutes: Number(r.duration_minutes),
      usualPricePaise: Number(r.usual_price_paise),
      floorPaise: Number(r.floor_paise),
    }));
  },

  async getAvailability(explorerId: string) {
    const { data, error } = await supabase
      .from('explorer_availability')
      .select('weekday, start_minute, end_minute')
      .eq('explorer_id', explorerId)
      .order('weekday', { ascending: true })
      .order('start_minute', { ascending: true });

    if (error) {
      throw new HuddleSettingsError(500, 'DB_ERROR', error.message);
    }
    return (data || []).map((w: any) => ({
      weekday: Number(w.weekday),
      startMinute: Number(w.start_minute),
      endMinute: Number(w.end_minute),
    }));
  },

  async getShowcaseNotes(explorerId: string) {
    const { data, error } = await supabase
      .from('public_showcase_notes')
      .select('huddle_id, note_found, note_next_steps, note_resource, note_submitted_at, attribution, pinned, domains (name)')
      .eq('explorer_id', explorerId)
      .order('pinned', { ascending: false })
      .order('note_submitted_at', { ascending: false });

    if (error) {
      return [];
    }
    return (data || []).map((row: any) => ({
      huddleId: row.huddle_id,
      found: row.note_found || null,
      nextSteps: row.note_next_steps || null,
      resource: row.note_resource || null,
      submittedAt: row.note_submitted_at || null,
      domainName: (row.domains as any)?.name || null,
      attribution: row.attribution === 'NAMED' ? 'NAMED' : 'ANONYMOUS',
      pinned: Boolean(row.pinned),
    }));
  },

  async updateProfile(explorerId: string, patch: Partial<ExplorerSettingsProfile>) {
    const publicPatch: Record<string, any> = {};
    const privatePatch: Record<string, any> = {};

    for (const [key, val] of Object.entries(patch)) {
      if (PRIVATE_PROFILE_FIELDS.has(key)) {
        privatePatch[key] = val;
      } else {
        publicPatch[key] = val;
      }
    }

    const nowIso = new Date().toISOString();
    let pubData: any = null;

    if (Object.keys(publicPatch).length > 0) {
      const { data, error } = await supabase
        .from('explorer_profiles')
        .update({ ...publicPatch, updated_at: nowIso })
        .eq('id', explorerId)
        .select(
          'id, user_id, display_name, verified_legal_name, pioneer_grade, is_banned, linkedin_profile_url, linkedin_verified, role_title, role_company, role_status, role_verified_at, paid_huddles_enabled, free_huddles_enabled, fixed_price_only'
        )
        .single();
      if (error || !data) {
        throw new HuddleSettingsError(500, 'DB_ERROR', error?.message || 'Failed to update profile');
      }
      pubData = data;
    } else {
      const { data, error } = await supabase
        .from('explorer_profiles')
        .select(
          'id, user_id, display_name, verified_legal_name, pioneer_grade, is_banned, linkedin_profile_url, linkedin_verified, role_title, role_company, role_status, role_verified_at, paid_huddles_enabled, free_huddles_enabled, fixed_price_only'
        )
        .eq('id', explorerId)
        .single();
      if (error || !data) {
        throw new HuddleSettingsError(500, 'DB_ERROR', error?.message || 'Failed to read profile');
      }
      pubData = data;
    }

    if (Object.keys(privatePatch).length > 0) {
      const { error: privErr } = await supabase
        .from('explorer_private')
        .upsert(
          {
            explorer_id: explorerId,
            ...privatePatch,
            updated_at: nowIso,
          },
          { onConflict: 'explorer_id' }
        );
      if (privErr) {
        throw new HuddleSettingsError(500, 'DB_ERROR', privErr.message);
      }
    }

    const [{ data: priv }, { data: gs }] = await Promise.all([
      supabase
        .from('explorer_private')
        .select('upi_id, pan_last4, pan_verified, pan_kyc_status, phone, gst_registered, cashfree_vendor_id, payout_paused_until, payout_review_status, cashfree_verified_name')
        .eq('explorer_id', explorerId)
        .maybeSingle(),
      supabase
        .from('explorer_grade_state')
        .select('paid_blocked, penalty_paid_paused_until, complaint_paused_until')
        .eq('explorer_id', explorerId)
        .maybeSingle(),
    ]);

    return {
      ...pubData,
      upi_id: priv?.upi_id ?? null,
      pan_last4: priv?.pan_last4 ?? null,
      pan_verified: Boolean(priv?.pan_verified),
      pan_kyc_status: (priv?.pan_kyc_status as any) || 'NONE',
      phone: priv?.phone ?? null,
      gst_registered: Boolean(priv?.gst_registered),
      cashfree_vendor_id: priv?.cashfree_vendor_id ?? null,
      payout_paused_until: priv?.payout_paused_until ?? null,
      payout_review_status: priv?.payout_review_status ?? 'NONE',
      cashfree_verified_name: priv?.cashfree_verified_name ?? null,
      paid_blocked: Boolean(gs?.paid_blocked),
      penalty_paid_paused_until: gs?.penalty_paid_paused_until ?? null,
      complaint_paused_until: gs?.complaint_paused_until ?? null,
    } as ExplorerSettingsProfile;
  },

  async replacePrices(explorerId: string, prices: NormalizedHuddlePriceRow[]) {
    const { error: delError } = await supabase
      .from('explorer_huddle_prices')
      .delete()
      .eq('explorer_id', explorerId);
    if (delError) {
      throw new HuddleSettingsError(500, 'DB_ERROR', delError.message);
    }

    if (prices.length > 0) {
      const payload = prices.map((p) => ({
        explorer_id: explorerId,
        duration_minutes: p.durationMinutes,
        usual_price_paise: p.usualPricePaise,
        floor_paise: p.floorPaise,
        updated_at: new Date().toISOString(),
      }));
      const { error: insError } = await supabase.from('explorer_huddle_prices').insert(payload);
      if (insError) {
        throw new HuddleSettingsError(500, 'DB_ERROR', insError.message);
      }
    }

    return prices;
  },

  async replaceAvailability(explorerId: string, windows: AvailabilityWindowInput[]) {
    const { error: delError } = await supabase
      .from('explorer_availability')
      .delete()
      .eq('explorer_id', explorerId);
    if (delError) {
      throw new HuddleSettingsError(500, 'DB_ERROR', delError.message);
    }

    if (windows.length > 0) {
      const payload = windows.map((w) => ({
        explorer_id: explorerId,
        weekday: w.weekday,
        start_minute: w.startMinute,
        end_minute: w.endMinute,
      }));
      const { error: insError } = await supabase.from('explorer_availability').insert(payload);
      if (insError) {
        throw new HuddleSettingsError(500, 'DB_ERROR', insError.message);
      }
    }

    return windows;
  },

  async submitVendorPanKyc(params) {
    return CashfreeService.registerExplorerVendorPan(params);
  },

  async fetchVendorKycStatus(vendorId: string) {
    return CashfreeService.getVendorKycStatus(vendorId);
  },

  async queueRoleReview(explorerId, data) {
    try {
      await supabase.from('security_audit_log').insert({
        event_type: 'role_verification_pending',
        reason: `Self-reported role submitted: ${data.title} @ ${data.company}`,
        metadata: {
          explorer_id: explorerId,
          role_title: data.title,
          role_company: data.company,
          linkedin_profile_url: data.linkedinUrl || null,
        },
      });
    } catch {
      // Non-blocking audit queue insert; role_status='SELF_REPORTED' itself drives T12 admin queue
    }
  },
};

export class HuddleSettingsService {
  private static store: HuddleSettingsStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: HuddleSettingsStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  private static async requireExplorer(userId: string): Promise<ExplorerSettingsProfile> {
    if (!userId) {
      throw new HuddleSettingsError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const profile = await this.store.getProfileByUserId(userId);
    if (!profile) {
      throw new HuddleSettingsError(404, 'EXPLORER_NOT_FOUND', 'Explorer profile not found');
    }
    return profile;
  }

  private static formatResponse(
    profile: ExplorerSettingsProfile,
    prices: NormalizedHuddlePriceRow[],
    availability: AvailabilityWindowInput[],
    showcaseNotes: ExplorerShowcaseNoteSummary[] = []
  ): ExplorerHuddleSettingsResponse {
    return {
      paidEnabled: Boolean(profile.paid_huddles_enabled),
      freeEnabled: Boolean(profile.free_huddles_enabled),
      fixedPriceOnly: Boolean(profile.fixed_price_only),
      upiId: profile.upi_id || null,
      phone: profile.phone || null,
      panLast4: profile.pan_last4 || null,
      panVerified: Boolean(profile.pan_verified),
      panKycStatus: profile.pan_kyc_status || (profile.pan_verified ? 'VERIFIED' : 'NONE'),
      gstRegistered: Boolean(profile.gst_registered),
      cashfreeVendorId: profile.cashfree_vendor_id || null,
      role: {
        title: profile.role_title || null,
        company: profile.role_company || null,
        status: profile.role_status || 'NONE',
        verifiedAt: profile.role_verified_at || null,
      },
      prices,
      availability,
      showcaseNotes,
    };
  }

  public static async getSettings(userId: string): Promise<ExplorerHuddleSettingsResponse> {
    let profile = await this.requireExplorer(userId);
    if (
      profile.pan_kyc_status === 'PENDING' &&
      profile.cashfree_vendor_id &&
      this.store.fetchVendorKycStatus
    ) {
      try {
        const remote = await this.store.fetchVendorKycStatus(profile.cashfree_vendor_id);
        if (remote.kycStatus !== profile.pan_kyc_status || remote.panVerified !== profile.pan_verified) {
          profile = await this.store.updateProfile(profile.id, {
            pan_verified: remote.panVerified,
            pan_kyc_status: remote.kycStatus,
          });
        }
      } catch {
        // Non-blocking poll on GET settings
      }
    }
    const [prices, availability, showcaseNotes] = await Promise.all([
      this.store.getPrices(profile.id),
      this.store.getAvailability(profile.id),
      this.store.getShowcaseNotes ? this.store.getShowcaseNotes(profile.id) : Promise.resolve([]),
    ]);
    return this.formatResponse(profile, prices, availability, showcaseNotes);
  }

  public static async updateSettings(
    userId: string,
    input: {
      paidEnabled?: boolean;
      freeEnabled?: boolean;
      fixedPriceOnly?: boolean;
      upiId?: string | null;
      gstRegistered?: boolean;
    }
  ): Promise<ExplorerHuddleSettingsResponse> {
    const profile = await this.requireExplorer(userId);
    const prices = await this.store.getPrices(profile.id);
    const availability = await this.store.getAvailability(profile.id);

    const nextPaidEnabled =
      input.paidEnabled !== undefined ? Boolean(input.paidEnabled) : Boolean(profile.paid_huddles_enabled);
    const nextFreeEnabled =
      input.freeEnabled !== undefined ? Boolean(input.freeEnabled) : Boolean(profile.free_huddles_enabled);
    const nextFixedPriceOnly =
      input.fixedPriceOnly !== undefined ? Boolean(input.fixedPriceOnly) : Boolean(profile.fixed_price_only);
    const nextGstRegistered =
      input.gstRegistered !== undefined ? Boolean(input.gstRegistered) : Boolean(profile.gst_registered);

    let nextUpiId = profile.upi_id || null;
    if (input.upiId !== undefined) {
      const cleanedUpi = (input.upiId || '').trim();
      if (cleanedUpi.length > 0 && !UPI_REGEX.test(cleanedUpi)) {
        throw new HuddleSettingsError(400, 'INVALID_UPI_ID', 'Invalid UPI ID format (expected name@handle)');
      }
      nextUpiId = cleanedUpi || null;
    }

    const upiChanged = Boolean(profile.upi_id && nextUpiId && nextUpiId !== profile.upi_id);
    const now = new Date();
    const patch: Partial<ExplorerSettingsProfile> = {
      paid_huddles_enabled: nextPaidEnabled,
      free_huddles_enabled: nextFreeEnabled,
      fixed_price_only: nextFixedPriceOnly,
      upi_id: nextUpiId,
      gst_registered: nextGstRegistered,
    };
    if (upiChanged) {
      patch.payout_paused_until = new Date(
        now.getTime() + GRADE_ANTI_CHEAT_RULES.payoutChangePauseDays * 86400000
      ).toISOString();
    }

    if (nextPaidEnabled) {
      if (profile.is_banned || profile.pioneer_grade === 'SUSPENDED' || profile.pioneer_grade === 'DELETED') {
        throw new HuddleSettingsError(403, 'USER_BANNED', 'This account cannot enable Paid Huddles');
      }
      const grade = profile.pioneer_grade || 'NEW';
      if (!canCharge(grade)) {
        throw new HuddleSettingsError(
          403,
          'GRADE_CANNOT_CHARGE',
          `Explorers at ${grade} grade cannot enable Paid Huddles`
        );
      }
      if (!upiChanged && profile.payout_paused_until && new Date(profile.payout_paused_until) > now) {
        throw new HuddleSettingsError(
          403,
          'PAYOUT_CHANGE_PAUSED',
          'Paid Huddles are paused for 14 days after changing payout details'
        );
      }
      if (profile.paid_blocked) {
        throw new HuddleSettingsError(403, 'DEMOTION_WARNING_PAID_BLOCKED', 'Paid Huddles are paused during a rating warning');
      }
      if (profile.penalty_paid_paused_until && new Date(profile.penalty_paid_paused_until) > now) {
        throw new HuddleSettingsError(403, 'PENALTY_PAID_PAUSED', 'Paid Huddles are paused for 90 days due to an abuse case');
      }
      if (profile.complaint_paused_until && new Date(profile.complaint_paused_until) > now) {
        throw new HuddleSettingsError(403, 'COMPLAINT_PAID_PAUSED', 'Paid Huddles are paused for 30 days due to upheld complaints');
      }
      if (profile.payout_review_status === 'MISMATCH_HELD' || profile.payout_review_status === 'ADMIN_REJECTED') {
        throw new HuddleSettingsError(403, 'PAYOUT_NAME_HELD', 'Payout identity review is held or rejected by admin');
      }
      if (!profile.pan_verified || !profile.pan_last4) {
        throw new HuddleSettingsError(
          400,
          'PAN_REQUIRED_FOR_PAID',
          'PAN KYC verification is required before enabling Paid Huddles'
        );
      }
      if (!nextUpiId || !UPI_REGEX.test(nextUpiId)) {
        throw new HuddleSettingsError(
          400,
          'UPI_REQUIRED_FOR_PAID',
          'A valid UPI ID is required before enabling Paid Huddles'
        );
      }
      if (prices.length === 0) {
        throw new HuddleSettingsError(
          400,
          'PRICES_REQUIRED_FOR_PAID',
          'At least one price row is required before enabling Paid Huddles'
        );
      }
    }

    if (nextFixedPriceOnly && prices.length === 0) {
      throw new HuddleSettingsError(
        400,
        'PRICES_REQUIRED_FOR_FIXED_PRICE',
        'At least one price row is required when Fixed price only is enabled'
      );
    }

    const updated = await this.store.updateProfile(profile.id, patch);

    if (this.store === defaultSupabaseStore && nextUpiId) {
      AbuseCaseService.flagIdentityMatchesForCandidate({
        userId,
        upiId: nextUpiId,
      }).catch(() => {});
    }

    return this.formatResponse(updated, prices, availability);
  }

  public static async updatePrices(
    userId: string,
    rowsInput: HuddlePriceInput[]
  ): Promise<NormalizedHuddlePriceRow[]> {
    const profile = await this.requireExplorer(userId);
    if (profile.is_banned || profile.pioneer_grade === 'SUSPENDED' || profile.pioneer_grade === 'DELETED') {
      throw new HuddleSettingsError(403, 'USER_BANNED', 'This account cannot set Huddle prices');
    }
    const grade = profile.pioneer_grade || 'NEW';
    const gradeMax = gradeMaxPricePaise(grade);
    if (!canCharge(grade) || gradeMax <= 0n) {
      throw new HuddleSettingsError(
        403,
        'GRADE_CANNOT_CHARGE',
        `Explorers at ${grade} grade cannot list paid Huddle prices`
      );
    }
    if (!Array.isArray(rowsInput)) {
      throw new HuddleSettingsError(400, 'INVALID_PRICES_PAYLOAD', 'Prices must be an array');
    }

    const seenDurations = new Set<number>();
    const normalized: NormalizedHuddlePriceRow[] = [];

    for (const row of rowsInput) {
      const duration = Number(row?.durationMinutes);
      if (!Number.isInteger(duration) || !ALLOWED_DURATION_SET.has(duration)) {
        throw new HuddleSettingsError(
          400,
          'INVALID_DURATION',
          `durationMinutes must be one of: ${HUDDLE_DURATIONS.join(', ')}`
        );
      }
      if (seenDurations.has(duration)) {
        throw new HuddleSettingsError(
          400,
          'DUPLICATE_DURATION',
          `Duplicate price row for duration ${duration} minutes`
        );
      }
      seenDurations.add(duration);

      const usualPaise = parsePositiveBigIntPaise(row.usualPricePaise, 'usualPricePaise');
      const floorPaise = parsePositiveBigIntPaise(row.floorPaise, 'floorPaise');

      if (floorPaise < HUDDLE_MIN_PAID_PAISE) {
        throw new HuddleSettingsError(
          400,
          'FLOOR_BELOW_MINIMUM',
          'Floor price must be at least ₹199 (19900 paise)'
        );
      }
      if (floorPaise > usualPaise) {
        throw new HuddleSettingsError(
          400,
          'FLOOR_ABOVE_USUAL',
          'Floor price cannot exceed usual price'
        );
      }
      if (usualPaise > gradeMax) {
        throw new HuddleSettingsError(
          400,
          'PRICE_ABOVE_GRADE_MAX',
          `Usual price cannot exceed ₹${Math.round(Number(gradeMax) / 100)} (${gradeMax} paise) for ${grade} grade`
        );
      }

      normalized.push({
        durationMinutes: duration,
        usualPricePaise: Number(usualPaise),
        floorPaise: Number(floorPaise),
      });
    }

    if ((profile.paid_huddles_enabled || profile.fixed_price_only) && normalized.length === 0) {
      throw new HuddleSettingsError(
        400,
        'PRICES_REQUIRED',
        'At least one price row is required while Paid Huddles or Fixed Price Only is enabled'
      );
    }

    normalized.sort((a, b) => a.durationMinutes - b.durationMinutes);
    return this.store.replacePrices(profile.id, normalized);
  }

  public static async updateAvailability(
    userId: string,
    windowsInput: AvailabilityWindowInput[]
  ): Promise<AvailabilityWindowInput[]> {
    const profile = await this.requireExplorer(userId);
    if (!Array.isArray(windowsInput)) {
      throw new HuddleSettingsError(400, 'INVALID_AVAILABILITY_PAYLOAD', 'Availability must be an array');
    }

    const normalized: AvailabilityWindowInput[] = [];
    for (const win of windowsInput) {
      const weekday = Number(win?.weekday);
      const startMinute = Number(win?.startMinute);
      const endMinute = Number(win?.endMinute);

      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
        throw new HuddleSettingsError(400, 'INVALID_WEEKDAY', 'weekday must be an integer between 0 and 6');
      }
      if (!Number.isInteger(startMinute) || startMinute < 0 || startMinute > 1439) {
        throw new HuddleSettingsError(
          400,
          'INVALID_START_MINUTE',
          'startMinute must be an integer between 0 and 1439'
        );
      }
      if (!Number.isInteger(endMinute) || endMinute < 1 || endMinute > 1440) {
        throw new HuddleSettingsError(
          400,
          'INVALID_END_MINUTE',
          'endMinute must be an integer between 1 and 1440'
        );
      }
      if (endMinute <= startMinute) {
        throw new HuddleSettingsError(
          400,
          'INVALID_AVAILABILITY_WINDOW',
          'endMinute must be strictly greater than startMinute'
        );
      }

      normalized.push({ weekday, startMinute, endMinute });
    }

    return this.store.replaceAvailability(profile.id, normalized);
  }

  /**
   * Case 2 (PRD Q1): The existing LinkedIn integration only validates the URL & user-declared tenure;
   * it does not return verified job title/company from LinkedIn OAuth.
   * Therefore setting a role marks role_status = 'SELF_REPORTED' and queues it for Admin review (T12).
   */
  public static async updateRole(
    userId: string,
    input: { title?: string; company?: string }
  ): Promise<{ title: string; company: string; status: 'SELF_REPORTED' | 'VERIFIED' | 'NONE' }> {
    const profile = await this.requireExplorer(userId);
    const title = (input?.title || '').trim();
    const company = (input?.company || '').trim();

    if (!title || title.length > 120) {
      throw new HuddleSettingsError(400, 'INVALID_ROLE_TITLE', 'Role title is required (max 120 chars)');
    }
    if (!company || company.length > 120) {
      throw new HuddleSettingsError(400, 'INVALID_ROLE_COMPANY', 'Company name is required (max 120 chars)');
    }

    const prevTitle = (profile.role_title || '').trim();
    const prevCompany = (profile.role_company || '').trim();
    const roleChanged = title !== prevTitle || company !== prevCompany;

    const nextStatus = roleChanged ? 'SELF_REPORTED' : (profile.role_status || 'SELF_REPORTED');
    const nextVerifiedAt = roleChanged ? null : (profile.role_verified_at || null);

    await this.store.updateProfile(profile.id, {
      role_title: title,
      role_company: company,
      role_status: nextStatus,
      role_verified_at: nextVerifiedAt,
    });

    if (roleChanged) {
      await this.store.queueRoleReview(profile.id, {
        title,
        company,
        linkedinUrl: profile.linkedin_profile_url,
      });
    }

    return {
      title,
      company,
      status: nextStatus,
    };
  }

  public static async submitPan(
    userId: string,
    input: { pan?: string; email?: string; phone?: string; name?: string }
  ): Promise<{
    panLast4: string;
    panVerified: boolean;
    panKycStatus: 'PENDING' | 'VERIFIED' | 'FAILED';
    cashfreeVendorId: string;
    payoutReviewStatus: string;
  }> {
    const profile = await this.requireExplorer(userId);
    const panNormalized = (input?.pan || '').trim().toUpperCase();

    if (!PAN_REGEX.test(panNormalized)) {
      throw new HuddleSettingsError(400, 'INVALID_PAN', 'PAN must match format ABCDE1234F');
    }

    const contact = this.store.getUserContact ? await this.store.getUserContact(userId) : {};
    const realEmail = (input?.email || contact.email || '').trim();
    const rawPhone = (input?.phone || profile.phone || contact.phone || '').replace(/^\+91/, '').replace(/\D/g, '');

    if (!realEmail || realEmail === 'explorer@neesh.ai' || realEmail === 'user@example.com') {
      throw new HuddleSettingsError(400, 'EMAIL_REQUIRED', 'A valid verified account email is required for vendor KYC');
    }
    if (!/^[6-9]\d{9}$/.test(rawPhone)) {
      throw new HuddleSettingsError(400, 'VALID_PHONE_REQUIRED', 'A valid 10-digit Indian mobile number is required for vendor KYC');
    }

    const kycResult = await this.store.submitVendorPanKyc({
      explorerId: profile.id,
      existingVendorId: profile.cashfree_vendor_id,
      pan: panNormalized,
      name: input?.name || profile.display_name,
      email: realEmail,
      phone: rawPhone,
      upiId: profile.upi_id,
    });

    const kycStatus: 'PENDING' | 'VERIFIED' | 'FAILED' =
      kycResult.kycStatus || (kycResult.panVerified ? 'VERIFIED' : 'PENDING');

    const verifiedName = (kycResult.verifiedName || '').trim() || null;
    const expectedLegalName = (profile.verified_legal_name || '').trim() || null;
    let payoutReviewStatus: string;
    if (!verifiedName) {
      // Cashfree did not return a verified legal/bank name -> hold for admin review; never trust typed input
      payoutReviewStatus = 'PENDING_ADMIN_NAME_REVIEW';
    } else if (
      expectedLegalName &&
      verifiedName.toLowerCase().replace(/\s+/g, ' ') !==
        expectedLegalName.toLowerCase().replace(/\s+/g, ' ')
    ) {
      payoutReviewStatus = 'MISMATCH_HELD';
    } else {
      payoutReviewStatus = 'VERIFIED';
    }

    const phoneChanged = Boolean(profile.phone && rawPhone !== profile.phone);
    const vendorChanged = Boolean(
      profile.cashfree_vendor_id && kycResult.vendorId && kycResult.vendorId !== profile.cashfree_vendor_id
    );

    const patch: Partial<ExplorerSettingsProfile> = {
      pan_last4: kycResult.panLast4,
      pan_verified: Boolean(kycResult.panVerified),
      pan_kyc_status: kycStatus,
      phone: rawPhone,
      cashfree_vendor_id: kycResult.vendorId,
      cashfree_verified_name: verifiedName,
      payout_review_status: payoutReviewStatus,
    };
    if (phoneChanged || vendorChanged) {
      patch.payout_paused_until = new Date(
        Date.now() + GRADE_ANTI_CHEAT_RULES.payoutChangePauseDays * 86400000
      ).toISOString();
    }

    await this.store.updateProfile(profile.id, patch);

    if (this.store === defaultSupabaseStore) {
      AbuseCaseService.flagIdentityMatchesForCandidate({
        userId,
        phone: rawPhone,
        vendorId: kycResult.vendorId,
      }).catch(() => {});
    }

    return {
      panLast4: kycResult.panLast4,
      panVerified: Boolean(kycResult.panVerified),
      panKycStatus: kycStatus,
      cashfreeVendorId: kycResult.vendorId,
      payoutReviewStatus,
    };
  }

  public static async recheckPanStatus(
    userId: string
  ): Promise<{ panLast4: string | null; panVerified: boolean; panKycStatus: 'NONE' | 'PENDING' | 'VERIFIED' | 'FAILED'; cashfreeVendorId: string | null }> {
    const profile = await this.requireExplorer(userId);
    if (!profile.cashfree_vendor_id || !this.store.fetchVendorKycStatus) {
      return {
        panLast4: profile.pan_last4 || null,
        panVerified: Boolean(profile.pan_verified),
        panKycStatus: profile.pan_kyc_status || 'NONE',
        cashfreeVendorId: profile.cashfree_vendor_id || null,
      };
    }

    const remote = await this.store.fetchVendorKycStatus(profile.cashfree_vendor_id);
    const updated = await this.store.updateProfile(profile.id, {
      pan_verified: remote.panVerified,
      pan_kyc_status: remote.kycStatus,
    });
    return {
      panLast4: updated.pan_last4 || null,
      panVerified: Boolean(updated.pan_verified),
      panKycStatus: updated.pan_kyc_status || remote.kycStatus,
      cashfreeVendorId: updated.cashfree_vendor_id || null,
    };
  }
}
