import { supabase } from '../config/supabase';
import { isHuddlesEnabled } from '../config/featureFlags';
import { FOUNDER_MIN_ACCOUNT_AGE_DAYS } from '../constants/huddlePricing';
import { CashfreeService } from './CashfreeService';
import { ExplorerCardCache } from './ExplorerCardCache';
import { HuddleMessageRow } from './HuddleChatService';
import { HuddleCompletionService } from './HuddleCompletionService';
import { HuddlePaymentService } from './HuddlePaymentService';
import { HuddleError, HuddleRow, HuddleService } from './HuddleService';

export type DisputeOutcome = 'PAY' | 'REFUND' | 'COUNT' | 'NOT_COUNT';

export interface DisputedHuddleItem {
  huddle: HuddleRow;
  messages: HuddleMessageRow[];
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

export interface PendingRoleItem {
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

export interface FraudFlagsReport {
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

export interface HuddleAdminStoreAdapter {
  listDisputedHuddlesWithMessages(): Promise<
    Array<{ huddle: HuddleRow; messages: HuddleMessageRow[] }>
  >;
  getHuddleById(huddleId: string): Promise<HuddleRow | null>;
  updateDisputeResolution?(
    huddleId: string,
    patch: { resolution: string; resolved_by: string | null; resolved_at: string }
  ): Promise<void>;
  listPendingRoles(): Promise<PendingRoleItem[]>;
  updateExplorerRoleStatus(params: {
    explorerId: string;
    status: 'VERIFIED' | 'NONE';
    verifiedAt: string | null;
  }): Promise<boolean>;
  writeSecurityAudit(params: {
    eventType: string;
    reason: string;
    metadata: Record<string, any>;
  }): Promise<void>;
  collectFraudFlags(now: Date): Promise<FraudFlagsReport>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Computes full working days (Monday–Friday) between two timestamps.
 */
export function calculateWorkingDaysAge(
  sinceIso: string | null | undefined,
  now: Date = new Date()
): number {
  if (!sinceIso) return 0;
  const start = new Date(sinceIso);
  if (isNaN(start.getTime()) || start >= now) return 0;

  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const endDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let workingDays = 0;

  while (cursor.getTime() < endDay) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      workingDays++;
    }
  }
  return workingDays;
}

const defaultSupabaseStore: HuddleAdminStoreAdapter = {
  async listDisputedHuddlesWithMessages() {
    const { data: huddles, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'DISPUTED')
      .order('note_submitted_at', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true });

    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    const rows = (huddles || []) as HuddleRow[];
    if (rows.length === 0) return [];

    const results: Array<{ huddle: HuddleRow; messages: HuddleMessageRow[] }> = [];
    for (const h of rows) {
      const { data: msgs } = await supabase
        .from('huddle_messages')
        .select('id, huddle_id, sender_id, body, counted, created_at')
        .eq('huddle_id', h.id)
        .order('created_at', { ascending: true });
      results.push({ huddle: h, messages: (msgs || []) as HuddleMessageRow[] });
    }
    return results;
  },

  async getHuddleById(huddleId) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE')
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return (data as HuddleRow | null) || null;
  },

  async updateDisputeResolution(huddleId, patch) {
    const { error } = await supabase
      .from('direct_requests')
      .update(patch)
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE');
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
  },

  async listPendingRoles() {
    const { data, error } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, username, display_name, role_title, role_company, role_status, linkedin_profile_url, updated_at')
      .eq('role_status', 'SELF_REPORTED')
      .order('updated_at', { ascending: true });

    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return (data || []).map((r: any) => ({
      explorerId: r.id,
      userId: r.user_id,
      username: r.username,
      displayName: r.display_name,
      roleTitle: r.role_title || null,
      roleCompany: r.role_company || null,
      roleStatus: r.role_status,
      linkedinProfileUrl: r.linkedin_profile_url || null,
      updatedAt: r.updated_at || null,
    }));
  },

