import { supabase } from '../config/supabase';
import { isHuddlesEnabled } from '../config/featureFlags';
import {
  FOUNDER_MIN_ACCOUNT_AGE_DAYS,
  FREE_HUDDLES_COUNTED_PER_MONTH,
} from '../constants/huddlePricing';
import { PLATFORM_SYSTEM_ID } from '../constants/pricing';
import { ExplorerCardCache } from './ExplorerCardCache';
import {
  explorerCommission,
  explorerGross,
  tcs,
  tds194O,
} from './HuddleMoney';
import { HuddlePaymentService } from './HuddlePaymentService';
import { HuddleError, HuddleRow, HuddleService } from './HuddleService';
import { CreateLedgerEntryInput, LedgerService } from './LedgerService';
import { NotificationService } from './NotificationService';

export interface ExplorerCompletionProfile {
  id: string;
  user_id: string;
  huddles_count: number;
  pan_last4: string | null;
  pan_verified: boolean;
  gst_registered: boolean;
  fy_gross_paise: number | string;
}

export interface ShowcaseConsentRow {
  huddle_id: string;
  founder_consent: boolean;
  explorer_consent: boolean;
  attribution: 'ANONYMOUS' | 'NAMED';
  pinned: boolean;
  content_check_passed: boolean;
  updated_at?: string;
}

export interface HuddleCompletionStoreAdapter {
  hasCompletionEffectsDone(huddleId: string): Promise<boolean>;
  markCompletionEffectsDone(huddleId: string): Promise<void>;
  hasEarlierCountedHuddleWithPair(params: {
    huddleId: string;
    founderId: string;
    explorerId: string;
  }): Promise<boolean>;
  getFounderAccountAgeAndSparkCount(
    founderId: string,
    now: Date
  ): Promise<{ accountCreatedAt: string | null; sparkCount: number }>;
  countFreeCountedHuddlesInRange(params: {
    explorerId: string;
    startIso: string;
    endIso: string;
  }): Promise<number>;
  markHuddleCountedAndIncrementExplorer(huddleId: string, explorerId: string): Promise<void>;
  getExplorerCompletionProfile(explorerId: string): Promise<ExplorerCompletionProfile | null>;
  savePaidCompletionBreakdown(params: {
    huddleId: string;
    explorerId: string;
    commissionPaise: bigint;
    tdsPaise: bigint;
    tcsPaise: bigint;
    grossPaise: bigint;
  }): Promise<void>;
  hasLedgerKey?(key: string): Promise<boolean>;
  hasCountingApplied?(huddleId: string): Promise<boolean>;
  markCountingApplied?(huddleId: string): Promise<void>;
  markPayoutFailed?(huddleId: string, errorMessage: string): Promise<void>;
  recordLedgerEntry(input: CreateLedgerEntryInput): Promise<void>;
  createInitialConsentRow(huddleId: string): Promise<ShowcaseConsentRow>;
  getConsentRow(huddleId: string): Promise<ShowcaseConsentRow | null>;
  upsertConsentRow(row: ShowcaseConsentRow): Promise<ShowcaseConsentRow>;
  countPinnedConsentedNotes(explorerId: string, excludeHuddleId?: string): Promise<number>;
  saveReview(params: {
    huddleId: string;
    explorerId?: string;
    founderId?: string;
    rating: number;
    reason?: string | null;
    text: string | null;
  }): Promise<HuddleRow>;
}

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

