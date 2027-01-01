import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { InAppNotificationService } from '../services/InAppNotificationService';
import { ModerationTargetType, SafetyEnforcementService } from '../services/SafetyEnforcementService';

const VALID_REPORT_TARGETS = new Set<ModerationTargetType>([
  'SPARK',
  'COMMENT',
  'REEL',
  'SPOTLIGHT',
  'PROFILE',
  'CHAT',
]);

const OPEN_HUDDLE_STATES = [
  'PAYMENT_PENDING',
  'AGREED',
  'SCHEDULED',
  'OPEN',
  'CLOSED_AWAITING_NOTE',
  'NOTE_SUBMITTED',
  'DISPUTED',
];

// J3: Per-user report rate limit (max 10 reports per hour)
const reportWindowMap = new Map<string, number[]>();
const REPORT_WINDOW_MS = 60 * 60 * 1000;
const REPORT_MAX_PER_WINDOW = 10;

function checkReportRateLimit(userId: string): boolean {
  const now = Date.now();
  const timestamps = (reportWindowMap.get(userId) || []).filter((ts) => now - ts < REPORT_WINDOW_MS);
  if (timestamps.length >= REPORT_MAX_PER_WINDOW) {
    reportWindowMap.set(userId, timestamps);
    return false;
  }
  timestamps.push(now);
  reportWindowMap.set(userId, timestamps);
  return true;
}

/**
 * J5: Never swallow audit log failures. If the audit record fails to save, throw so the API returns 500.
 */
async function writeAdminAudit(
  adminId: string,
  eventType: string,
  targetId: string,
  metadata: Record<string, any>
): Promise<void> {
  const { error } = await supabase.from('security_audit_log').insert({
    event_type: eventType,
    reason: String(metadata.reason || eventType).slice(0, 250),
    metadata: {
      actorId: adminId,
      targetId,
      ...metadata,
      recordedAt: new Date().toISOString(),
    },
  });
  if (error) {
    throw new Error(`Audit log write failed: ${error.message}`);
  }
}

async function enrichReportsWithChatContext(reports: any[]): Promise<any[]> {
  return Promise.all(
    (reports || []).map(async (r) => {
      if (r?.target_type === 'CHAT' && r?.target_id) {
        const chatContext = await SafetyEnforcementService.getChatReportContext(String(r.target_id));
        return { ...r, chatContext };
      }
      return r;
    })
  );
}

