import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { InAppNotificationService } from '../services/InAppNotificationService';

const VALID_REPORT_TARGETS = new Set(['SPARK', 'COMMENT', 'REEL', 'SPOTLIGHT', 'PROFILE', 'CHAT']);

async function writeAdminAudit(adminId: string, eventType: string, targetId: string, metadata: Record<string, any>) {
  try {
    await supabase.from('security_audit_log').insert({
      event_type: eventType,
      reason: String(metadata.reason || eventType).slice(0, 250),
      metadata: {
        actorId: adminId,
        targetId,
        ...metadata,
        recordedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.warn('[SafetyController] audit log warning:', err?.message);
  }
}

export class SafetyController {
  // ── Item 36: Report Content ────────────────────────────────────────────────
  public static async submitReport(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const targetType = String(req.body?.targetType || req.body?.target_type || '').toUpperCase().trim();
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

      if (error || !data) {
        res.status(500).json({ error: 'Failed to submit report' });
        return;
      }

      res.status(201).json({ success: true, report: data });
    } catch (err: any) {
      console.error('[SafetyController] submitReport error:', err);
      res.status(500).json({ error: 'Failed to submit report' });
    }
  }

  public static async listReportsAdmin(req: Request, res: Response): Promise<void> {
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
      res.json({ reports: data || [] });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load reports' });
    }
  }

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
        res.status(404).json({ error: 'Report not found' });
        return;
      }

      await writeAdminAudit(adminId, 'ADMIN_REPORT_DECIDED', id, { status, reason, targetType: updated.target_type, targetId: updated.target_id });
      res.json({ success: true, report: updated });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update report' });
    }
  }

  // ── Item 36: User Blocks ───────────────────────────────────────────────────
  public static async listMyBlocks(req: Request, res: Response): Promise<void> {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const { data } = await supabase
      .from('user_blocks')
      .select('blocked_user_id, created_at')
      .eq('blocker_user_id', userId)
      .order('created_at', { ascending: false });
    res.json({
      blockedUserIds: (data || []).map((r: any) => r.blocked_user_id),
      blocks: data || [],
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
      .upsert({ blocker_user_id: userId, blocked_user_id: blockedUserId }, { onConflict: 'blocker_user_id,blocked_user_id' });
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
    await supabase
      .from('user_blocks')
      .delete()
      .eq('blocker_user_id', userId)
      .eq('blocked_user_id', blockedUserId);
    res.json({ success: true });
  }

  // ── Item 35: Unified Admin Safety Queues (all 9 queues consolidated) ───────
  public static async getAdminSafetyQueues(req: Request, res: Response): Promise<void> {
    try {
      const [abuseCasesRes, appealsRes, complaintsRes, payoutRes, identityRes, refundsRes, reportsRes] =
        await Promise.all([
          supabase.from('abuse_cases').select('*').order('created_at', { ascending: false }).limit(100),
          supabase.from('abuse_cases').select('*').eq('status', 'APPEALED').order('updated_at', { ascending: false }).limit(100),
          supabase.from('founder_complaints').select('*').order('created_at', { ascending: false }).limit(100),
          supabase.from('explorer_private').select('explorer_id, payout_name_review_status, updated_at').eq('payout_name_review_status', 'PENDING').limit(100),
          supabase.from('identity_match_alerts').select('*').order('created_at', { ascending: false }).limit(100),
          supabase.from('direct_requests').select('id, state, refund_error, updated_at').not('refund_error', 'is', null).limit(100),
          supabase.from('content_reports').select('*').order('created_at', { ascending: false }).limit(100),
        ]);

      res.json({
        abuseCases: abuseCasesRes.data || [],
        appeals: appealsRes.data || [],
        complaints: complaintsRes.data || [],
        payoutReviews: payoutRes.data || [],
        identityMatches: identityRes.data || [],
        refundFailures: refundsRes.data || [],
        reports: reportsRes.data || [],
      });
    } catch (err) {
      console.error('[SafetyController] getAdminSafetyQueues error:', err);
      res.status(500).json({ error: 'Failed to load safety queues' });
    }
  }

  // ── Item 37: Export My Data (JSON) ─────────────────────────────────────────
  public static async exportMyData(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const [userRes, explorerRes, sparksRes, commentsRes, projectsRes, followsRes, bookmarksRes, notifRes, casesRes] =
        await Promise.all([
          supabase.from('users').select('id, email, name, bio, profile_image_url, created_at').eq('id', userId).maybeSingle(),
          supabase.from('explorer_profiles').select('id, username, display_name, pioneer_grade, assists_count, huddles_count, avg_founder_rating, created_at').eq('user_id', userId).maybeSingle(),
          supabase.from('sparks').select('id, startup_name, one_sentence_pitch, problem_solving, spark_type, state, created_at').eq('founder_id', userId),
          supabase.from('spark_comments').select('id, spark_id, body, created_at').eq('author_id', userId),
          supabase.from('projects').select('id, title, slug, one_line_summary, industry, status, created_at').eq('owner_id', userId),
          supabase.from('startup_follows').select('project_id, created_at').eq('user_id', userId),
          supabase.from('user_bookmarks').select('target_type, target_id, created_at').eq('user_id', userId),
          supabase.from('in_app_notifications').select('id, kind, title, body, created_at').eq('user_id', userId).limit(200),
          supabase.from('abuse_cases').select('id, type, step, status, created_at').eq('user_id', userId),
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
      });
    } catch (err) {
      console.error('[SafetyController] exportMyData error:', err);
      res.status(500).json({ error: 'Failed to export account data' });
    }
  }

  // ── Item 37: Delete My Account (immediate hide, retain only required ban/payment records) ──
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

      const now = new Date().toISOString();

      // Hide profile, Sparks, Spotlights, and comments immediately
      await Promise.all([
        supabase
          .from('users')
          .update({
            name: 'Deleted User',
            bio: null,
            profile_image_url: null,
            status: 'DISABLED',
            deleted_at: now,
          })
          .eq('id', userId),
        supabase
          .from('explorer_profiles')
          .update({
            display_name: 'Deleted Explorer',
            pioneer_grade: 'DELETED',
            paid_huddles_enabled: false,
            free_huddles_enabled: false,
            updated_at: now,
          })
          .eq('user_id', userId),
        supabase
          .from('projects')
          .update({ status: 'draft', deleted: true, updated_at: now })
          .eq('owner_id', userId),
        supabase
          .from('sparks')
          .update({ state: 'CLOSED' })
          .eq('founder_id', userId),
        supabase
          .from('spark_comments')
          .delete()
          .eq('author_id', userId),
      ]);

      await InAppNotificationService.notify({
        userId,
        kind: 'ACCOUNT_DELETED',
        title: 'Account deleted',
        body: 'Your profile, Sparks, and Spotlights have been hidden. Required payment and safety records are retained.',
        dedupKey: `account_deleted_${userId}`,
      });

      res.json({
        success: true,
        deletedAt: now,
        retainedRecords: ['Payment/ledger history (tax & compliance)', 'Active safety/ban records'],
      });
    } catch (err) {
      console.error('[SafetyController] deleteMyAccount error:', err);
      res.status(500).json({ error: 'Failed to delete account' });
    }
  }
}