  async updateExplorerRoleStatus({ explorerId, status, verifiedAt }) {
    const { data, error } = await supabase
      .from('explorer_profiles')
      .update({
        role_status: status,
        role_verified_at: verifiedAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', explorerId)
      .select('id')
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return Boolean(data);
  },

  async writeSecurityAudit({ eventType, reason, metadata }) {
    await CashfreeService.logSecurityAudit({
      eventType,
      reason,
      metadata,
    });
  },

  async collectFraudFlags(now) {
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    // 1. Free Huddle bursts (> 3 free Huddles in 24h)
    const { data: recentFree } = await supabase
      .from('direct_requests')
      .select('explorer_id')
      .eq('kind', 'HUDDLE')
      .eq('is_free', true)
      .gte('created_at', twentyFourHoursAgo);

    const freeCountMap = new Map<string, number>();
    for (const row of recentFree || []) {
      freeCountMap.set(row.explorer_id, (freeCountMap.get(row.explorer_id) || 0) + 1);
    }
    const freeBurstExplorers = Array.from(freeCountMap.entries())
      .filter(([, count]) => count > 3)
      .map(([explorerId, freeHuddlesLast24h]) => ({ explorerId, freeHuddlesLast24h }));

    // 2. Completions with founder accounts < 14 days old + same IP/device check (if metadata exists)
    const { data: completedRows } = await supabase
      .from('direct_requests')
      .select('id, founder_id, explorer_id, completed_at, explorer_profiles(user_id)')
      .eq('kind', 'HUDDLE')
      .eq('state', 'COMPLETED')
      .order('completed_at', { ascending: false })
      .limit(200);

    const youngAccountCompletions: FraudFlagsReport['youngAccountCompletions'] = [];
    const sameIpOrDevicePairs: FraudFlagsReport['sameIpOrDevicePairs'] = [];
    const userCache = new Map<string, any>();

    const getUser = async (uid: string) => {
      if (userCache.has(uid)) return userCache.get(uid);
      try {
        const { data } = await supabase.auth.admin.getUserById(uid);
        userCache.set(uid, data?.user || null);
        return data?.user || null;
      } catch {
        userCache.set(uid, null);
        return null;
      }
    };

    for (const row of completedRows || []) {
      const founderUser = await getUser(row.founder_id);
      if (founderUser?.created_at && row.completed_at) {
        const ageDays =
          (new Date(row.completed_at).getTime() - new Date(founderUser.created_at).getTime()) /
          (24 * 60 * 60 * 1000);
        if (ageDays < FOUNDER_MIN_ACCOUNT_AGE_DAYS) {
          youngAccountCompletions.push({
            huddleId: row.id,
            founderId: row.founder_id,
            explorerId: row.explorer_id,
            founderAgeDays: Math.max(0, Math.floor(ageDays)),
            completedAt: row.completed_at,
          });
        }
      }

      const expUserId = (row.explorer_profiles as any)?.user_id;
      if (expUserId) {
        const expUser = await getUser(expUserId);
        const fMeta = founderUser?.user_metadata || {};
        const eMeta = expUser?.user_metadata || {};
        if (fMeta.signup_ip && eMeta.signup_ip && fMeta.signup_ip === eMeta.signup_ip) {
          sameIpOrDevicePairs.push({
            huddleId: row.id,
            founderId: row.founder_id,
            explorerId: row.explorer_id,
            matchedSignal: 'signup_ip',
          });
        } else if (fMeta.device_id && eMeta.device_id && fMeta.device_id === eMeta.device_id) {
          sameIpOrDevicePairs.push({
            huddleId: row.id,
            founderId: row.founder_id,
            explorerId: row.explorer_id,
            matchedSignal: 'device_id',
          });
        }
      }
    }

    return {
      sameIpOrDevicePairs,
      freeBurstExplorers,
      youngAccountCompletions,
    };
  },
};

export class HuddleAdminService {
  private static store: HuddleAdminStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: HuddleAdminStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  public static async listDisputes(now: Date = new Date()): Promise<DisputedHuddleItem[]> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const rows = await this.store.listDisputedHuddlesWithMessages();
    const mapped = rows.map(({ huddle, messages }) => ({
      huddle,
      messages,
      counters: {
        founderMsgCount: huddle.founder_msg_count,
        explorerMsgCount: huddle.explorer_msg_count,
      },
      note: {
        found: huddle.note_found || null,
        nextSteps: huddle.note_next_steps || null,
        resource: huddle.note_resource || null,
        submittedAt: huddle.note_submitted_at || null,
      },
      reason: huddle.reject_reason || null,
      ageWorkingDays: calculateWorkingDaysAge(huddle.note_submitted_at || huddle.created_at, now),
    }));

    // Oldest first
    mapped.sort((a, b) => {
      const aTime = new Date(a.huddle.note_submitted_at || a.huddle.created_at || 0).getTime();
      const bTime = new Date(b.huddle.note_submitted_at || b.huddle.created_at || 0).getTime();
      return aTime - bTime;
    });

    return mapped;
  }

  public static async resolveDispute(
    huddleId: string,
    adminUserId: string,
    input: { outcome?: DisputeOutcome; internalReason?: string },
    now: Date = new Date()
  ): Promise<HuddleRow> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const outcome = input?.outcome;
    const internalReason = (input?.internalReason || '').trim();
    if (!internalReason || internalReason.length < 3 || internalReason.length > 500) {
      throw new HuddleError(
        400,
        'INVALID_INTERNAL_REASON',
        'internalReason is required (3 to 500 characters)'
      );
    }

    const huddle = await this.store.getHuddleById(huddleId);
    if (!huddle) {
      throw new HuddleError(404, 'HUDDLE_NOT_FOUND', `Huddle not found: ${huddleId}`);
    }
    if (huddle.state !== 'DISPUTED') {
      throw new HuddleError(409, 'INVALID_STATE', `Huddle is in state '${huddle.state}', not DISPUTED`);
    }

    const resolvedByUuid = UUID_REGEX.test(adminUserId) ? adminUserId : null;
    const nowIso = now.toISOString();
    let updated: HuddleRow;

    if (!huddle.is_free) {
      if (outcome !== 'PAY' && outcome !== 'REFUND') {
        throw new HuddleError(400, 'INVALID_OUTCOME_FOR_PAID', "Paid dispute outcome must be 'PAY' or 'REFUND'");
      }
      if (outcome === 'PAY') {
        updated = await HuddleService.transition(
          huddleId,
          'COMPLETED',
          'ADMIN',
          {
            resolution: 'PAY',
            resolved_by: resolvedByUuid,
            resolved_at: nowIso,
            completed_at: nowIso,
          },
          { outcome, internalReason, resolvedBy: adminUserId }
        );
        // Ensure T10 side-effects execute even if hook wasn't registered in isolated test
        await HuddleCompletionService.onHuddleCompleted(updated, now);
      } else {
        await HuddlePaymentService.refundSafely(huddleId, 'ADMIN', internalReason);
        await this.store.updateDisputeResolution?.(huddleId, {
          resolution: 'REFUND',
          resolved_by: resolvedByUuid,
          resolved_at: nowIso,
        });
        const refetched = await this.store.getHuddleById(huddleId);
        updated = refetched || { ...huddle, state: 'REFUNDED' };
        updated = {
          ...updated,
          resolution: 'REFUND',
          resolved_by: resolvedByUuid,
          resolved_at: nowIso,
        };
      }
    } else {
      if (outcome !== 'COUNT' && outcome !== 'NOT_COUNT') {
        throw new HuddleError(400, 'INVALID_OUTCOME_FOR_FREE', "Free dispute outcome must be 'COUNT' or 'NOT_COUNT'");
      }
      if (outcome === 'COUNT') {
        updated = await HuddleService.transition(
          huddleId,
          'COMPLETED',
          'ADMIN',
          {
            resolution: 'COUNT',
            resolved_by: resolvedByUuid,
            resolved_at: nowIso,
            completed_at: nowIso,
          },
          { outcome, internalReason, resolvedBy: adminUserId }
        );
        await HuddleCompletionService.onHuddleCompleted(updated, now);
      } else {
        updated = await HuddleService.transition(
          huddleId,
          'NOT_COMPLETED',
          'ADMIN',
          {
            resolution: 'NOT_COUNT',
            resolved_by: resolvedByUuid,
            resolved_at: nowIso,
          },
          { outcome, internalReason, resolvedBy: adminUserId }
        );
      }
    }

    await this.store.writeSecurityAudit({
      eventType: 'huddle_dispute_resolved',
      reason: internalReason,
      metadata: {
        huddle_id: huddleId,
        outcome,
        resolved_by: adminUserId,
        resolved_at: nowIso,
        new_state: updated.state,
      },
    });

    return updated;
  }