export class SafetyController {
  // ── J3: Report Content (one open report per user per item + rate limit) ────
  public static async submitReport(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const targetType = String(req.body?.targetType || req.body?.target_type || '').toUpperCase().trim() as ModerationTargetType;
      const targetId = String(req.body?.targetId || req.body?.target_id || '').trim();
      const reason = String(req.body?.reason || '').trim();
      const details = req.body?.details ? String(req.body.details).trim().slice(0, 1000) : null;

      if (!VALID_REPORT_TARGETS.has(targetType)) {
        res.status(400).json({ error: 'Invalid targetType. Must be SPARK, COMMENT, REEL, SPOTLIGHT, PROFILE, or CHAT.' });
        return;
      }
      if (!targetId || targetId.length > 200) {
        res.status(400).json({ error: 'targetId is required.' });
        return;
      }
      if (reason.length < 5 || reason.length > 500) {
        res.status(400).json({ error: 'Please enter a reason (5–500 characters).' });
        return;
      }

      if (!checkReportRateLimit(userId)) {
        res.status(429).json({ error: 'Too many reports submitted recently. Please wait before submitting another.' });
        return;
      }

      const { data: existingOpen } = await supabase
        .from('content_reports')
        .select('id')
        .eq('reporter_user_id', userId)
        .eq('target_type', targetType)
        .eq('target_id', targetId)
        .eq('status', 'OPEN')
        .maybeSingle();

      if (existingOpen?.id) {
        res.status(409).json({ error: 'You already have an open report for this item.' });
        return;
      }

      const { data, error } = await supabase
        .from('content_reports')
        .insert({
          reporter_user_id: userId,
          target_type: targetType,
          target_id: targetId,
          reason,
          details,
          status: 'OPEN',
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          res.status(409).json({ error: 'You already have an open report for this item.' });
          return;
        }
        res.status(500).json({ error: 'Failed to submit report' });
        return;
      }

      res.status(201).json({ success: true, report: data });
    } catch (err: any) {
      console.error('[SafetyController] submitReport error:', err);
      res.status(500).json({ error: 'Failed to submit report' });
    }
  }

  public static async listReportsAdmin(_req: Request, res: Response): Promise<void> {
    try {
      const { data, error } = await supabase
        .from('content_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) {
        res.status(500).json({ error: 'Failed to load reports' });
        return;
      }
      const enriched = await enrichReportsWithChatContext(data || []);
      res.json({ reports: enriched });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load reports' });
    }
  }

  // ── J4: Upholding hides content everywhere & notifies owner; dismiss changes nothing ──
  public static async decideReportAdmin(req: Request, res: Response): Promise<void> {
    try {
      const adminId = (req as any).user?.id || (req as any).adminUser?.adminId || 'admin';
      const { id } = req.params;
      const status = String(req.body?.status || '').toUpperCase().trim();
      const reason = String(req.body?.reason || req.body?.note || '').trim();

      if (status !== 'RESOLVED' && status !== 'DISMISSED') {
        res.status(400).json({ error: 'status must be RESOLVED or DISMISSED' });
        return;
      }
      if (reason.length < 5) {
        res.status(400).json({ error: 'A reason (at least 5 characters) is required for every admin decision.' });
        return;
      }

      // K2: Load report first so we can hide content BEFORE marking RESOLVED (no half-done state on failure)
      const { data: existingReport, error: findErr } = await supabase
        .from('content_reports')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (findErr || !existingReport) {
        res.status(404).json({ error: 'Report not found' });
        return;
      }

      let ownerUserId: string | null = null;
      if (status === 'RESOLVED') {
        const hideRes = await SafetyEnforcementService.hideContentForReport({
          targetType: existingReport.target_type as ModerationTargetType,
          targetId: String(existingReport.target_id),
          adminId,
          reason,
          reportId: existingReport.id,
        });
        ownerUserId = hideRes.ownerUserId;
      }

      const { data: updated, error } = await supabase
        .from('content_reports')
        .update({
          status,
          admin_note: reason,
          decided_by: adminId,
          decided_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error || !updated) {
        // Revert hide if report status update failed
        if (status === 'RESOLVED') {
          await SafetyEnforcementService.restoreContent({
            targetType: existingReport.target_type as ModerationTargetType,
            targetId: String(existingReport.target_id),
            adminId,
            reason: 'Rollback after report status update failure',
          }).catch(() => {});
        }
        res.status(500).json({ error: 'Failed to mark report decided' });
        return;
      }

      if (status === 'RESOLVED' && ownerUserId) {
        await InAppNotificationService.notify({
          userId: ownerUserId,
          kind: 'CONTENT_HIDDEN',
          title: `Your ${String(updated.target_type).toLowerCase()} was hidden after moderation`,
          body: `Reason: ${reason}`,
          link: '/cases',
          dedupKey: `report_hidden_${updated.id}`,
        });
      }

      try {
        await writeAdminAudit(adminId, 'ADMIN_REPORT_DECIDED', id, {
          status,
          reason,
          targetType: updated.target_type,
          targetId: updated.target_id,
        });
      } catch (auditErr: any) {
        res.status(500).json({ error: auditErr?.message || 'Decision saved but audit log failed.' });
        return;
      }

      res.json({ success: true, report: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update report' });
    }
  }

  public static async restoreReportAdmin(req: Request, res: Response): Promise<void> {
    try {
      const adminId = (req as any).user?.id || (req as any).adminUser?.adminId || 'admin';
      const { id } = req.params;
      const reason = String(req.body?.reason || req.body?.note || '').trim();
      if (reason.length < 5) {
        res.status(400).json({ error: 'A reason (at least 5 characters) is required to restore content.' });
        return;
      }

      const { data: report, error: findErr } = await supabase
        .from('content_reports')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (findErr || !report) {
        res.status(404).json({ error: 'Report not found' });
        return;
      }

      const { ownerUserId } = await SafetyEnforcementService.restoreContent({
        targetType: report.target_type as ModerationTargetType,
        targetId: String(report.target_id),
        adminId,
        reason,
      });

      const nowIso = new Date().toISOString();
      const { data: updated, error: updErr } = await supabase
        .from('content_reports')
        .update({
          restored_at: nowIso,
          restored_by: adminId,
          admin_note: reason,
        })
        .eq('id', id)
        .select('*')
        .single();

      if (updErr || !updated) {
        res.status(500).json({ error: 'Failed to update report restore timestamp' });
        return;
      }

      if (ownerUserId) {
        await InAppNotificationService.notify({
          userId: ownerUserId,
          kind: 'CONTENT_RESTORED',
          title: `Your ${String(report.target_type).toLowerCase()} was restored`,
          body: `Moderation team restored your content: ${reason}`,
          dedupKey: `report_restored_${report.id}_${nowIso}`,
        });
      }

      try {
        await writeAdminAudit(adminId, 'ADMIN_REPORT_RESTORED', id, {
          reason,
          targetType: report.target_type,
          targetId: report.target_id,
        });
      } catch (auditErr: any) {
        res.status(500).json({ error: auditErr?.message || 'Content restored but audit log failed.' });
        return;
      }

      res.json({ success: true, report: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to restore content' });
    }
  }

  // ── J2: User Blocks ────────────────────────────────────────────────────────
  public static async listMyBlocks(req: Request, res: Response): Promise<void> {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const { data, error } = await supabase
      .from('user_blocks')
      .select('blocked_user_id, created_at')
      .eq('blocker_user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to load blocked users' });
      return;
    }

    const ids = (data || []).map((r: any) => String(r.blocked_user_id));
    const userMap = new Map<string, string>();
    if (ids.length > 0) {
      const [{ data: users }, { data: exps }] = await Promise.all([
        supabase.from('users').select('id, name').in('id', ids),
        supabase.from('explorer_profiles').select('user_id, display_name, username').in('user_id', ids),
      ]);
      for (const u of users || []) {
        if (u.id && u.name) userMap.set(String(u.id), String(u.name));
      }
      for (const ep of exps || []) {
        if (ep.user_id && (ep.display_name || ep.username)) {
          userMap.set(String(ep.user_id), String(ep.display_name || ep.username));
        }
      }
    }

    res.json({
      blockedUserIds: ids,
      blocks: (data || []).map((r: any) => ({
        blocked_user_id: r.blocked_user_id,
        created_at: r.created_at,
        displayName: userMap.get(String(r.blocked_user_id)) || 'Neesh Member',
      })),
    });
  }

  public static async blockUser(req: Request, res: Response): Promise<void> {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const blockedUserId = String(req.body?.blockedUserId || req.body?.blocked_user_id || '').trim();
    if (!blockedUserId || blockedUserId === userId) {
      res.status(400).json({ error: 'Invalid blockedUserId' });
      return;
    }
    const { error } = await supabase
      .from('user_blocks')
      .upsert(
        { blocker_user_id: userId, blocked_user_id: blockedUserId },
        { onConflict: 'blocker_user_id,blocked_user_id' }
      );
    if (error) {
      res.status(500).json({ error: 'Failed to block user' });
      return;
    }
    res.status(201).json({ success: true, blockedUserId });
  }

  public static async unblockUser(req: Request, res: Response): Promise<void> {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const { blockedUserId } = req.params;
    const { error } = await supabase
      .from('user_blocks')
      .delete()
      .eq('blocker_user_id', userId)
      .eq('blocked_user_id', blockedUserId);
    if (error) {
      res.status(500).json({ error: 'Failed to unblock user' });
      return;
    }
    res.json({ success: true });
  }

  // ── K2d: Identity match decision & manual refund retry ────────────────────
  public static async decideIdentityMatchAdmin(req: Request, res: Response): Promise<void> {
    try {
      const adminId = (req as any).user?.id || (req as any).adminUser?.adminId || 'admin';
      const { id } = req.params;
      const status = String(req.body?.status || '').toUpperCase().trim();
      const reason = String(req.body?.reason || req.body?.note || '').trim();
      if (status !== 'CLEARED' && status !== 'CONFIRMED') {
        res.status(400).json({ error: 'status must be CLEARED or CONFIRMED' });
        return;
      }
      if (reason.length < 5) {
        res.status(400).json({ error: 'A reason (at least 5 characters) is required.' });
        return;
      }
      const { data: updated, error } = await supabase
        .from('identity_match_reviews')
        .update({
          status,
          decision_note: reason,
          decided_by: adminId,
          decided_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();
      if (error || !updated) {
        res.status(404).json({ error: 'Identity match review not found' });
        return;
      }
      await writeAdminAudit(adminId, 'ADMIN_IDENTITY_MATCH_DECIDED', id, { status, reason });
      res.json({ success: true, review: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update identity match review' });
    }
  }

  public static async retryRefundAdmin(req: Request, res: Response): Promise<void> {
    try {
      const adminId = (req as any).user?.id || (req as any).adminUser?.adminId || 'admin';
      const { huddleId } = req.params;
      const reason = String(req.body?.reason || req.body?.note || '').trim();
      if (reason.length < 5) {
        res.status(400).json({ error: 'A reason (at least 5 characters) is required.' });
        return;
      }
      const { HuddleRefundRetryService } = await import('../services/HuddleRefundRetryService');
      await HuddleRefundRetryService.enqueueRefund(huddleId, adminId, reason);
      await writeAdminAudit(adminId, 'ADMIN_REFUND_RETRY_QUEUED', huddleId, { reason });
      res.json({ success: true, huddleId });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to queue refund retry' });
    }
  }

  // ── J5: Unified Admin Safety Queues ────────────────────────────────────────
  public static async getAdminSafetyQueues(_req: Request, res: Response): Promise<void> {
    try {
      const [abuseCasesRes, appealsRes, complaintsRes, payoutRes, identityRes, refundsRes, reportsRes] =
        await Promise.all([
          supabase.from('abuse_cases').select('*').order('created_at', { ascending: false }).limit(100),
          supabase.from('abuse_cases').select('*').eq('status', 'APPEALED').order('updated_at', { ascending: false }).limit(100),
          supabase.from('founder_complaints').select('*').order('created_at', { ascending: false }).limit(100),
          supabase
            .from('explorer_private')
            .select('explorer_id, payout_name_review_status, updated_at')
            .eq('payout_name_review_status', 'PENDING')
            .limit(100),
          supabase.from('identity_match_alerts').select('*').order('created_at', { ascending: false }).limit(100),
          supabase
            .from('pending_refunds')
            .select('id, huddle_id, status, last_error, updated_at')
            .in('status', ['PENDING', 'FAILED'])
            .order('updated_at', { ascending: false })
            .limit(100),
          supabase.from('content_reports').select('*').order('created_at', { ascending: false }).limit(100),
        ]);

      const enrichedReports = await enrichReportsWithChatContext(reportsRes.data || []);

      res.json({
        abuseCases: abuseCasesRes.data || [],
        appeals: appealsRes.data || [],
        complaints: complaintsRes.data || [],
        payoutReviews: payoutRes.data || [],
        identityMatches: identityRes.data || [],
        refundFailures: refundsRes.data || [],
        reports: enrichedReports,
      });
    } catch (err) {
      console.error('[SafetyController] getAdminSafetyQueues error:', err);
      res.status(500).json({ error: 'Failed to load safety queues' });
    }
  }

  // ── J6: Export My Data (includes leads, messages, responses, huddles, payments) ──
  public static async exportMyData(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const [
        userRes,
        explorerRes,
        sparksRes,
        commentsRes,
        projectsRes,
        followsRes,
        bookmarksRes,
        notifRes,
        casesRes,
      ] = await Promise.all([
        supabase.from('users').select('id, email, name, bio, profile_image_url, created_at').eq('id', userId).maybeSingle(),
        supabase
          .from('explorer_profiles')
          .select('id, username, display_name, pioneer_grade, assists_count, huddles_count, avg_founder_rating, created_at')
          .eq('user_id', userId)
          .maybeSingle(),
        supabase
          .from('sparks')
          .select('id, startup_name, one_sentence_pitch, problem_solving, spark_type, state, created_at')
          .eq('founder_id', userId),
        supabase.from('spark_comments').select('id, spark_id, body, created_at').eq('author_id', userId),
        supabase
          .from('projects')
          .select('id, title, slug, one_line_summary, industry, status, created_at')
          .eq('owner_id', userId),
        supabase.from('startup_follows').select('project_id, created_at').eq('user_id', userId),
        supabase.from('user_bookmarks').select('target_type, target_id, created_at').eq('user_id', userId),
        supabase
          .from('in_app_notifications')
          .select('id, kind, title, body, created_at')
          .eq('user_id', userId)
          .limit(200),
        supabase.from('abuse_cases').select('id, type, step, status, created_at').eq('user_id', userId),
      ]);

      const explorerId = explorerRes.data?.id || null;
      const ownedProjectIds = (projectsRes.data || []).map((p: any) => p.id);

      const [leadsRes, ownLeadsRes, accessMsgsRes, huddleMsgsRes, responsesRes, huddlesRes, paymentsRes] =
        await Promise.all([
          ownedProjectIds.length > 0
            ? supabase
                .from('audience_members')
                .select('id, project_id, name, email, access_status, feedback_text, created_at')
                .in('project_id', ownedProjectIds)
            : Promise.resolve({ data: [] as any[] }),
          supabase
            .from('audience_members')
            .select('id, project_id, name, email, access_status, feedback_text, created_at')
            .eq('requester_user_id', userId),
          supabase
            .from('access_chat_messages')
            .select('id, chat_id, body, created_at')
            .eq('sender_id', userId)
            .limit(500),
          supabase
            .from('huddle_messages')
            .select('id, huddle_id, body, created_at')
            .eq('sender_id', userId)
            .limit(500),
          explorerId
            ? supabase
                .from('interactions')
                .select('id, spark_id, interaction_type, response_text, rating, created_at')
                .eq('explorer_id', explorerId)
            : supabase
                .from('interactions')
                .select('id, spark_id, interaction_type, response_text, rating, created_at')
                .eq('founder_id', userId),
          explorerId
            ? supabase
                .from('direct_requests')
                .select('id, state, kind, fee_paise, founder_total_paise, explorer_net_paise, paid_at, created_at')
                .or(`founder_id.eq.${userId},explorer_id.eq.${explorerId}`)
            : supabase
                .from('direct_requests')
                .select('id, state, kind, fee_paise, founder_total_paise, explorer_net_paise, paid_at, created_at')
                .eq('founder_id', userId),
          supabase
            .from('ledger_entries')
            .select('id, entry_type, amount_paise, currency, created_at')
            .eq('user_id', userId)
            .limit(500),
        ]);

      res.json({
        exportedAt: new Date().toISOString(),
        user: userRes.data || { id: userId },
        explorerProfile: explorerRes.data || null,
        sparks: sparksRes.data || [],
        comments: commentsRes.data || [],
        projects: projectsRes.data || [],
        follows: followsRes.data || [],
        bookmarks: bookmarksRes.data || [],
        notifications: notifRes.data || [],
        cases: casesRes.data || [],
        leads: [...(leadsRes.data || []), ...(ownLeadsRes.data || [])],
        messages: [...(accessMsgsRes.data || []), ...(huddleMsgsRes.data || [])],
        responses: responsesRes.data || [],
        huddles: huddlesRes.data || [],
        payments: paymentsRes.data || [],
      });
    } catch (err) {
      console.error('[SafetyController] exportMyData error:', err);
      res.status(500).json({ error: 'Failed to export account data' });
    }
  }

  // ── J6: Safe, Retryable Account Deletion ───────────────────────────────────
  public static async deleteMyAccount(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      if (String(req.body?.confirm || '').trim() !== 'DELETE') {
        res.status(400).json({ error: 'Please type DELETE to confirm account deletion.' });
        return;
      }

      // Check for open Huddles, payouts, refunds, or disputes
      const { data: epRow } = await supabase
        .from('explorer_profiles')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

      const huddleFilter = epRow?.id
        ? `founder_id.eq.${userId},explorer_id.eq.${epRow.id}`
        : `founder_id.eq.${userId}`;

      const { data: openHuddles, error: huddleCheckErr } = await supabase
        .from('direct_requests')
        .select('id, state, split_status')
        .or(huddleFilter)
        .limit(50);

      if (huddleCheckErr) {
        res.status(500).json({ error: `Could not verify open Huddles or payments: ${huddleCheckErr.message}` });
        return;
      }

      const huddleIds = (openHuddles || []).map((h: any) => h.id);
      let pendingRefundsCount = 0;
      if (huddleIds.length > 0) {
        const { data: pref } = await supabase
          .from('pending_refunds')
          .select('id')
          .in('huddle_id', huddleIds)
          .in('status', ['PENDING', 'FAILED'])
          .limit(10);
        pendingRefundsCount = (pref || []).length;
      }

      const blocking = (openHuddles || []).filter(
        (h: any) =>
          OPEN_HUDDLE_STATES.includes(String(h.state || '')) ||
          ['PENDING', 'HOLD', 'FRAUD_HOLD'].includes(String(h.split_status || ''))
      );

      if (blocking.length > 0 || pendingRefundsCount > 0) {
        res.status(409).json({
          error:
            'You cannot delete your account while a Huddle, payout, refund, or dispute is still open. Please complete or resolve it first.',
          blockingCount: blocking.length + pendingRefundsCount,
        });
        return;
      }

      const now = new Date().toISOString();
      const anonEmail = `deleted-${userId}@deleted.neesh.invalid`;
      const errors: string[] = [];

      // 1. Disable auth login and revoke all sessions
      try {
        const { error: authErr } = await supabase.auth.admin.updateUserById(userId, {
          ban_duration: '876000h',
          email: anonEmail,
          user_metadata: { full_name: 'Deleted User', name: 'Deleted User' },
        });
        if (authErr) errors.push(`auth_disable: ${authErr.message}`);
      } catch (e: any) {
        errors.push(`auth_disable: ${e?.message || e}`);
      }

      // 2. Anonymize user row and revoke sessions for pre-deletion JWTs
      const { error: userErr } = await supabase
        .from('users')
        .update({
          email: anonEmail,
          name: 'Deleted User',
          bio: null,
          profile_image_url: null,
          status: 'DISABLED',
          deleted_at: now,
          sessions_revoked_at: now,
        })
        .eq('id', userId);
      if (userErr) errors.push(`users: ${userErr.message}`);

      // 3. Anonymize explorer profile (if any)
      if (epRow?.id) {
        const { error: expErr } = await supabase
          .from('explorer_profiles')
          .update({
            display_name: 'Deleted Explorer',
            pioneer_grade: 'DELETED',
            paid_huddles_enabled: false,
            free_huddles_enabled: false,
            updated_at: now,
          })
          .eq('user_id', userId);
        if (expErr) errors.push(`explorer_profiles: ${expErr.message}`);
      }

      // 4. Hide/remove projects, documents, embeddings, and storage files
      const { data: userProjects, error: projFetchErr } = await supabase
        .from('projects')
        .select('id')
        .eq('owner_id', userId);
      if (projFetchErr) errors.push(`projects_fetch: ${projFetchErr.message}`);

      const projectIds = (userProjects || []).map((p: any) => p.id);
      if (projectIds.length > 0) {
        const { error: embErr } = await supabase
          .from('project_embeddings')
          .delete()
          .in('project_id', projectIds);
        if (embErr) errors.push(`project_embeddings: ${embErr.message}`);

        const { error: docErr } = await supabase
          .from('documents')
          .delete()
          .in('project_id', projectIds);
        if (docErr) errors.push(`documents: ${docErr.message}`);

        const { error: spotErr } = await supabase
          .from('spotlights')
          .update({ elevator_pitch_video_url: null })
          .eq('founder_id', userId);
        if (spotErr) errors.push(`spotlights_update: ${spotErr.message}`);

        const { error: projErr } = await supabase
          .from('projects')
          .update({
            status: 'draft',
            deleted: true,
            elevator_pitch_url: null,
            elevator_pitch_thumbnail: null,
            elevator_pitch_duration: null,
            updated_at: now,
          })
          .eq('owner_id', userId);
        if (projErr) errors.push(`projects_update: ${projErr.message}`);
      }

      // FIX 5: All user files live inside the `blog-media` bucket (including avatars/<userId>-* and branding/<userId>-*)
      const storageErrors = await Promise.all([
        SafetyEnforcementService.removeStorageFolderRecursive('blog-media', userId),
        SafetyEnforcementService.removeStoragePrefixFiles('blog-media', 'avatars', `${userId}-`),
        SafetyEnforcementService.removeStoragePrefixFiles('blog-media', 'branding', `${userId}-`),
      ]);
      for (const list of storageErrors) {
        errors.push(...list);
      }

      // Stop phone notifications. A missing table only means this feature is not set up yet.
      const { error: pushErr } = await supabase.from('push_devices').delete().eq('user_id', userId);
      if (pushErr && !['42P01', 'PGRST205'].includes(pushErr.code)) errors.push(`push_devices: ${pushErr.message}`);

      // 5. Close Sparks & delete comments
      const { error: spErr } = await supabase
        .from('sparks')
        .update({ state: 'CLOSED' })
        .eq('founder_id', userId);
      if (spErr) errors.push(`sparks: ${spErr.message}`);

      const { error: cErr } = await supabase
        .from('spark_comments')
        .delete()
        .eq('author_id', userId);
      if (cErr) errors.push(`spark_comments: ${cErr.message}`);

      // 6. Anonymize leads, visitor questions, access chats, and Huddle messages
      const { error: leadErr } = await supabase
        .from('audience_members')
        .update({ name: 'Deleted User', email: anonEmail })
        .eq('requester_user_id', userId);
      if (leadErr) errors.push(`audience_members: ${leadErr.message}`);

      const { error: vqErr } = await supabase
        .from('spotlight_visitor_questions')
        .update({ visitor_name: 'Deleted User' })
        .eq('visitor_user_id', userId);
      if (vqErr) errors.push(`spotlight_visitor_questions: ${vqErr.message}`);

      const { error: msgErr } = await supabase
        .from('access_chat_messages')
        .update({ body: '[Message removed — account deleted]' })
        .eq('sender_id', userId);
      if (msgErr) errors.push(`access_chat_messages: ${msgErr.message}`);

      const { error: hMsgErr } = await supabase
        .from('huddle_messages')
        .update({ body: '[Message removed — account deleted]' })
        .eq('sender_id', userId);
      if (hMsgErr) errors.push(`huddle_messages: ${hMsgErr.message}`);

      if (errors.length > 0) {
        console.error('[SafetyController] deleteMyAccount partial failures:', errors);
        res.status(500).json({
          error: 'Account deletion encountered errors and can be safely retried.',
          details: errors,
        });
        return;
      }

      res.json({
        success: true,
        deletedAt: now,
        retainedRecords: ['Payment/ledger history (tax & compliance)', 'Active safety/ban records'],
      });
    } catch (err: any) {
      console.error('[SafetyController] deleteMyAccount error:', err);
      res.status(500).json({ error: 'Failed to delete account' });
    }
  }
}
