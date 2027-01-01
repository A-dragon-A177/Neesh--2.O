import { supabase } from '../config/supabase';
import { isHuddlesEnabled, isLocalStoreEnabled, isPaidHuddlesEnabled } from '../config/featureFlags';
import {
  HUDDLE_DURATIONS,
  MAX_OFFER_ROUNDS,
  MAX_OPEN_NEGOTIATIONS_PER_FOUNDER,
  OFFER_TTL_HOURS,
  PAY_WINDOW_HOURS,
  SHORT_HUDDLE_MAX_AHEAD_DAYS,
  SHORT_HUDDLE_MIN_LEAD_HOURS,
} from '../constants/huddlePricing';
import { canCharge, gradeMaxPricePaise } from '../constants/gradeRules';
import { AbuseCaseService } from './AbuseCaseService';
import { explorerCommission, founderFee, gstOn } from './HuddleMoney';
import {
  ACTIVE_HUDDLE_STATES,
  HuddleError,
  HuddleRow,
  HuddleService,
} from './HuddleService';
import { LocalHuddleStore, isSchemaCacheMissingError } from './LocalHuddleStore';
import { NotificationService, type NotificationType } from './NotificationService';
import { InAppNotificationService } from './InAppNotificationService';
import { PushService } from './PushService';

export interface HuddleOfferRow {
  id: string;
  huddle_id: string;
  round: number;
  from_role: 'FOUNDER' | 'EXPLORER';
  price_paise: number | string;
  duration_minutes: number;
  starts_at: string | null;
  status: 'OPEN' | 'ACCEPTED' | 'COUNTERED' | 'DECLINED' | 'EXPIRED';
  expires_at: string;
  created_at?: string;
}

export interface ExplorerOfferContext {
  id: string;
  user_id: string;
  pioneer_grade?: string;
  is_banned?: boolean;
  linkedin_verified?: boolean;
  paid_huddles_enabled: boolean;
  free_huddles_enabled: boolean;
  fixed_price_only: boolean;
  paid_blocked?: boolean;
  paid_blocked_load_error?: boolean;
  payout_paused_until?: string | null;
  penalty_paid_paused_until?: string | null;
  complaint_paused_until?: string | null;
  payout_review_status?: string | null;
  email?: string;
}

export interface SparkOfferContext {
  id: string;
  founder_id: string;
  domain_id: string;
}

export interface ExplorerPriceContext {
  durationMinutes: number;
  usualPricePaise: number;
  floorPaise: number;
}

export interface ExplorerAvailabilityContext {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface CreateHuddleOfferInput {
  listedDurationMinutes?: number;
  free?: boolean;
  isFree?: boolean;
  startsAt?: string | null;
  custom?: {
    pricePaise: number | string;
    durationMinutes: number;
    startsAt?: string | null;
  };
}

export interface CreateHuddleInput {
  explorerId: string;
  sparkId: string;
  sourceInteractionId?: string | null;
  question: string;
  offer: CreateHuddleOfferInput;
}

export interface CounterOfferInput {
  pricePaise: number | string;
  durationMinutes: number;
  startsAt?: string | null;
}

export interface HuddleOfferStoreAdapter {
  getExplorerContext(explorerId: string): Promise<ExplorerOfferContext | null>;
  getExplorerPrices(explorerId: string): Promise<ExplorerPriceContext[]>;
  getExplorerAvailability(explorerId: string): Promise<ExplorerAvailabilityContext[]>;
  getSparkContext(sparkId: string): Promise<SparkOfferContext | null>;
  countOpenNegotiations(founderUserId: string): Promise<number>;
  hasActiveHuddleWithPair(founderUserId: string, explorerId: string): Promise<boolean>;
  createHuddleWithInitialOffer(params: {
    huddle: Omit<HuddleRow, 'id' | 'version'>;
    offer: Omit<HuddleOfferRow, 'id' | 'huddle_id'>;
  }): Promise<{ huddle: HuddleRow; offer: HuddleOfferRow }>;
  getOffersForHuddle(huddleId: string): Promise<HuddleOfferRow[]>;
  updateOfferStatus(offerId: string, status: HuddleOfferRow['status']): Promise<void>;
  insertCounterOffer(offer: Omit<HuddleOfferRow, 'id'>): Promise<HuddleOfferRow>;
  listHuddlesForUser(userId: string, asRole: 'founder' | 'explorer', tab?: string): Promise<HuddleRow[]>;
  countMessagesForHuddle(huddleId: string): Promise<number>;
}

const ALLOWED_DURATION_SET = new Set<number>(HUDDLE_DURATIONS);
const SHORT_DURATIONS = new Set<number>([30, 60]);

function parseIntegerPaise(raw: unknown, fieldName: string): bigint {
  if (typeof raw === 'bigint') return raw;
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 0) {
      throw new HuddleError(400, 'INVALID_PRICE', `${fieldName} must be an integer paise amount`);
    }
    return BigInt(raw);
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    return BigInt(raw.trim());
  }
  throw new HuddleError(400, 'INVALID_PRICE', `${fieldName} must be an integer paise amount`);
}

function isWithinIstAvailability(
  startsAt: Date,
  windows: ExplorerAvailabilityContext[]
): boolean {
  if (windows.length === 0) return true;
  // Convert UTC timestamp to IST (UTC + 5h30m)
  const istMs = startsAt.getTime() + (5 * 60 + 30) * 60 * 1000;
  const istDate = new Date(istMs);
  const weekday = istDate.getUTCDay();
  const minuteOfDay = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  return windows.some(
    (w) => w.weekday === weekday && minuteOfDay >= w.startMinute && minuteOfDay < w.endMinute
  );
}