  public static async listPendingRoles(): Promise<PendingRoleItem[]> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }
    return this.store.listPendingRoles();
  }

  public static async decideRoleVerification(
    explorerId: string,
    adminUserId: string,
    input: { approve?: boolean; reason?: string },
    now: Date = new Date()
  ): Promise<{ explorerId: string; roleStatus: 'VERIFIED' | 'NONE'; verifiedAt: string | null }> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }
    if (typeof input?.approve !== 'boolean') {
      throw new HuddleError(400, 'INVALID_INPUT', 'approve boolean is required');
    }

    const status: 'VERIFIED' | 'NONE' = input.approve ? 'VERIFIED' : 'NONE';
    const verifiedAt = input.approve ? now.toISOString() : null;

    const found = await this.store.updateExplorerRoleStatus({
      explorerId,
      status,
      verifiedAt,
    });
    if (!found) {
      throw new HuddleError(404, 'EXPLORER_NOT_FOUND', `Explorer not found: ${explorerId}`);
    }

    ExplorerCardCache.invalidate(explorerId);

    await this.store.writeSecurityAudit({
      eventType: input.approve ? 'role_verification_approved' : 'role_verification_rejected',
      reason: input.reason || (input.approve ? 'Approved by admin' : 'Rejected by admin'),
      metadata: {
        explorer_id: explorerId,
        role_status: status,
        resolved_by: adminUserId,
      },
    });

    return { explorerId, roleStatus: status, verifiedAt };
  }

  public static async getFraudFlags(now: Date = new Date()): Promise<FraudFlagsReport> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }
    return this.store.collectFraudFlags(now);
  }
}
