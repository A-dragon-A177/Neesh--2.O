import { supabase } from '../config/supabase';
import { GRADE_ANTI_CHEAT_RULES } from '../constants/gradeRules';
import { HuddleError } from './HuddleService';
import { IdentityHashService } from './IdentityHashService';
import { HuddlePaymentService } from './HuddlePaymentService';
import { NotificationService } from './NotificationService';

export type AbuseOffenceType =
  | 'FAKE_SIGNATURES'
  | 'BOUGHT_SIGNATURES'
  | 'PROVEN_THREAT'
  | 'PAYMENT_FRAUD'
  | 'SPAM'
  | 'OTHER';

function sanitizeObject(value: any): any {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeObject(item));
  if (typeof value !== 'object') return value;

  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (/reporter|rater|founder_id|founderId|submittedBy|submitted_by/i.test(k)) {
      continue;
    }
    out[k] = sanitizeObject(v);
  }
  return out;
}

export class AbuseCaseService {
  public static resolveStep(params: {
    offenceType: AbuseOffenceType | string;
    priorMaxStep: number;
  }): 1 | 2 | 3 {
    const prior = Math.max(0, Math.min(3, Math.trunc(params.priorMaxStep || 0)));
    if (params.offenceType === 'PAYMENT_FRAUD') {
      return 3;
    }
    if (params.offenceType === 'BOUGHT_SIGNATURES' || params.offenceType === 'PROVEN_THREAT') {
      return Math.min(3, Math.max(2, prior + 1)) as 1 | 2 | 3;
    }
    return Math.min(3, Math.max(1, prior + 1)) as 1 | 2 | 3;
  }

  public static sanitizeEvidenceForUser<T = Record<string, any>>(evidence: T): T {
    return sanitizeObject(evidence) as T;
  }

  public static async assertNotBanned(userId: string): Promise<void> {
    if (!userId) {
      throw new HuddleError(401, 'Unauthorized', 'Authentication required.');
    }

    const { data: ep, error: epErr } = await supabase
      .from('explorer_profiles')
      .select('id, is_banned, pioneer_grade')
      .eq('user_id', userId)
      .maybeSingle();

    if (epErr) {
      throw new HuddleError(500, 'DB_ERROR', 'Failed to verify account status.');
    }
    if (ep && (ep.is_banned === true || ep.pioneer_grade === 'SUSPENDED' || ep.pioneer_grade === 'DELETED')) {
      throw new HuddleError(403, 'USER_BANNED', 'This account is banned or suspended from platform actions. You can review your case or appeal at /cases.');
    }

    const { data: banCases, error: caseErr } = await supabase
      .from('abuse_cases')
      .select('id')
      .eq('user_id', userId)
      .eq('step', 3)
      .in('status', ['APPLIED', 'APPEALED', 'UPHELD'])
      .limit(1);

    if (caseErr) {
      throw new HuddleError(500, 'DB_ERROR', 'Failed to verify abuse status.');
    }
    if ((banCases || []).length > 0) {
      throw new HuddleError(403, 'USER_BANNED', 'This account is banned from platform actions. You can review your case or appeal at /cases.');
    }
  }

  private static async sendEmailToUser(
    userId: string,
    type: 'ABUSE_CASE_DECIDED' | 'APPEAL_DECIDED' | 'COMPLAINT_PAUSED' | 'IDENTITY_MATCH_REVIEW',
    data: Record<string, any>
  ): Promise<void> {
    let email: string | null = null;
    const { data: userRow } = await supabase
      .from('users')
      .select('email')
      .eq('id', userId)
      .maybeSingle();
    if (userRow?.email) {
      email = userRow.email;
    } else {
      const { data: authData } = await supabase.auth.admin.getUserById(userId).catch(() => ({ data: null as any }));
      email = authData?.user?.email || null;
    }

    if (!email) {
      console.error(`[AbuseCaseService] Missing email for user ${userId}; skipping ${type} email.`);
      return;
    }

    try {
      const { InAppNotificationService } = await import('./InAppNotificationService');
      await InAppNotificationService.notify({
        userId,
        kind: type,
        title: `Case update: ${type.replace(/_/g, ' ').toLowerCase()}`,
        body: String(data?.reason || data?.status || 'Account standing updated.').slice(0, 200),
        link: '/cases',
        dedupKey: data?.caseId ? `case_${type}_${data.caseId}_${data.status || ''}` : undefined,
      });
      await NotificationService.send({
        userId,
        type,
        recipientEmail: email,
        data,
      });
    } catch (err) {
      console.error(`[AbuseCaseService] Notification error (${type}):`, err);
    }
  }