export function getIstMonthUtcBounds(now: Date): { startIso: string; endIso: string } {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const istMonthStartUtcMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const istNextMonthStartUtcMs = Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  return {
    startIso: new Date(istMonthStartUtcMs).toISOString(),
    endIso: new Date(istNextMonthStartUtcMs).toISOString(),
  };
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i;
const PHONE_REGEX = /(?:\+?\d[\d\s\-().]{7,}\d)/;
const HANDLE_REGEX = /(^|[\s(,;:])@[a-zA-Z0-9_]{2,}/;
const URL_REGEX = /(?:https?:\/\/|www\.)[^\s]+|\b[a-zA-Z0-9-]+\.(?:com|in|io|ai|org|net|co|dev|app|me)\b(?:\/[^\s]*)?/i;

/**
 * PRD FR-7.6 + T10: Detects emails, phone numbers, @handles, and URLs.
 * Note fields (`found`, `nextSteps`) cannot contain any URLs; `resource` allows a single URL
 * but blocks emails, phone numbers, and @handles.
 */
export function containsContactDetails(
  text: string | null | undefined,
  options?: { allowSingleUrl?: boolean }
): boolean {
  const value = (text || '').trim();
  if (!value) return false;

  if (EMAIL_REGEX.test(value)) return true;
  if (HANDLE_REGEX.test(value)) return true;

  const digitsOnlyMatch = value.match(PHONE_REGEX);
  if (digitsOnlyMatch) {
    const digitCount = digitsOnlyMatch[0].replace(/\D/g, '').length;
    if (digitCount >= 8 && digitCount <= 15) return true;
  }

  if (options?.allowSingleUrl) {
    const stripped = value.replace(/^https?:\/\/\S+$/i, '').trim();
    if (stripped.length > 0 && URL_REGEX.test(stripped)) {
      return true;
    }
  } else if (URL_REGEX.test(value)) {
    return true;
  }

  return false;
}

const defaultSupabaseStore: HuddleCompletionStoreAdapter = {
  async hasCompletionEffectsDone(huddleId) {
    const { data, error } = await supabase
      .from('huddle_events')
      .select('id')
      .eq('huddle_id', huddleId)
      .contains('meta', { eventType: 'COMPLETION_EFFECTS_DONE' })
      .limit(1)
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return Boolean(data);
  },

  async markCompletionEffectsDone(huddleId) {
    await supabase.from('huddle_events').insert({
      huddle_id: huddleId,
      from_state: 'COMPLETED',
      to_state: 'COMPLETED',
      actor: 'SYSTEM',
      meta: { eventType: 'COMPLETION_EFFECTS_DONE' },
    });
  },

  async hasEarlierCountedHuddleWithPair({ huddleId, founderId, explorerId }) {
    const { count, error } = await supabase
      .from('direct_requests')
      .select('*', { count: 'exact', head: true })
      .eq('kind', 'HUDDLE')
      .eq('founder_id', founderId)
      .eq('explorer_id', explorerId)
      .eq('state', 'COMPLETED')
      .eq('counts_toward_record', true)
      .neq('id', huddleId);
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return (count || 0) > 0;
  },

  async getFounderAccountAgeAndSparkCount(founderId) {
    let accountCreatedAt: string | null = null;
    try {
      const { data: userRes } = await supabase.auth.admin.getUserById(founderId);
      accountCreatedAt = userRes?.user?.created_at || null;
    } catch {
      accountCreatedAt = null;
    }

    const { count } = await supabase
      .from('sparks')
      .select('*', { count: 'exact', head: true })
      .eq('founder_id', founderId);

    return {
      accountCreatedAt,
      sparkCount: count || 0,
    };
  },

  async countFreeCountedHuddlesInRange({ explorerId, startIso, endIso }) {
    const { count, error } = await supabase
      .from('direct_requests')
      .select('*', { count: 'exact', head: true })
      .eq('kind', 'HUDDLE')
      .eq('explorer_id', explorerId)
      .eq('state', 'COMPLETED')
      .eq('counts_toward_record', true)
      .eq('is_free', true)
      .gte('completed_at', startIso)
      .lt('completed_at', endIso);
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return count || 0;
  },

  async markHuddleCountedAndIncrementExplorer(huddleId, explorerId) {
    await supabase
      .from('direct_requests')
      .update({ counts_toward_record: true })
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE');

    const { data: exp } = await supabase
      .from('explorer_profiles')
      .select('huddles_count')
      .eq('id', explorerId)
      .maybeSingle();

    await supabase
      .from('explorer_profiles')
      .update({ huddles_count: Number(exp?.huddles_count || 0) + 1 })
      .eq('id', explorerId);
  },

  async getExplorerCompletionProfile(explorerId) {
    const { data, error } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, huddles_count')
      .eq('id', explorerId)
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    if (!data) return null;

    const { data: priv, error: privErr } = await supabase
      .from('explorer_private')
      .select('pan_last4, pan_verified, gst_registered, fy_gross_paise')
      .eq('explorer_id', explorerId)
      .maybeSingle();
    if (privErr) throw new HuddleError(500, 'DB_ERROR', privErr.message);

    return {
      id: data.id,
      user_id: data.user_id,
      huddles_count: Number(data.huddles_count || 0),
      pan_last4: priv?.pan_last4 ?? null,
      pan_verified: Boolean(priv?.pan_verified),
      gst_registered: Boolean(priv?.gst_registered),
      fy_gross_paise: priv?.fy_gross_paise ?? 0,
    };
  },

  async hasLedgerKey(key: string) {
    const { data } = await supabase
      .from('ledger_entries')
      .select('id')
      .eq('idempotency_key', key)
      .maybeSingle();
    return Boolean(data);
  },

  async hasCountingApplied(huddleId: string) {
    const { data } = await supabase
      .from('huddle_events')
      .select('id')
      .eq('huddle_id', huddleId)
      .contains('meta', { eventType: 'COUNTING_APPLIED' })
      .limit(1)
      .maybeSingle();
    return Boolean(data);
  },

  async markCountingApplied(huddleId: string) {
    await supabase.from('huddle_events').insert({
      huddle_id: huddleId,
      from_state: 'COMPLETED',
      to_state: 'COMPLETED',
      actor: 'SYSTEM',
      meta: { eventType: 'COUNTING_APPLIED' },
    });
  },

  async markPayoutFailed(huddleId: string, errorMessage: string) {
    await supabase
      .from('direct_requests')
      .update({ split_status: 'PAYOUT_FAILED' })
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE');

    await supabase.from('security_audit_log').insert({
      event_type: 'huddle_payout_failed',
      reason: errorMessage.slice(0, 500),
      metadata: { huddle_id: huddleId },
    });
  },

  async savePaidCompletionBreakdown({
    huddleId,
    explorerId,
    commissionPaise,
    tdsPaise,
    tcsPaise,
    grossPaise,
  }) {
    await supabase
      .from('direct_requests')
      .update({
        explorer_commission_paise: Number(commissionPaise),
        tds_paise: Number(tdsPaise),
        tcs_paise: Number(tcsPaise),
        split_status: 'RELEASED',
      })
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE');

    const { data: priv } = await supabase
      .from('explorer_private')
      .select('fy_gross_paise')
      .eq('explorer_id', explorerId)
      .maybeSingle();

    const prevFy = BigInt(priv?.fy_gross_paise || 0);
    await supabase
      .from('explorer_private')
      .upsert(
        {
          explorer_id: explorerId,
          fy_gross_paise: (prevFy + grossPaise).toString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'explorer_id' }
      );
  },

  async recordLedgerEntry(input) {
    await LedgerService.createEntry(input);
  },

  async createInitialConsentRow(huddleId) {
    const row: ShowcaseConsentRow = {
      huddle_id: huddleId,
      founder_consent: false,
      explorer_consent: false,
      attribution: 'ANONYMOUS',
      pinned: false,
      content_check_passed: false,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('huddle_showcase_consents')
      .upsert(row, { onConflict: 'huddle_id', ignoreDuplicates: true })
      .select('*')
      .single();
    if (error && !data) {
      const { data: existing } = await supabase
        .from('huddle_showcase_consents')
        .select('*')
        .eq('huddle_id', huddleId)
        .single();
      return existing as ShowcaseConsentRow;
    }
    return data as ShowcaseConsentRow;
  },

  async getConsentRow(huddleId) {
    const { data, error } = await supabase
      .from('huddle_showcase_consents')
      .select('*')
      .eq('huddle_id', huddleId)
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return (data as ShowcaseConsentRow | null) || null;
  },

  async upsertConsentRow(row) {
    const { data, error } = await supabase
      .from('huddle_showcase_consents')
      .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'huddle_id' })
      .select('*')
      .single();
    if (error || !data) throw new HuddleError(500, 'DB_ERROR', error?.message || 'Consent update failed');
    return data as ShowcaseConsentRow;
  },

  async countPinnedConsentedNotes(explorerId, excludeHuddleId) {
    const { data, error } = await supabase
      .from('huddle_showcase_consents')
      .select('huddle_id, direct_requests!inner(explorer_id)')
      .eq('pinned', true)
      .eq('direct_requests.explorer_id', explorerId);
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return (data || []).filter((r: any) => r.huddle_id !== excludeHuddleId).length;
  },

  async saveReview({ huddleId, explorerId, founderId, rating, reason, text }) {
    const { data, error } = await supabase
      .from('direct_requests')
      .update({
        review_rating: rating,
        review_text: text,
      })
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE')
      .select('*')
      .single();
    if (error || !data) throw new HuddleError(500, 'DB_ERROR', error?.message || 'Review update failed');

    await supabase.from('huddle_ratings').upsert(
      {
        huddle_id: huddleId,
        explorer_id: explorerId || data.explorer_id,
        founder_id: founderId || data.founder_id,
        rating,
        rating_reason: reason || null,
        review_text: text || null,
      },
      { onConflict: 'huddle_id' }
    );
    return data as HuddleRow;
  },
};

export class HuddleCompletionService {
  private static store: HuddleCompletionStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: HuddleCompletionStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  /**
   * Registers the canonical transition hook so ANY COMPLETED transition triggers onHuddleCompleted once.
   */
  public static registerCompletionTransitionHook(): () => void {
    return HuddleService.registerTransitionHook(async ({ huddle, toState }) => {
      if (toState === 'COMPLETED') {
        await this.onHuddleCompleted(huddle);
      }
    });
  }

  /**
   * Runs one-time completion side-effects for a COMPLETED Huddle (Issue 8):
   * Each sub-step is individually idempotent, and COMPLETION_EFFECTS_DONE is recorded
   * ONLY AFTER every step (counting, split release, ledger, consent) succeeds.
   */
  public static async onHuddleCompleted(
    huddle: HuddleRow,
    now: Date = new Date()
  ): Promise<{ alreadyRan: boolean; counted: boolean }> {
    if (huddle.state !== 'COMPLETED') {
      throw new HuddleError(409, 'INVALID_STATE', 'onHuddleCompleted requires state COMPLETED');
    }

    if (await this.store.hasCompletionEffectsDone(huddle.id)) {
      return { alreadyRan: true, counted: Boolean(huddle.counts_toward_record) };
    }

    // 1. Counting rules (PRD FR-2.4 & FR-2.5) — individually idempotent
    let eligibleToCount = Boolean(huddle.counts_toward_record);
    const alreadyAppliedCounting = this.store.hasCountingApplied
      ? await this.store.hasCountingApplied(huddle.id)
      : Boolean(huddle.counts_toward_record);

    if (!alreadyAppliedCounting) {
      eligibleToCount = true;
      const earlierPair = await this.store.hasEarlierCountedHuddleWithPair({
        huddleId: huddle.id,
        founderId: huddle.founder_id,
        explorerId: huddle.explorer_id,
      });
      if (earlierPair) {
        eligibleToCount = false;
      }

      if (eligibleToCount) {
        const founderMeta = await this.store.getFounderAccountAgeAndSparkCount(huddle.founder_id, now);
        const minAgeMs = FOUNDER_MIN_ACCOUNT_AGE_DAYS * 24 * 60 * 60 * 1000;
        const createdMs = founderMeta.accountCreatedAt ? new Date(founderMeta.accountCreatedAt).getTime() : NaN;
        const ageOk = !Number.isNaN(createdMs) && now.getTime() - createdMs >= minAgeMs;
        if (!ageOk || founderMeta.sparkCount < 1) {
          eligibleToCount = false;
        }
      }

      if (eligibleToCount && huddle.is_free) {
        const { startIso, endIso } = getIstMonthUtcBounds(now);
        const freeCountThisMonth = await this.store.countFreeCountedHuddlesInRange({
          explorerId: huddle.explorer_id,
          startIso,
          endIso,
        });
        if (freeCountThisMonth >= FREE_HUDDLES_COUNTED_PER_MONTH) {
          eligibleToCount = false;
        }
      }

      if (eligibleToCount) {
        await this.store.markHuddleCountedAndIncrementExplorer(huddle.id, huddle.explorer_id);
      }
      if (this.store.markCountingApplied) {
        await this.store.markCountingApplied(huddle.id);
      }
    }

    const { founderEmail, explorerEmail } = await HuddleService.resolveParticipantEmails(huddle);

    // 2. Paid money payout & ledger entries
    const explorerProfile = await this.store.getExplorerCompletionProfile(huddle.explorer_id);
    if (!huddle.is_free && explorerProfile) {
      const pricePaise = BigInt(huddle.agreed_price_paise || 0);
      const commissionPaise = explorerCommission(pricePaise);
      const grossPaise = explorerGross(pricePaise);
      const fyGrossBeforePaise = BigInt(explorerProfile.fy_gross_paise || 0);
      const panOrAadhaar = Boolean(explorerProfile.pan_verified && explorerProfile.pan_last4);

      const tdsPaise = tds194O({
        grossPaise,
        fyGrossBeforePaise,
        panOrAadhaar,
        residentIndividual: true,
      });
      const tcsPaise = tcs({
        gstRegistered: Boolean(explorerProfile.gst_registered),
        grossPaise,
      });
      const netPayoutPaise = grossPaise - tdsPaise - tcsPaise;
      const safeNetPayout = netPayoutPaise > 0n ? netPayoutPaise : 0n;

      try {
        await HuddlePaymentService.releaseSplitSafely(huddle.id, safeNetPayout);

        const payoutKey = `HUDDLE_PAYOUT_RELEASE:${huddle.id}`;
        const payoutAlreadyInLedger = this.store.hasLedgerKey
          ? await this.store.hasLedgerKey(payoutKey)
          : false;

        if (!payoutAlreadyInLedger) {
          await this.store.savePaidCompletionBreakdown({
            huddleId: huddle.id,
            explorerId: explorerProfile.id,
            commissionPaise,
            tdsPaise,
            tcsPaise,
            grossPaise,
          });
        }

        await this.store.recordLedgerEntry({
          entryType: 'HUDDLE_EXPLORER_COMMISSION',
          direction: 'CREDIT',
          amountPaise: commissionPaise,
          userId: PLATFORM_SYSTEM_ID,
          referenceType: 'HUDDLE',
          referenceId: huddle.id,
          idempotencyKey: `HUDDLE_EXPLORER_COMMISSION:${huddle.id}`,
          status: 'COMPLETED',
          metadata: { explorer_id: explorerProfile.id },
        });

        if (tdsPaise > 0n) {
          await this.store.recordLedgerEntry({
            entryType: 'HUDDLE_TDS_194O',
            direction: 'CREDIT',
            amountPaise: tdsPaise,
            userId: PLATFORM_SYSTEM_ID,
            referenceType: 'HUDDLE',
            referenceId: huddle.id,
            idempotencyKey: `HUDDLE_TDS_194O:${huddle.id}`,
            status: 'COMPLETED',
            metadata: { explorer_id: explorerProfile.id },
          });
        }

        if (tcsPaise > 0n) {
          await this.store.recordLedgerEntry({
            entryType: 'HUDDLE_TCS_GST',
            direction: 'CREDIT',
            amountPaise: tcsPaise,
            userId: PLATFORM_SYSTEM_ID,
            referenceType: 'HUDDLE',
            referenceId: huddle.id,
            idempotencyKey: `HUDDLE_TCS_GST:${huddle.id}`,
            status: 'COMPLETED',
            metadata: { explorer_id: explorerProfile.id },
          });
        }

        if (safeNetPayout > 0n) {
          await this.store.recordLedgerEntry({
            entryType: 'HUDDLE_PAYOUT_RELEASE',
            direction: 'CREDIT',
            amountPaise: safeNetPayout,
            userId: explorerProfile.user_id,
            referenceType: 'HUDDLE',
            referenceId: huddle.id,
            idempotencyKey: payoutKey,
            status: 'COMPLETED',
            metadata: {
              explorer_id: explorerProfile.id,
              gross_paise: grossPaise.toString(),
              tds_paise: tdsPaise.toString(),
              tcs_paise: tcsPaise.toString(),
            },
          });

          if (explorerEmail) {
            NotificationService.send({
              type: 'HUDDLE_PAID_OUT',
              recipientEmail: explorerEmail,
              data: { huddleId: huddle.id, netPayoutPaise: safeNetPayout.toString() },
            }).catch(() => {});
          }
        }
      } catch (err: any) {
        if (this.store.markPayoutFailed) {
          await this.store.markPayoutFailed(huddle.id, err?.message || 'Payout failed').catch(() => {});
        }
        throw err;
      }
    }

    // 3. Create initial double-opt-in showcase consent row & dispatch notifications
    await this.store.createInitialConsentRow(huddle.id);
    ExplorerCardCache.invalidate(huddle.explorer_id);

    // 4. Write COMPLETION_EFFECTS_DONE ONLY after every prior step has succeeded
    await this.store.markCompletionEffectsDone(huddle.id);

    if (founderEmail) {
      NotificationService.send({
        type: 'SHOWCASE_CONSENT_REQUEST',
        recipientEmail: founderEmail,
        data: { huddleId: huddle.id, recipientRole: 'FOUNDER', requestReview: true },
      }).catch(() => {});
    }
    if (explorerEmail) {
      NotificationService.send({
        type: 'SHOWCASE_CONSENT_REQUEST',
        recipientEmail: explorerEmail,
        data: { huddleId: huddle.id, recipientRole: 'EXPLORER' },
      }).catch(() => {});
    }

    return { alreadyRan: false, counted: eligibleToCount };
  }

  /**
   * POST /api/huddles/:id/review (FOUNDER, once)
   */
  public static async submitReview(
    huddleId: string,
    callerUserId: string,
    input: { rating?: number; text?: string; reason?: string }
  ): Promise<HuddleRow> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (role !== 'FOUNDER') {
      throw new HuddleError(403, 'ONLY_FOUNDER_CAN_REVIEW', 'Only the founder can leave a review');
    }
    if (huddle.state !== 'COMPLETED') {
      throw new HuddleError(409, 'INVALID_STATE', 'Reviews can only be left after Huddle completes');
    }
    if (huddle.review_rating !== null && huddle.review_rating !== undefined) {
      throw new HuddleError(409, 'REVIEW_ALREADY_SUBMITTED', 'Review has already been submitted');
    }

    const rating = Number(input?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new HuddleError(400, 'INVALID_RATING', 'rating must be an integer between 1 and 5');
    }

    const text = input?.text !== undefined && input?.text !== null ? String(input.text).trim() : null;
    if (text && text.length > 140) {
      throw new HuddleError(400, 'INVALID_REVIEW_TEXT', 'review text must be <= 140 characters');
    }

    const cleanReason =
      typeof input?.reason === 'string' && input.reason.trim()
        ? input.reason.trim()
        : text || '';
    if (rating <= 2 && cleanReason.length < 10) {
      throw new HuddleError(
        400,
        'REASON_REQUIRED',
        'A reason of at least 10 characters is required for 1 or 2 star ratings'
      );
    }

    const updated = await this.store.saveReview({
      huddleId,
      explorerId: huddle.explorer_id,
      founderId: huddle.founder_id,
      rating,
      reason: cleanReason || null,
      text: text || null,
    });
    ExplorerCardCache.invalidate(huddle.explorer_id);
    return updated;
  }

  /**
   * PUT /api/huddles/:id/showcase-consent (either party; attribution FOUNDER only)
   */
  public static async updateShowcaseConsent(
    huddleId: string,
    callerUserId: string,
    input: { consent?: boolean; attribution?: 'ANONYMOUS' | 'NAMED' }
  ): Promise<{ consentRow: ShowcaseConsentRow; contentCheckFailed: boolean; visibleInShowcase: boolean }> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (huddle.state !== 'COMPLETED') {
      throw new HuddleError(409, 'INVALID_STATE', 'Showcase consent is only available for completed Huddles');
    }
    if (huddle.ever_disputed) {
      throw new HuddleError(
        409,
        'DISPUTED_NOT_ELIGIBLE',
        'Notes from disputed Huddles cannot be displayed in the public showcase'
      );
    }

    if (typeof input?.consent !== 'boolean') {
      throw new HuddleError(400, 'INVALID_CONSENT', 'consent boolean is required');
    }

    if (input.attribution !== undefined) {
      if (role !== 'FOUNDER') {
        throw new HuddleError(
          403,
          'ATTRIBUTION_FOUNDER_ONLY',
          'Only the founder can choose showcase attribution'
        );
      }
      if (input.attribution !== 'ANONYMOUS' && input.attribution !== 'NAMED') {
        throw new HuddleError(400, 'INVALID_ATTRIBUTION', "attribution must be 'ANONYMOUS' or 'NAMED'");
      }
    }

    const existing =
      (await this.store.getConsentRow(huddleId)) ||
      (await this.store.createInitialConsentRow(huddleId));

    const hasContactDetails =
      containsContactDetails(huddle.note_found) ||
      containsContactDetails(huddle.note_next_steps) ||
      containsContactDetails(huddle.note_resource, { allowSingleUrl: true });

    const contentCheckPassed = !hasContactDetails;

    const nextRow: ShowcaseConsentRow = {
      huddle_id: huddleId,
      founder_consent: role === 'FOUNDER' ? input.consent : existing.founder_consent,
      explorer_consent: role === 'EXPLORER' ? input.consent : existing.explorer_consent,
      attribution:
        role === 'FOUNDER' && input.attribution !== undefined
          ? input.attribution
          : existing.attribution,
      pinned: input.consent ? existing.pinned : false,
      content_check_passed: contentCheckPassed,
    };

    const saved = await this.store.upsertConsentRow(nextRow);
    // Invalidate card cache immediately on any consent change / withdrawal
    ExplorerCardCache.invalidate(huddle.explorer_id);

    const visibleInShowcase =
      !huddle.ever_disputed &&
      saved.founder_consent &&
      saved.explorer_consent &&
      saved.content_check_passed;

    return {
      consentRow: saved,
      contentCheckFailed: !contentCheckPassed,
      visibleInShowcase,
    };
  }

  /**
   * PUT /api/explorer/showcase/:huddleId/pin (EXPLORER, max 3 pinned -> 409 above)
   */
  public static async setShowcasePin(
    huddleId: string,
    callerUserId: string,
    input: { pinned?: boolean }
  ): Promise<ShowcaseConsentRow> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    if (typeof input?.pinned !== 'boolean') {
      throw new HuddleError(400, 'INVALID_PIN', 'pinned boolean is required');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (role !== 'EXPLORER') {
      throw new HuddleError(403, 'ONLY_EXPLORER_CAN_PIN', 'Only the Explorer can pin showcase notes');
    }
    if (huddle.state !== 'COMPLETED' || huddle.ever_disputed) {
      throw new HuddleError(409, 'NOT_ELIGIBLE', 'Only non-disputed completed Huddles can be pinned');
    }

    const existing = await this.store.getConsentRow(huddleId);
    if (
      input.pinned &&
      (!existing || !existing.founder_consent || !existing.explorer_consent || !existing.content_check_passed)
    ) {
      throw new HuddleError(
        409,
        'SHOWCASE_NOT_CONSENTED',
        'Both consents and clean content check are required before pinning'
      );
    }

    if (input.pinned && !existing?.pinned) {
      const pinnedCount = await this.store.countPinnedConsentedNotes(huddle.explorer_id, huddleId);
      if (pinnedCount >= 3) {
        throw new HuddleError(
          409,
          'MAX_PINNED_SHOWCASE_NOTES',
          'At most 3 showcase notes can be pinned'
        );
      }
    }

    const saved = await this.store.upsertConsentRow({
      ...(existing as ShowcaseConsentRow),
      pinned: input.pinned,
    });

    ExplorerCardCache.invalidate(huddle.explorer_id);
    return saved;
  }
}