function computeOfferExpiry(now: Date, startsAt: Date | null): Date {
  const ttlMs = OFFER_TTL_HOURS * 60 * 60 * 1000;
  const maxExpiry = new Date(now.getTime() + ttlMs);
  if (!startsAt) return maxExpiry;
  const oneHourBeforeStart = new Date(startsAt.getTime() - 60 * 60 * 1000);
  return oneHourBeforeStart < maxExpiry ? oneHourBeforeStart : maxExpiry;
}

function computePayBy(now: Date, startsAt: Date | null): Date {
  const payWindowMs = PAY_WINDOW_HOURS * 60 * 60 * 1000;
  const maxPayBy = new Date(now.getTime() + payWindowMs);
  if (!startsAt) return maxPayBy;
  const oneHourBeforeStart = new Date(startsAt.getTime() - 60 * 60 * 1000);
  return oneHourBeforeStart < maxPayBy ? oneHourBeforeStart : maxPayBy;
}

const defaultSupabaseStore: HuddleOfferStoreAdapter = {
  async getExplorerContext(explorerId: string) {
    const { data, error } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, pioneer_grade, is_banned, linkedin_verified, paid_huddles_enabled, free_huddles_enabled, fixed_price_only')
      .eq('id', explorerId)
      .maybeSingle();
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        const seed = LocalHuddleStore.getExplorerSeed(explorerId);
        return seed
          ? {
              id: seed.id,
              user_id: seed.user_id,
              pioneer_grade: seed.pioneer_grade,
              linkedin_verified: seed.linkedin_verified,
              paid_huddles_enabled: seed.paid_huddles_enabled,
              free_huddles_enabled: seed.free_huddles_enabled,
              fixed_price_only: seed.fixed_price_only,
            }
          : null;
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    if (!data) {
      const seed = isLocalStoreEnabled() ? LocalHuddleStore.getExplorerSeed(explorerId) : null;
      return seed
        ? {
            id: seed.id,
            user_id: seed.user_id,
            pioneer_grade: seed.pioneer_grade,
            linkedin_verified: seed.linkedin_verified,
            paid_huddles_enabled: seed.paid_huddles_enabled,
            free_huddles_enabled: seed.free_huddles_enabled,
            fixed_price_only: seed.fixed_price_only,
          }
        : null;
    }

    let email: string | undefined;
    try {
      const { data: authRes } = await supabase.auth.admin.getUserById(data.user_id);
      email = authRes?.user?.email || undefined;
    } catch {
      email = undefined;
    }

    let paidBlocked = false;
    let paidBlockedLoadError = false;
    let penaltyPausedUntil: string | null = null;
    let complaintPausedUntil: string | null = null;
    let payoutPausedUntil: string | null = null;
    let payoutReviewStatus: string | null = null;
    try {
      const [{ data: gs, error: gsErr }, { data: priv, error: privErr }] = await Promise.all([
        supabase
          .from('explorer_grade_state')
          .select('paid_blocked, penalty_paid_paused_until, complaint_paused_until')
          .eq('explorer_id', explorerId)
          .maybeSingle(),
        supabase
          .from('explorer_private')
          .select('payout_paused_until, payout_review_status')
          .eq('explorer_id', explorerId)
          .maybeSingle(),
      ]);
      if (gsErr || privErr) {
        paidBlockedLoadError = true;
      } else {
        paidBlocked = Boolean(gs?.paid_blocked);
        penaltyPausedUntil = gs?.penalty_paid_paused_until || null;
        complaintPausedUntil = gs?.complaint_paused_until || null;
        payoutPausedUntil = priv?.payout_paused_until || null;
        payoutReviewStatus = priv?.payout_review_status || null;
      }
    } catch {
      paidBlockedLoadError = true;
    }

    return {
      ...(data as any),
      paid_blocked: paidBlocked,
      paid_blocked_load_error: paidBlockedLoadError,
      payout_paused_until: payoutPausedUntil,
      penalty_paid_paused_until: penaltyPausedUntil,
      complaint_paused_until: complaintPausedUntil,
      payout_review_status: payoutReviewStatus,
      email,
    } as ExplorerOfferContext;
  },

  async getExplorerPrices(explorerId: string) {
    const { data, error } = await supabase
      .from('explorer_huddle_prices')
      .select('duration_minutes, usual_price_paise, floor_paise')
      .eq('explorer_id', explorerId);
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.getExplorerSeed(explorerId)?.prices || [];
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    if ((!data || data.length === 0) && isLocalStoreEnabled()) {
      const localPrices = LocalHuddleStore.getExplorerSeed(explorerId)?.prices;
      if (localPrices) return localPrices;
    }
    return (data || []).map((r: any) => ({
      durationMinutes: Number(r.duration_minutes),
      usualPricePaise: Number(r.usual_price_paise),
      floorPaise: Number(r.floor_paise),
    }));
  },

  async getExplorerAvailability(explorerId: string) {
    const { data, error } = await supabase
      .from('explorer_availability')
      .select('weekday, start_minute, end_minute')
      .eq('explorer_id', explorerId);
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.getExplorerSeed(explorerId)?.availability || [];
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return (data || []).map((w: any) => ({
      weekday: Number(w.weekday),
      startMinute: Number(w.start_minute),
      endMinute: Number(w.end_minute),
    }));
  },

  async getSparkContext(sparkId: string) {
    const { data, error } = await supabase
      .from('sparks')
      .select('id, founder_id, domain_id')
      .eq('id', sparkId)
      .maybeSingle();
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.getSparkOfferContext(sparkId);
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return (data as SparkOfferContext | null) || (isLocalStoreEnabled() ? LocalHuddleStore.getSparkOfferContext(sparkId) : null);
  },

  async countOpenNegotiations(founderUserId: string) {
    const { count, error } = await supabase
      .from('direct_requests')
      .select('*', { count: 'exact', head: true })
      .eq('kind', 'HUDDLE')
      .eq('founder_id', founderUserId)
      .eq('state', 'NEGOTIATING');
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.countOpenNegotiations(founderUserId);
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return count || 0;
  },

  async hasActiveHuddleWithPair(founderUserId: string, explorerId: string) {
    const { count, error } = await supabase
      .from('direct_requests')
      .select('*', { count: 'exact', head: true })
      .eq('kind', 'HUDDLE')
      .eq('founder_id', founderUserId)
      .eq('explorer_id', explorerId)
      .in('state', [...ACTIVE_HUDDLE_STATES]);
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.hasActiveHuddleWithPair(founderUserId, explorerId, ACTIVE_HUDDLE_STATES);
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return (
      (count || 0) > 0 ||
      (isLocalStoreEnabled() && LocalHuddleStore.hasActiveHuddleWithPair(founderUserId, explorerId, ACTIVE_HUDDLE_STATES))
    );
  },

  async createHuddleWithInitialOffer({ huddle, offer }) {
    const { data: dr, error: drError } = await supabase
      .from('direct_requests')
      .insert(huddle)
      .select('*')
      .single();

    if (drError || !dr) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(drError)) {
        return LocalHuddleStore.createHuddleWithInitialOffer({ huddle, offer }) as {
          huddle: HuddleRow;
          offer: HuddleOfferRow;
        };
      }
      if (drError?.code === '23505') {
        throw new HuddleError(409, 'ACTIVE_HUDDLE_EXISTS', 'An active Huddle already exists with this Explorer');
      }
      throw new HuddleError(500, 'DB_ERROR', drError?.message || 'Failed to create Huddle');
    }

    const { data: offerRow, error: offerError } = await supabase
      .from('huddle_offers')
      .insert({ ...offer, huddle_id: dr.id })
      .select('*')
      .single();

    if (offerError || !offerRow) {
      await supabase.from('direct_requests').delete().eq('id', dr.id);
      throw new HuddleError(500, 'DB_ERROR', offerError?.message || 'Failed to create initial offer');
    }

    await supabase.from('huddle_events').insert({
      huddle_id: dr.id,
      from_state: null,
      to_state: 'NEGOTIATING',
      actor: 'FOUNDER',
      meta: { round: 1, pricePaise: String(offer.price_paise), durationMinutes: offer.duration_minutes },
    });

    return { huddle: dr as HuddleRow, offer: offerRow as HuddleOfferRow };
  },

  async getOffersForHuddle(huddleId: string) {
    const { data, error } = await supabase
      .from('huddle_offers')
      .select('*')
      .eq('huddle_id', huddleId)
      .order('round', { ascending: true });
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.getOffersForHuddle(huddleId) as HuddleOfferRow[];
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    const rows = (data || []) as HuddleOfferRow[];
    return rows.length > 0
      ? rows
      : isLocalStoreEnabled()
        ? (LocalHuddleStore.getOffersForHuddle(huddleId) as HuddleOfferRow[])
        : [];
  },

  async updateOfferStatus(offerId: string, status: HuddleOfferRow['status']) {
    const { error } = await supabase
      .from('huddle_offers')
      .update({ status })
      .eq('id', offerId);
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        LocalHuddleStore.updateOfferStatus(offerId, status);
        return;
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    if (isLocalStoreEnabled()) {
      LocalHuddleStore.updateOfferStatus(offerId, status);
    }
  },

  async insertCounterOffer(offer: Omit<HuddleOfferRow, 'id'>) {
    const { data, error } = await supabase
      .from('huddle_offers')
      .insert(offer)
      .select('*')
      .single();
    if (error || !data) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.insertCounterOffer(offer) as HuddleOfferRow;
      }
      throw new HuddleError(500, 'DB_ERROR', error?.message || 'Failed to insert counter offer');
    }
    return data as HuddleOfferRow;
  },

  async listHuddlesForUser(userId: string, asRole: 'founder' | 'explorer', tab?: string) {
    let query = supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .order('created_at', { ascending: false });

    if (asRole === 'founder') {
      query = query.eq('founder_id', userId);
    } else {
      const { data: exp, error: expErr } = await supabase
        .from('explorer_profiles')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();
      if (expErr && isSchemaCacheMissingError(expErr)) {
        if (isLocalStoreEnabled()) {
          return LocalHuddleStore.listHuddlesForUser(userId, asRole, tab) as HuddleRow[];
        }
        throw new HuddleError(500, 'DB_ERROR', expErr.message);
      }
      if (!exp) {
        return isLocalStoreEnabled() ? (LocalHuddleStore.listHuddlesForUser(userId, asRole, tab) as HuddleRow[]) : [];
      }
      query = query.eq('explorer_id', exp.id);
    }

    const normalizedTab = (tab || '').toLowerCase();
    if (normalizedTab === 'offers') {
      query = query.in('state', ['NEGOTIATING', 'AGREED']);
    } else if (normalizedTab === 'upcoming') {
      query = query.eq('state', 'SCHEDULED');
    } else if (normalizedTab === 'open') {
      query = query.eq('state', 'OPEN');
    } else if (normalizedTab === 'awaiting_note') {
      query = query.in('state', ['CLOSED_AWAITING_NOTE', 'NOTE_SUBMITTED', 'DISPUTED']);
    } else if (normalizedTab === 'history') {
      query = query.in('state', ['COMPLETED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'REFUNDED', 'NOT_COMPLETED']);
    }

    const { data, error } = await query;
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.listHuddlesForUser(userId, asRole, tab) as HuddleRow[];
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    const dbRows = (data || []) as HuddleRow[];
    if (isLocalStoreEnabled()) {
      const localRows = LocalHuddleStore.listHuddlesForUser(userId, asRole, tab) as HuddleRow[];
      const seen = new Set(dbRows.map((r) => r.id));
      for (const lr of localRows) {
        if (!seen.has(lr.id)) dbRows.push(lr);
      }
    }
    return dbRows;
  },

  async countMessagesForHuddle(huddleId: string) {
    const { count, error } = await supabase
      .from('huddle_messages')
      .select('*', { count: 'exact', head: true })
      .eq('huddle_id', huddleId);
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.countMessagesForHuddle(huddleId);
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return (count || 0) || (isLocalStoreEnabled() ? LocalHuddleStore.countMessagesForHuddle(huddleId) : 0);
  },
};

export class HuddleOfferService {
  private static store: HuddleOfferStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: HuddleOfferStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  private static validateStartTime(
    durationMinutes: number,
    rawStartsAt: string | null | undefined,
    availability: ExplorerAvailabilityContext[],
    now: Date
  ): { startsAt: Date | null; warnings: string[] } {
    const warnings: string[] = [];

    if (!SHORT_DURATIONS.has(durationMinutes)) {
      if (rawStartsAt) {
        const parsed = new Date(rawStartsAt);
        if (isNaN(parsed.getTime())) {
          throw new HuddleError(400, 'INVALID_START_TIME', 'Invalid startsAt timestamp');
        }
        const maxLongStart = new Date(now.getTime() + SHORT_HUDDLE_MAX_AHEAD_DAYS * 24 * 60 * 60 * 1000);
        if (parsed < now) {
          throw new HuddleError(422, 'INVALID_START_TIME', 'Start date cannot be in the past');
        }
        if (parsed > maxLongStart) {
          throw new HuddleError(
            422,
            'INVALID_START_TIME',
            `Long Huddles must start within ${SHORT_HUDDLE_MAX_AHEAD_DAYS} days`
          );
        }
        return { startsAt: parsed, warnings };
      }
      return { startsAt: null, warnings };
    }

    if (!rawStartsAt) {
      throw new HuddleError(
        400,
        'STARTS_AT_REQUIRED',
        'startsAt is required for 30 and 60 minute Huddles'
      );
    }

    const startsAt = new Date(rawStartsAt);
    if (isNaN(startsAt.getTime())) {
      throw new HuddleError(400, 'INVALID_START_TIME', 'Invalid startsAt timestamp');
    }

    const minStart = new Date(now.getTime() + SHORT_HUDDLE_MIN_LEAD_HOURS * 60 * 60 * 1000);
    const maxStart = new Date(now.getTime() + SHORT_HUDDLE_MAX_AHEAD_DAYS * 24 * 60 * 60 * 1000);

    if (startsAt < minStart) {
      throw new HuddleError(
        422,
        'INVALID_START_TIME',
        `Short Huddles must start at least ${SHORT_HUDDLE_MIN_LEAD_HOURS} hours from now`
      );
    }
    if (startsAt > maxStart) {
      throw new HuddleError(
        422,
        'INVALID_START_TIME',
        `Short Huddles must start within ${SHORT_HUDDLE_MAX_AHEAD_DAYS} days`
      );
    }

    if (availability.length > 0 && !isWithinIstAvailability(startsAt, availability)) {
      warnings.push('OUTSIDE_AVAILABILITY');
    }

    return { startsAt, warnings };
  }

  private static assertPaidOfferAllowedNow(
    explorer: ExplorerOfferContext,
    now: Date,
    prefix: string
  ): void {
    if (explorer.is_banned || explorer.pioneer_grade === 'SUSPENDED' || explorer.pioneer_grade === 'DELETED') {
      throw new HuddleError(403, 'USER_BANNED', 'This Explorer is banned from paid Huddles');
    }
    if (explorer.paid_blocked_load_error) {
      throw new HuddleError(
        503,
        'WARNING_STATUS_UNAVAILABLE',
        'Unable to verify Explorer rating warning status right now. Please try again.'
      );
    }
    if (explorer.paid_blocked) {
      throw new HuddleError(
        403,
        'DEMOTION_WARNING_PAID_BLOCKED',
        `${prefix} — temporarily blocked while this Explorer is under a rating warning`
      );
    }
    if (explorer.payout_paused_until && new Date(explorer.payout_paused_until) > now) {
      throw new HuddleError(
        403,
        'PAYOUT_CHANGE_PAUSED',
        `${prefix} for 14 days after a payout account change`
      );
    }
    if (explorer.penalty_paid_paused_until && new Date(explorer.penalty_paid_paused_until) > now) {
      throw new HuddleError(
        403,
        'PENALTY_PAID_PAUSED',
        `${prefix} during a 90-day abuse penalty pause`
      );
    }
    if (explorer.complaint_paused_until && new Date(explorer.complaint_paused_until) > now) {
      throw new HuddleError(
        403,
        'COMPLAINT_PAID_PAUSED',
        `${prefix} during a 30-day upheld complaint pause`
      );
    }
    if (
      explorer.payout_review_status === 'MISMATCH_HELD' ||
      explorer.payout_review_status === 'ADMIN_REJECTED'
    ) {
      throw new HuddleError(
        403,
        'PAYOUT_NAME_HELD',
        `${prefix} while payout identity review is held or rejected`
      );
    }
  }

  private static validateTerms(params: {
    explorer: ExplorerOfferContext;
    prices: ExplorerPriceContext[];
    availability: ExplorerAvailabilityContext[];
    pricePaise: bigint;
    durationMinutes: number;
    startsAtRaw?: string | null;
    now: Date;
  }): { startsAt: Date | null; warnings: string[] } {
    const { explorer, prices, availability, pricePaise, durationMinutes, startsAtRaw, now } = params;

    // Step 5: Length validation
    if (!ALLOWED_DURATION_SET.has(durationMinutes)) {
      throw new HuddleError(400, 'INVALID_DURATION', 'Invalid Huddle duration');
    }

    const priceRow = prices.find((p) => p.durationMinutes === durationMinutes);
    if (pricePaise > 0n && !priceRow) {
      throw new HuddleError(
        422,
        'DURATION_NOT_ACCEPTED',
        `Explorer does not accept paid Huddles of ${durationMinutes} minutes`
      );
    }

    // Step 6: Price validation
    if (pricePaise === 0n) {
      if (!explorer.free_huddles_enabled) {
        throw new HuddleError(422, 'FREE_NOT_OFFERED', 'This Explorer does not offer Free Huddles');
      }
    } else {
      if (!isPaidHuddlesEnabled()) {
        throw new HuddleError(403, 'PAID_HUDDLES_DISABLED', 'Paid Huddles are currently disabled. Free Huddles are still available.');
      }
      if (!explorer.paid_huddles_enabled) {
        throw new HuddleError(422, 'PAID_NOT_OFFERED', 'This Explorer does not offer Paid Huddles');
      }
      // Free Huddles need no LinkedIn check. Money does.
      if (explorer.linkedin_verified === false) {
        throw new HuddleError(422, 'EXPLORER_INACTIVE', 'This Explorer can only take free Huddles until their LinkedIn is checked');
      }
      const grade = explorer.pioneer_grade || 'NEW';
      const gradeMax = gradeMaxPricePaise(grade);
      if (!canCharge(grade) || gradeMax <= 0n) {
        throw new HuddleError(
          403,
          'GRADE_CANNOT_CHARGE',
          `Explorers at ${grade} grade cannot offer Paid Huddles`
        );
      }
      if (!priceRow) {
        throw new HuddleError(422, 'DURATION_NOT_ACCEPTED', 'Duration is not in Explorer price list');
      }
      const floorPaise = BigInt(priceRow.floorPaise);
      if (pricePaise < floorPaise) {
        throw new HuddleError(
          422,
          'BELOW_FLOOR',
          `Offer price ₹${Math.round(Number(pricePaise) / 100)} is below Explorer floor ₹${Math.round(Number(floorPaise) / 100)}`,
          { floorPaise: Number(floorPaise) }
        );
      }
      if (pricePaise > gradeMax) {
        throw new HuddleError(
          400,
          'PRICE_ABOVE_MAXIMUM',
          `Price cannot exceed ₹${Math.round(Number(gradeMax) / 100)} (${gradeMax} paise) for ${grade} grade`
        );
      }
    }

    // Step 7: Start time validation
    return this.validateStartTime(durationMinutes, startsAtRaw, availability, now);
  }

  /**
   * Tells one person about a Huddle in the bell, and on their phone if they use the app. Without the app they get an
   * email instead. Payment emails always go out. Never blocks the request.
   */
  private static tell(to: {
    userId: string;
    email?: string | null;
    senderUserId: string;
    huddleId: string;
    emailType?: NotificationType;
    data?: Record<string, unknown>;
    /** Leave out when HuddleNotices already shows this step in the bell. */
    bell?: { title: string; body: string; dedup: string };
  }): void {
    // The bell also sends the phone notification. Test stores have no real people to tell.
    const real = this.store === defaultSupabaseStore;
    const email = async () => {
      if (!to.emailType || !to.email) return;
      await NotificationService.send({
        userId: real ? to.userId : undefined,
        type: to.emailType,
        recipientEmail: to.email,
        data: { huddleId: to.huddleId, ...to.data },
      });
    };
    if (real && to.bell) {
      void InAppNotificationService.notify({
        userId: to.userId,
        senderUserId: to.senderUserId,
        kind: 'HUDDLE',
        title: to.bell.title,
        body: to.bell.body,
        link: `/huddles/${to.huddleId}`,
        dedupKey: `huddle_${to.bell.dedup}_${to.huddleId}`,
        emailInstead: email,
      });
      return;
    }
    // HuddleNotices already sent this step to the phone.
    const phoneIsEnough = real && to.emailType !== 'HUDDLE_AGREED_PAY_NOW' ? PushService.hasPhone(to.userId) : Promise.resolve(false);
    void phoneIsEnough.then((yes) => (yes ? undefined : email())).catch(() => {});
  }

  /**
   * POST /api/huddles — Creates a Huddle and Offer #1 in exact PRD FR-4 validation order.
   */
  public static async createHuddle(
    founderUserId: string,
    input: CreateHuddleInput,
    now: Date = new Date()
  ): Promise<{ huddle: HuddleRow; offer: HuddleOfferRow; warnings: string[] }> {
    // 1. Flag & Explorer active check
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    if (!input?.explorerId || !input?.sparkId) {
      throw new HuddleError(400, 'INVALID_INPUT', 'explorerId and sparkId are required');
    }

    if (this.store === defaultSupabaseStore) {
      await AbuseCaseService.assertNotBanned(founderUserId);
    }

    const question = (input.question || '').trim();
    if (!question || question.length > 500) {
      throw new HuddleError(400, 'INVALID_QUESTION', 'question is required (1 to 500 chars)');
    }

    const explorer = await this.store.getExplorerContext(input.explorerId);
    if (!explorer) {
      throw new HuddleError(404, 'EXPLORER_NOT_FOUND', 'Explorer not found');
    }
    if (explorer.is_banned) {
      throw new HuddleError(403, 'USER_BANNED', 'This Explorer is banned from Huddles');
    }
    if (this.store === defaultSupabaseStore) {
      await AbuseCaseService.assertNotBanned(explorer.user_id);
      const { SafetyEnforcementService } = await import('./SafetyEnforcementService');
      await SafetyEnforcementService.assertNotBlocked(founderUserId, explorer.user_id, 'invite this Explorer to a Huddle');
    }
    if (
      explorer.pioneer_grade === 'SUSPENDED' ||
      explorer.pioneer_grade === 'DELETED'
    ) {
      throw new HuddleError(422, 'EXPLORER_INACTIVE', 'Explorer profile is not active');
    }
    if (!explorer.paid_huddles_enabled && !explorer.free_huddles_enabled) {
      throw new HuddleError(422, 'EXPLORER_HUDDLES_DISABLED', 'Explorer has not enabled Huddles');
    }
    if (explorer.user_id === founderUserId) {
      throw new HuddleError(403, 'SELF_HUDDLE_FORBIDDEN', 'Cannot create a Huddle with yourself');
    }

    // 2. Spark ownership check + domain_id copy
    const spark = await this.store.getSparkContext(input.sparkId);
    if (!spark) {
      throw new HuddleError(404, 'SPARK_NOT_FOUND', 'Spark not found');
    }
    if (spark.founder_id !== founderUserId) {
      throw new HuddleError(403, 'NOT_SPARK_OWNER', 'Spark does not belong to you');
    }

    // 3. Concurrency caps (<= 3 open negotiations, 0 active Huddles with this Explorer)
    const [openCount, hasActivePair] = await Promise.all([
      this.store.countOpenNegotiations(founderUserId),
      this.store.hasActiveHuddleWithPair(founderUserId, explorer.id),
    ]);

    if (hasActivePair) {
      throw new HuddleError(
        409,
        'ACTIVE_HUDDLE_EXISTS',
        'You already have an active Huddle with this Explorer'
      );
    }
    if (openCount >= MAX_OPEN_NEGOTIATIONS_PER_FOUNDER) {
      throw new HuddleError(
        409,
        'MAX_OPEN_NEGOTIATIONS',
        `You can have at most ${MAX_OPEN_NEGOTIATIONS_PER_FOUNDER} open negotiations at once`
      );
    }

    const [prices, availability] = await Promise.all([
      this.store.getExplorerPrices(explorer.id),
      this.store.getExplorerAvailability(explorer.id),
    ]);

    // 4. Fixed-price-only resolution & offer parsing
    const offerInput = input.offer;
    if (!offerInput || (offerInput.listedDurationMinutes === undefined && !offerInput.custom)) {
      throw new HuddleError(400, 'INVALID_OFFER', 'offer must include listedDurationMinutes or custom terms');
    }

    let pricePaise: bigint;
    let durationMinutes: number;
    let startsAtRaw: string | null | undefined;

    if (explorer.fixed_price_only) {
      if (offerInput.custom) {
        throw new HuddleError(
          409,
          'FIXED_PRICE_ONLY',
          'This Explorer only accepts their listed fixed prices'
        );
      }
      durationMinutes = Number(offerInput.listedDurationMinutes);
      startsAtRaw = offerInput.startsAt;
      const wantsFree = Boolean(offerInput.free || offerInput.isFree);
      if (wantsFree) {
        pricePaise = 0n;
      } else {
        const listed = prices.find((p) => p.durationMinutes === durationMinutes);
        if (!listed) {
          throw new HuddleError(
            422,
            'DURATION_NOT_ACCEPTED',
            `Explorer does not list a fixed price for ${durationMinutes} minutes`
          );
        }
        pricePaise = BigInt(listed.usualPricePaise);
      }
    } else if (offerInput.custom) {
      durationMinutes = Number(offerInput.custom.durationMinutes);
      pricePaise = parseIntegerPaise(offerInput.custom.pricePaise, 'offer.custom.pricePaise');
      startsAtRaw = offerInput.custom.startsAt ?? offerInput.startsAt;
    } else {
      durationMinutes = Number(offerInput.listedDurationMinutes);
      startsAtRaw = offerInput.startsAt;
      const wantsFree = Boolean(offerInput.free || offerInput.isFree);
      if (wantsFree) {
        pricePaise = 0n;
      } else {
        const listed = prices.find((p) => p.durationMinutes === durationMinutes);
        if (!listed) {
          throw new HuddleError(
            422,
            'DURATION_NOT_ACCEPTED',
            `Explorer does not list a price for ${durationMinutes} minutes`
          );
        }
        pricePaise = BigInt(listed.usualPricePaise);
      }
    }

    // Steps 5, 6, 7: Length, Price/Floor, and Start time validation
    if (pricePaise > 0n) {
      HuddleOfferService.assertPaidOfferAllowedNow(explorer, now, 'New paid Huddle offers are paused');
    }

    const { startsAt, warnings } = this.validateTerms({
      explorer,
      prices,
      availability,
      pricePaise,
      durationMinutes,
      startsAtRaw,
      now,
    });

    // Step 9: expires_at = min(now + 24h, startsAt - 1h)
    const expiresAt = computeOfferExpiry(now, startsAt);

    const created = await this.store.createHuddleWithInitialOffer({
      huddle: {
        kind: 'HUDDLE',
        founder_id: founderUserId,
        explorer_id: explorer.id,
        spark_id: spark.id,
        source_interaction_id: input.sourceInteractionId || null,
        domain_id: spark.domain_id,
        message: question,
        fee_paise: Number(pricePaise),
        is_free: pricePaise === 0n,
        agreed_price_paise: null,
        agreed_duration_minutes: null,
        starts_at: startsAt ? startsAt.toISOString() : null,
        closes_at: null,
        pay_by: null,
        paid_at: null,
        founder_msg_count: 0,
        explorer_msg_count: 0,
        state: 'NEGOTIATING',
        expires_at: expiresAt.toISOString(),
        created_at: now.toISOString(),
      },
      offer: {
        round: 1,
        from_role: 'FOUNDER',
        price_paise: Number(pricePaise),
        duration_minutes: durationMinutes,
        starts_at: startsAt ? startsAt.toISOString() : null,
        status: 'OPEN',
        expires_at: expiresAt.toISOString(),
        created_at: now.toISOString(),
      },
    });

    const offerRecipientEmail = explorer.email || (await HuddleService.resolveUserEmail(explorer.user_id));
    this.tell({
      userId: explorer.user_id,
      email: offerRecipientEmail,
      senderUserId: founderUserId,
      huddleId: created.huddle.id,
      emailType: 'HUDDLE_OFFER',
      data: { pricePaise: Number(pricePaise), durationMinutes, question },
      bell: {
        title: pricePaise > 0n ? 'You have a new Huddle invite' : 'You have a new free Huddle invite',
        body: question,
        dedup: 'offer_1',
      },
    });

    return { ...created, warnings };
  }

  /**
   * POST /api/huddles/:id/counter — Alternates turns up to Round 3; validates floor & fixed price.
   */
  public static async counterOffer(
    huddleId: string,
    callerUserId: string,
    input: CounterOfferInput,
    now: Date = new Date()
  ): Promise<{ huddle: HuddleRow; offer: HuddleOfferRow; warnings: string[] }> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (huddle.state !== 'NEGOTIATING') {
      throw new HuddleError(409, 'INVALID_STATE', 'Huddle is not in NEGOTIATING state');
    }

    if (this.store === defaultSupabaseStore) {
      await AbuseCaseService.assertNotBanned(callerUserId);
    }

    const explorer = await this.store.getExplorerContext(huddle.explorer_id);
    if (!explorer) {
      throw new HuddleError(404, 'EXPLORER_NOT_FOUND', 'Explorer not found');
    }
    if (explorer.is_banned) {
      throw new HuddleError(403, 'USER_BANNED', 'Explorer is banned from Huddles');
    }

    // Step 4: Fixed price Explorers cannot receive or send counters
    if (explorer.fixed_price_only) {
      throw new HuddleError(
        409,
        'FIXED_PRICE_ONLY',
        'Counter-offers are disabled for Fixed Price Only Explorers'
      );
    }

    const offers = await this.store.getOffersForHuddle(huddleId);
    const latest = offers[offers.length - 1];
    if (!latest || latest.status !== 'OPEN') {
      throw new HuddleError(409, 'NO_OPEN_OFFER', 'No open offer to counter');
    }
    if (new Date(latest.expires_at) <= now) {
      throw new HuddleError(409, 'OFFER_EXPIRED', 'Current offer has expired');
    }

    // Step 8: Turn alternation + max 3 rounds
    if (latest.from_role === role) {
      throw new HuddleError(403, 'NOT_YOUR_TURN', 'It is not your turn to counter');
    }
    const nextRound = latest.round + 1;
    if (nextRound > MAX_OFFER_ROUNDS) {
      throw new HuddleError(
        409,
        'MAX_ROUNDS_REACHED',
        `Maximum of ${MAX_OFFER_ROUNDS} offer rounds reached; only accept or decline is allowed`
      );
    }

    const pricePaise = parseIntegerPaise(input?.pricePaise, 'pricePaise');
    const durationMinutes = Number(input?.durationMinutes);

    if (pricePaise > 0n) {
      HuddleOfferService.assertPaidOfferAllowedNow(explorer, now, 'Paid Huddle counters are paused');
    }

    const [prices, availability] = await Promise.all([
      this.store.getExplorerPrices(explorer.id),
      this.store.getExplorerAvailability(explorer.id),
    ]);

    const { startsAt, warnings } = this.validateTerms({
      explorer,
      prices,
      availability,
      pricePaise,
      durationMinutes,
      startsAtRaw: input?.startsAt,
      now,
    });

    // Step 9: expires_at = min(now + 24h, startsAt - 1h)
    const expiresAt = computeOfferExpiry(now, startsAt);

    await this.store.updateOfferStatus(latest.id, 'COUNTERED');
    const counter = await this.store.insertCounterOffer({
      huddle_id: huddleId,
      round: nextRound,
      from_role: role,
      price_paise: Number(pricePaise),
      duration_minutes: durationMinutes,
      starts_at: startsAt ? startsAt.toISOString() : null,
      status: 'OPEN',
      expires_at: expiresAt.toISOString(),
      created_at: now.toISOString(),
    });

    const recipientUserId = role === 'FOUNDER' ? explorer.user_id : huddle.founder_id;
    const recipientEmail =
      (role === 'FOUNDER' ? explorer.email : undefined) ||
      (await HuddleService.resolveUserEmail(recipientUserId));
    this.tell({
      userId: recipientUserId,
      email: recipientEmail,
      senderUserId: callerUserId,
      huddleId,
      emailType: 'HUDDLE_COUNTER',
      data: { round: nextRound, pricePaise: Number(pricePaise) },
      bell: {
        title: 'New terms for your Huddle',
        body: 'Open the Huddle to accept or decline them.',
        dedup: `offer_${nextRound}`,
      },
    });

    return { huddle, offer: counter, warnings };
  }

  /**
   * POST /api/huddles/:id/accept — Locks agreed terms, computes money, transitions state.
   */
  public static async acceptOffer(
    huddleId: string,
    callerUserId: string,
    now: Date = new Date()
  ): Promise<{ huddle: HuddleRow; offer: HuddleOfferRow }> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (huddle.state !== 'NEGOTIATING') {
      throw new HuddleError(409, 'INVALID_STATE', 'Huddle is not in NEGOTIATING state');
    }

    if (this.store === defaultSupabaseStore) {
      await AbuseCaseService.assertNotBanned(callerUserId);
      await AbuseCaseService.assertNotBanned(huddle.founder_id);
    }

    const offers = await this.store.getOffersForHuddle(huddleId);
    const latest = offers[offers.length - 1];
    if (!latest || latest.status !== 'OPEN') {
      throw new HuddleError(409, 'NO_OPEN_OFFER', 'No open offer to accept');
    }
    if (new Date(latest.expires_at) <= now) {
      throw new HuddleError(409, 'OFFER_EXPIRED', 'Current offer has expired');
    }
    if (latest.from_role === role) {
      throw new HuddleError(403, 'NOT_YOUR_TURN', 'Wait for the other party to respond');
    }

    const pricePaise = BigInt(latest.price_paise);
    const isFree = pricePaise === 0n;
    const expCtx = await this.store.getExplorerContext(huddle.explorer_id).catch(() => null);
    if (!expCtx) {
      throw new HuddleError(503, 'WARNING_STATUS_UNAVAILABLE', 'Unable to verify Explorer status right now. Please try again.');
    }
    if (expCtx.is_banned || expCtx.pioneer_grade === 'SUSPENDED' || expCtx.pioneer_grade === 'DELETED') {
      throw new HuddleError(403, 'USER_BANNED', 'This account cannot accept Huddles right now.');
    }
    if (!isFree) {
      HuddleOfferService.assertPaidOfferAllowedNow(expCtx, now, 'Accepting paid Huddles is paused');
      const grade = expCtx.pioneer_grade || 'NEW';
      const gradeMax = gradeMaxPricePaise(grade);
      if (!canCharge(grade) || pricePaise > gradeMax) {
        throw new HuddleError(
          409,
          'PRICE_EXCEEDS_CURRENT_GRADE',
          `This offer exceeds the Explorer's current ${grade} grade maximum.`
        );
      }
    }

    await this.store.updateOfferStatus(latest.id, 'ACCEPTED');
    const fFee = founderFee(pricePaise);
    const gFee = gstOn(fFee);
    const eComm = explorerCommission(pricePaise);
    const startsAtDate = latest.starts_at ? new Date(latest.starts_at) : null;
    const payBy = isFree ? null : computePayBy(now, startsAtDate);

    let updatedHuddle = await HuddleService.transition(
      huddleId,
      'AGREED',
      role,
      {
        agreed_price_paise: Number(pricePaise),
        agreed_duration_minutes: latest.duration_minutes,
        starts_at: startsAtDate ? startsAtDate.toISOString() : null,
        is_free: isFree,
        fee_paise: Number(pricePaise),
        founder_fee_paise: Number(fFee),
        gst_on_fee_paise: Number(gFee),
        explorer_commission_paise: Number(eComm),
        pay_by: payBy ? payBy.toISOString() : null,
        accepted_at: now.toISOString(),
      },
      { acceptedOfferId: latest.id, round: latest.round }
    );

    if (isFree) {
      const isShort = SHORT_DURATIONS.has(latest.duration_minutes);
      if (isShort) {
        updatedHuddle = await HuddleService.transition(
          huddleId,
          'SCHEDULED',
          'SYSTEM',
          {},
          { reason: 'FREE_SHORT_HUDDLE_SCHEDULED' }
        );
      } else {
        const closesAt = new Date(now.getTime() + latest.duration_minutes * 60 * 1000);
        updatedHuddle = await HuddleService.transition(
          huddleId,
          'OPEN',
          'SYSTEM',
          {
            starts_at: now.toISOString(),
            closes_at: closesAt.toISOString(),
          },
          { reason: 'FREE_LONG_HUDDLE_OPENED' }
        );
        const { founderEmail, explorerEmail } = await HuddleService.resolveParticipantEmails(updatedHuddle);
        for (const person of [
          { userId: huddle.founder_id, email: founderEmail },
          { userId: expCtx.user_id, email: explorerEmail },
        ]) {
          this.tell({
            ...person,
            senderUserId: callerUserId,
            huddleId,
            emailType: 'HUDDLE_OPEN',
          });
        }
      }
    } else {
      const founderEmail = await HuddleService.resolveUserEmail(huddle.founder_id);
      this.tell({
        userId: huddle.founder_id,
        email: founderEmail,
        senderUserId: expCtx.user_id,
        huddleId,
        emailType: 'HUDDLE_AGREED_PAY_NOW',
        data: { payBy: payBy?.toISOString() },
      });
    }

    return {
      huddle: updatedHuddle,
      offer: { ...latest, status: 'ACCEPTED' },
    };
  }

  /**
   * POST /api/huddles/:id/decline
   */
  public static async declineOffer(
    huddleId: string,
    callerUserId: string,
    now: Date = new Date()
  ): Promise<{ huddle: HuddleRow; offer: HuddleOfferRow }> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (huddle.state !== 'NEGOTIATING') {
      throw new HuddleError(409, 'INVALID_STATE', 'Huddle is not in NEGOTIATING state');
    }

    const offers = await this.store.getOffersForHuddle(huddleId);
    const latest = offers[offers.length - 1];
    if (!latest || latest.status !== 'OPEN') {
      throw new HuddleError(409, 'NO_OPEN_OFFER', 'No open offer to decline');
    }
    if (new Date(latest.expires_at) <= now) {
      throw new HuddleError(409, 'OFFER_EXPIRED', 'Current offer has expired');
    }
    if (latest.from_role === role) {
      throw new HuddleError(403, 'NOT_YOUR_TURN', 'Wait for the other party to respond');
    }

    await this.store.updateOfferStatus(latest.id, 'DECLINED');
    const updatedHuddle = await HuddleService.transition(
      huddleId,
      'DECLINED',
      role,
      { declined_at: now.toISOString() },
      { declinedOfferId: latest.id, round: latest.round }
    );

    return {
      huddle: updatedHuddle,
      offer: { ...latest, status: 'DECLINED' },
    };
  }

  public static async getHuddleDetails(huddleId: string, callerUserId: string) {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    const [offers, messagesCount] = await Promise.all([
      this.store.getOffersForHuddle(huddleId),
      this.store.countMessagesForHuddle(huddleId),
    ]);

    const safeHuddle =
      role === 'EXPLORER'
        ? { ...huddle, review_rating: null, review_text: null }
        : huddle;

    return {
      huddle: safeHuddle,
      role,
      offers,
      messagesCount,
    };
  }

  public static async listHuddles(
    callerUserId: string,
    asRole: 'founder' | 'explorer',
    tab?: string
  ): Promise<HuddleRow[]> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }
    const rows = await this.store.listHuddlesForUser(callerUserId, asRole, tab);
    if (asRole === 'explorer') {
      return rows.map((r) => ({ ...r, review_rating: null, review_text: null }));
    }
    return rows;
  }
}