  public static async collectBanHashPairs(
    userId: string
  ): Promise<Array<{ idType: 'PHONE' | 'LINKEDIN' | 'UPI' | 'VENDOR'; idHash: string }>> {
    const candidatePairs: Array<{ idType: 'PHONE' | 'LINKEDIN' | 'UPI' | 'VENDOR'; idHash: string }> = [];

    const { data: ep } = await supabase
      .from('explorer_profiles')
      .select('id, linkedin_profile_url')
      .eq('user_id', userId)
      .maybeSingle();

    if (ep?.linkedin_profile_url) {
      candidatePairs.push({
        idType: 'LINKEDIN',
        idHash: IdentityHashService.hashLinkedIn(ep.linkedin_profile_url),
      });
    }

    if (ep?.id) {
      const { data: priv, error: privErr } = await supabase
        .from('explorer_private')
        .select('phone, upi_id, cashfree_vendor_id')
        .eq('explorer_id', ep.id)
        .maybeSingle();

      if (privErr) {
        console.error('[AbuseCaseService] collectBanHashPairs explorer_private query error:', privErr);
      }
      if (priv?.phone) {
        candidatePairs.push({ idType: 'PHONE', idHash: IdentityHashService.hashPhone(String(priv.phone)) });
      }
      if (priv?.upi_id) {
        candidatePairs.push({ idType: 'UPI', idHash: IdentityHashService.hashPayer(String(priv.upi_id)) });
      }
      if (priv?.cashfree_vendor_id) {
        candidatePairs.push({ idType: 'VENDOR', idHash: IdentityHashService.hashPayer(`vendor:${priv.cashfree_vendor_id}`) });
      }
    }

    const { data: usr } = await supabase
      .from('users')
      .select('phone')
      .eq('id', userId)
      .maybeSingle();
    if (usr?.phone) {
      candidatePairs.push({ idType: 'PHONE', idHash: IdentityHashService.hashPhone(String(usr.phone)) });
    }

    const { data: ft } = await supabase
      .from('founder_trust')
      .select('verified_phone_hash, verified_linkedin_url')
      .eq('founder_id', userId)
      .maybeSingle();
    if (ft?.verified_phone_hash && String(ft.verified_phone_hash).length === 64) {
      candidatePairs.push({ idType: 'PHONE', idHash: String(ft.verified_phone_hash) });
    }
    if (ft?.verified_linkedin_url) {
      candidatePairs.push({
        idType: 'LINKEDIN',
        idHash: IdentityHashService.hashLinkedIn(String(ft.verified_linkedin_url)),
      });
    }

    const seen = new Set<string>();
    return candidatePairs.filter((p) => {
      const key = `${p.idType}:${p.idHash}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  public static async recordBanIdentifierHashes(userId: string, caseId: string): Promise<void> {
    const pairs = await AbuseCaseService.collectBanHashPairs(userId);
    const rows = pairs.map((p) => ({
      source_user_id: userId,
      abuse_case_id: caseId,
      id_type: p.idType,
      id_hash: p.idHash,
    }));

    if (rows.length > 0) {
      const { error } = await supabase
        .from('banned_identifier_hashes')
        .upsert(rows, { onConflict: 'id_type,id_hash,source_user_id', ignoreDuplicates: true });
      if (error) {
        throw new HuddleError(500, 'DB_ERROR', `Failed to store banned identifier hashes: ${error.message}`);
      }
    }
  }

  public static async flagIdentityMatchesForCandidate(params: {
    userId: string;
    phone?: string | null;
    linkedinUrl?: string | null;
    upiId?: string | null;
    vendorId?: string | null;
  }): Promise<number> {
    const checks: Array<{ idType: 'PHONE' | 'LINKEDIN' | 'UPI' | 'VENDOR'; idHash: string }> = [];

    try {
      if (params.phone && params.phone.trim()) {
        checks.push({ idType: 'PHONE', idHash: IdentityHashService.hashPhone(params.phone) });
      }
      if (params.linkedinUrl && params.linkedinUrl.trim()) {
        checks.push({ idType: 'LINKEDIN', idHash: IdentityHashService.hashLinkedIn(params.linkedinUrl) });
      }
      if (params.upiId && params.upiId.trim()) {
        checks.push({ idType: 'UPI', idHash: IdentityHashService.hashPayer(params.upiId) });
      }
      if (params.vendorId && params.vendorId.trim()) {
        checks.push({ idType: 'VENDOR', idHash: IdentityHashService.hashPayer(`vendor:${params.vendorId}`) });
      }
    } catch (err) {
      console.error('[AbuseCaseService] Unable to hash candidate identifier:', err);
      return 0;
    }

    let flaggedCount = 0;
    for (const c of checks) {
      const { data: matches } = await supabase
        .from('banned_identifier_hashes')
        .select('id, source_user_id')
        .eq('id_type', c.idType)
        .eq('id_hash', c.idHash)
        .neq('source_user_id', params.userId)
        .limit(1);

      if (matches && matches.length > 0) {
        const { error: insErr } = await supabase.from('identity_match_reviews').insert({
          candidate_user_id: params.userId,
          matched_ban_hash_id: matches[0].id,
          id_type: c.idType,
          status: 'PENDING',
        });
        if (!insErr) flaggedCount += 1;
      }
    }
    return flaggedCount;
  }

  public static async openAndApply(params: {
    userId: string;
    subjectRole?: 'EXPLORER' | 'FOUNDER';
    type: AbuseOffenceType;
    evidence?: Record<string, any>;
    removedTapIds?: string[];
    removedHuddleIds?: string[];
    removedInteractionIds?: string[];
    applyNow?: boolean;
    adminId: string;
    note?: string;
  }) {
    if (!params.userId) {
      throw new HuddleError(400, 'BAD_REQUEST', 'userId is required');
    }

    const { data: ep } = await supabase
      .from('explorer_profiles')
      .select('id')
      .eq('user_id', params.userId)
      .maybeSingle();

    let priorMaxStep = 0;
    const { data: prevCases } = await supabase
      .from('abuse_cases')
      .select('step')
      .eq('user_id', params.userId)
      .in('status', ['APPLIED', 'APPEALED', 'UPHELD']);
    for (const c of prevCases || []) {
      priorMaxStep = Math.max(priorMaxStep, Number(c.step || 0));
    }

    const step = AbuseCaseService.resolveStep({
      offenceType: params.type,
      priorMaxStep,
    });

    const { data: created, error } = await supabase
      .from('abuse_cases')
      .insert({
        user_id: params.userId,
        explorer_id: ep?.id || null,
        subject_role: params.subjectRole || 'EXPLORER',
        type: params.type,
        evidence: params.evidence || {},
        removed_tap_ids: params.removedTapIds || [],
        removed_huddle_ids: params.removedHuddleIds || [],
        removed_interaction_ids: params.removedInteractionIds || [],
        step,
        status: 'OPEN',
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new HuddleError(500, 'DB_ERROR', `Failed to open abuse case: ${error?.message}`);
    }

    if (params.applyNow) {
      const applied = await AbuseCaseService.decideCase(created.id, params.adminId, params.note);
      const { data: refreshed } = await supabase.from('abuse_cases').select('*').eq('id', created.id).single();
      return { caseRow: refreshed || created, applied };
    }

    return { caseRow: created, applied: null };
  }

  public static async decideCase(caseId: string, adminId: string, note?: string) {
    const nowIso = new Date().toISOString();
    const { data: preCase } = await supabase
      .from('abuse_cases')
      .select('user_id, step')
      .eq('id', caseId)
      .maybeSingle();

    const banHashes =
      preCase?.user_id && Number(preCase.step) === 3
        ? await AbuseCaseService.collectBanHashPairs(preCase.user_id)
        : [];

    const { data, error } = await supabase.rpc('apply_abuse_case_tx', {
      p_case_id: caseId,
      p_admin_id: adminId || 'admin',
      p_note: note || null,
      p_now: nowIso,
      p_ban_hashes: banHashes,
    });

    if (error) {
      const msg = String(error.message || '');
      if (msg.includes('ABUSE_CASE_NOT_FOUND')) {
        throw new HuddleError(404, 'ABUSE_CASE_NOT_FOUND', 'Abuse case not found.');
      }
      if (msg.includes('ALREADY_DECIDED')) {
        throw new HuddleError(409, 'ALREADY_DECIDED', msg);
      }
      throw new HuddleError(500, 'DB_ERROR', msg);
    }

    const { data: caseRow } = await supabase.from('abuse_cases').select('*').eq('id', caseId).single();
    const step = Number((data as any)?.step || caseRow?.step || 1);

    if (caseRow?.user_id && step === 3) {
      const refundIds: string[] = Array.isArray((data as any)?.refundableHuddleIds)
        ? (data as any).refundableHuddleIds
        : [];
      for (const hid of refundIds) {
        try {
          await HuddlePaymentService.refundSafely(hid, 'SYSTEM', 'USER_BANNED_REFUND');
        } catch (err) {
          // Recorded in pending_refunds by HuddlePaymentService.refundSafely for retry job & admin alert
          console.error(`[AbuseCaseService] Deferred retry queued for banned user Huddle ${hid}:`, err);
        }
      }

      const closedAgreed: Array<{ huddleId: string; otherUserId?: string }> = Array.isArray(
        (data as any)?.closedAgreedHuddles
      )
        ? (data as any).closedAgreedHuddles
        : [];
      for (const item of closedAgreed) {
        if (!item?.otherUserId) continue;
        let recipientEmail: string | null = null;
        const { data: uRow } = await supabase
          .from('users')
          .select('email')
          .eq('id', item.otherUserId)
          .maybeSingle();
        if (uRow?.email) {
          recipientEmail = uRow.email;
        } else {
          const { data: aData } = await supabase.auth.admin
            .getUserById(item.otherUserId)
            .catch(() => ({ data: null as any }));
          recipientEmail = aData?.user?.email || null;
        }
        if (recipientEmail) {
          NotificationService.send({
            type: 'HUDDLE_CANCELLED',
            recipientEmail,
            data: { huddleId: item.huddleId, reason: 'Other participant account was banned' },
          }).catch(() => {});
        }
      }
    }

    if (caseRow?.user_id) {
      await AbuseCaseService.sendEmailToUser(caseRow.user_id, 'ABUSE_CASE_DECIDED', {
        status: caseRow.outcome || `STEP_${step}`,
        reason: note || caseRow.type,
        grade: step === 2 ? 'NEW' : step === 3 ? 'SUSPENDED' : caseRow.prior_grade,
        pausedUntil: step === 2 ? '90 days' : undefined,
      });
    }

    return data;
  }

  public static async listUserCases(userId: string) {
    const { data, error } = await supabase
      .from('abuse_cases')
      .select('id, user_id, subject_role, type, evidence, step, status, outcome, decision_note, decided_at, appeal_text, appealed_at, appeal_deadline, appeal_decision_note, appeal_decided_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return (data || []).map((c: any) => ({
      ...c,
      evidence: AbuseCaseService.sanitizeEvidenceForUser(c.evidence || {}),
    }));
  }

  public static async getUserCaseById(caseId: string, requesterUserId: string) {
    const { data, error } = await supabase
      .from('abuse_cases')
      .select('id, user_id, subject_role, type, evidence, step, status, outcome, decision_note, decided_at, appeal_text, appealed_at, appeal_deadline, appeal_decision_note, appeal_decided_at, created_at')
      .eq('id', caseId)
      .maybeSingle();

    if (error) {
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    if (!data) {
      throw new HuddleError(404, 'ABUSE_CASE_NOT_FOUND', 'Case not found.');
    }
    if (data.user_id !== requesterUserId) {
      throw new HuddleError(403, 'FORBIDDEN', 'You cannot view another user’s case.');
    }
    return {
      ...data,
      evidence: AbuseCaseService.sanitizeEvidenceForUser(data.evidence || {}),
    };
  }

  public static async fileAppeal(caseId: string, requesterUserId: string, appealText: string) {
    const trimmed = String(appealText || '').trim();
    if (trimmed.length < 10) {
      throw new HuddleError(400, 'INVALID_APPEAL', 'Appeal explanation must be at least 10 characters.');
    }

    const { data: existing, error } = await supabase
      .from('abuse_cases')
      .select('*')
      .eq('id', caseId)
      .maybeSingle();

    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    if (!existing) throw new HuddleError(404, 'ABUSE_CASE_NOT_FOUND', 'Case not found.');
    if (existing.user_id !== requesterUserId) {
      throw new HuddleError(403, 'FORBIDDEN', 'You cannot appeal another user’s case.');
    }
    if (existing.appealed_at || existing.status !== 'APPLIED') {
      throw new HuddleError(409, 'APPEAL_NOT_ALLOWED', 'Only one appeal is permitted on an active applied decision.');
    }

    const deadlineMs = existing.appeal_deadline
      ? new Date(existing.appeal_deadline).getTime()
      : new Date(existing.decided_at || existing.created_at).getTime() + GRADE_ANTI_CHEAT_RULES.appealWindowDays * 86400000;

    if (Date.now() > deadlineMs) {
      throw new HuddleError(409, 'APPEAL_WINDOW_EXPIRED', 'The 14-day appeal window has closed.');
    }

    const { data: updated, error: updErr } = await supabase
      .from('abuse_cases')
      .update({
        status: 'APPEALED',
        appeal_text: trimmed,
        appealed_at: new Date().toISOString(),
      })
      .eq('id', caseId)
      .eq('status', 'APPLIED')
      .select('*')
      .single();

    if (updErr || !updated) {
      throw new HuddleError(409, 'APPEAL_CONFLICT', 'Appeal could not be recorded.');
    }

    return {
      ...updated,
      evidence: AbuseCaseService.sanitizeEvidenceForUser(updated.evidence || {}),
    };
  }

  public static async decideAppeal(
    caseId: string,
    adminId: string,
    params: { decision: 'REVERSE' | 'UPHOLD'; note?: string }
  ) {
    if (params.decision === 'REVERSE') {
      const { data, error } = await supabase.rpc('reverse_abuse_case_tx', {
        p_case_id: caseId,
        p_admin_id: adminId || 'admin',
        p_note: params.note || null,
        p_now: new Date().toISOString(),
      });
      if (error) {
        const msg = String(error.message || '');
        if (msg.includes('ABUSE_CASE_NOT_FOUND')) throw new HuddleError(404, 'ABUSE_CASE_NOT_FOUND', 'Case not found.');
        if (msg.includes('ALREADY_DECIDED')) throw new HuddleError(409, 'ALREADY_DECIDED', msg);
        throw new HuddleError(500, 'DB_ERROR', msg);
      }

      const { data: cRow } = await supabase.from('abuse_cases').select('user_id').eq('id', caseId).single();
      if (cRow?.user_id) {
        await AbuseCaseService.sendEmailToUser(cRow.user_id, 'APPEAL_DECIDED', {
          status: 'REVERSED',
          reason: params.note || 'Your appeal succeeded and your standing has been restored.',
          grade: (data as any)?.restoredGrade || undefined,
        });
      }
      return data;
    }

    const { data: updated, error } = await supabase
      .from('abuse_cases')
      .update({
        status: 'UPHELD',
        outcome: 'UPHELD',
        appeal_decided_by: adminId || 'admin',
        appeal_decided_at: new Date().toISOString(),
        appeal_decision_note: params.note || null,
      })
      .eq('id', caseId)
      .in('status', ['APPLIED', 'APPEALED'])
      .select('*')
      .maybeSingle();

    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    if (!updated) throw new HuddleError(409, 'ALREADY_DECIDED', 'Appeal cannot be upheld in current status.');

    await AbuseCaseService.sendEmailToUser(updated.user_id, 'APPEAL_DECIDED', {
      status: 'UPHELD',
      reason: params.note || 'Your appeal was reviewed and the decision was upheld.',
    });

    return { success: true, caseId, outcome: 'UPHELD' };
  }

  public static async createAndDecideComplaint(params: {
    founderId: string;
    explorerId: string;
    huddleId?: string;
    summary: string;
    decision: 'UPHELD' | 'DISMISSED';
    adminId: string;
    note?: string;
  }) {
    const now = new Date();
    const { data: created, error } = await supabase
      .from('user_complaints')
      .insert({
        founder_id: params.founderId,
        explorer_id: params.explorerId,
        huddle_id: params.huddleId || null,
        summary: params.summary,
        status: params.decision,
        decided_by: params.adminId || 'admin',
        decided_at: now.toISOString(),
        decision_note: params.note || null,
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new HuddleError(500, 'DB_ERROR', `Failed to save complaint: ${error?.message}`);
    }

    let pausedUntil: string | null = null;
    let upheldDistinctFounders = 0;

    if (params.decision === 'UPHELD') {
      const windowStart = new Date(
        now.getTime() - GRADE_ANTI_CHEAT_RULES.complaintWindowDays * 86400000
      ).toISOString();
      const { data: recent } = await supabase
        .from('user_complaints')
        .select('founder_id')
        .eq('explorer_id', params.explorerId)
        .eq('status', 'UPHELD')
        .gte('created_at', windowStart);

      upheldDistinctFounders = new Set((recent || []).map((r: any) => String(r.founder_id))).size;

      if (upheldDistinctFounders >= GRADE_ANTI_CHEAT_RULES.complaintPauseCount) {
        const until = new Date(
          now.getTime() + GRADE_ANTI_CHEAT_RULES.complaintPauseDays * 86400000
        ).toISOString();
        pausedUntil = until;

        await supabase
          .from('explorer_grade_state')
          .upsert(
            {
              explorer_id: params.explorerId,
              complaint_paused_until: until,
              updated_at: now.toISOString(),
            },
            { onConflict: 'explorer_id' }
          );

        const { data: ep } = await supabase
          .from('explorer_profiles')
          .select('user_id, pioneer_grade, pioneer_points')
          .eq('id', params.explorerId)
          .maybeSingle();

        if (ep) {
          await supabase.from('pioneer_grade_history').insert({
            explorer_id: params.explorerId,
            from_grade: ep.pioneer_grade,
            to_grade: ep.pioneer_grade,
            reason: `COMPLAINT_30D_PAID_PAUSE: ${upheldDistinctFounders} upheld complaints in 180d`,
            admin_user_id: params.adminId || 'admin',
            pioneer_points_at_change: ep.pioneer_points || 0,
          });
          await AbuseCaseService.sendEmailToUser(ep.user_id, 'COMPLAINT_PAUSED', {
            status: '30_DAY_PAID_HUDDLE_PAUSE',
            reason: `${upheldDistinctFounders} upheld complaints from different founders within 180 days`,
            grade: ep.pioneer_grade,
            pausedUntil: until,
          });
        }
      }
    }

    return { complaint: created, upheldDistinctFounders, pausedUntil };
  }

  public static async listPayoutReviews() {
    const { data, error } = await supabase
      .from('explorer_private')
      .select('explorer_id, payout_review_status, cashfree_verified_name, cashfree_vendor_id, upi_id, updated_at')
      .in('payout_review_status', ['PENDING_ADMIN_NAME_REVIEW', 'MISMATCH_HELD']);

    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);

    const ids = (data || []).map((r: any) => r.explorer_id);
    if (ids.length === 0) return [];

    const { data: eps } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, display_name, verified_legal_name, pioneer_grade')
      .in('id', ids);

    const byId = new Map<string, any>();
    for (const e of eps || []) byId.set(e.id, e);

    return (data || []).map((r: any) => ({
      explorerId: r.explorer_id,
      userId: byId.get(r.explorer_id)?.user_id || null,
      displayName: byId.get(r.explorer_id)?.display_name || 'Explorer',
      verifiedLegalName: byId.get(r.explorer_id)?.verified_legal_name || null,
      cashfreeVerifiedName: r.cashfree_verified_name || null,
      payoutReviewStatus: r.payout_review_status,
      vendorId: r.cashfree_vendor_id || null,
    }));
  }

  public static async decidePayoutReview(
    explorerId: string,
    adminId: string,
    params: { approve: boolean; reason?: string }
  ) {
    const status = params.approve ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED';
    const { error } = await supabase
      .from('explorer_private')
      .update({
        payout_review_status: status,
        updated_at: new Date().toISOString(),
      })
      .eq('explorer_id', explorerId);

    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);

    if (!params.approve) {
      await supabase
        .from('explorer_profiles')
        .update({ paid_huddles_enabled: false })
        .eq('id', explorerId);
    }

    await supabase.from('security_audit_log').insert({
      actor_id: adminId || 'admin',
      action: params.approve ? 'PAYOUT_NAME_REVIEW_APPROVED' : 'PAYOUT_NAME_REVIEW_REJECTED',
      resource_type: 'explorer_private',
      resource_id: explorerId,
      details: { reason: params.reason || null, status },
    });

    return { explorerId, payoutReviewStatus: status };
  }
}
