import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { PublicVisibilityService } from '../services/PublicVisibilityService';
import { InAppNotificationService } from '../services/InAppNotificationService';
import { PushService } from '../services/PushService';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { HuddleError } from '../services/HuddleService';

export class ConnectionsController {
  public static async followProject(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const projectId = String(req.params.id || '').trim();
      const project = await PublicVisibilityService.getPublicProjectIfVisible(projectId);
      if (!project) {
        res.status(404).json({ error: 'Published startup not found' });
        return;
      }

      const { error } = await supabase
        .from('startup_follows')
        .upsert({ user_id: userId, project_id: projectId }, { onConflict: 'user_id,project_id' });

      if (error) {
        res.status(500).json({ error: error.message || 'Failed to follow startup' });
        return;
      }

      const { count } = await supabase
        .from('startup_follows')
        .select('*', { count: 'exact', head: true })
        .eq('project_id', projectId);

      res.json({ following: true, followCount: count || 0 });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async unfollowProject(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const projectId = String(req.params.id || '').trim();

      const { error } = await supabase
        .from('startup_follows')
        .delete()
        .eq('user_id', userId)
        .eq('project_id', projectId);

      if (error) {
        res.status(500).json({ error: error.message || 'Failed to unfollow startup' });
        return;
      }

      const { count } = await supabase
        .from('startup_follows')
        .select('*', { count: 'exact', head: true })
        .eq('project_id', projectId);

      res.json({ following: false, followCount: count || 0 });
    } catch {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async addBookmark(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const targetType = String(req.body?.targetType || '').toUpperCase().trim();
      const targetId = String(req.body?.targetId || '').trim();
      if ((targetType !== 'SPARK' && targetType !== 'SPOTLIGHT') || !targetId) {
        res.status(400).json({ error: 'targetType (SPARK | SPOTLIGHT) and targetId are required' });
        return;
      }

      if (targetType === 'SPOTLIGHT') {
        const pub = await PublicVisibilityService.getPublicProjectIfVisible(targetId);
        if (!pub) {
          res.status(404).json({ error: 'Spotlight not found' });
          return;
        }
      } else {
        const { data: sp } = await supabase.from('sparks').select('id, founder_id').eq('id', targetId).maybeSingle();
        if (!sp || (await PublicVisibilityService.isUserBanned(sp.founder_id))) {
          res.status(404).json({ error: 'Spark not found' });
          return;
        }
      }

      const { error } = await supabase
        .from('user_bookmarks')
        .upsert({ user_id: userId, target_type: targetType, target_id: targetId }, { onConflict: 'user_id,target_type,target_id' });

      if (error) {
        res.status(500).json({ error: error.message || 'Failed to save item' });
        return;
      }

      res.json({ saved: true, targetType, targetId });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async removeBookmark(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const targetType = String(req.params.targetType || '').toUpperCase().trim();
      const targetId = String(req.params.targetId || '').trim();

      await supabase
        .from('user_bookmarks')
        .delete()
        .eq('user_id', userId)
        .eq('target_type', targetType)
        .eq('target_id', targetId);

      res.json({ saved: false });
    } catch {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async getMyConnections(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const [{ data: follows }, { data: bookmarks }] = await Promise.all([
        supabase.from('startup_follows').select('project_id, created_at').eq('user_id', userId),
        supabase.from('user_bookmarks').select('target_type, target_id, created_at').eq('user_id', userId),
      ]);

      res.json({
        followedProjectIds: (follows || []).map((f: any) => f.project_id),
        savedSparks: (bookmarks || []).filter((b: any) => b.target_type === 'SPARK').map((b: any) => b.target_id),
        savedSpotlights: (bookmarks || []).filter((b: any) => b.target_type === 'SPOTLIGHT').map((b: any) => b.target_id),
      });
    } catch {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async getFollowingFeed(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const [{ data: follows }, { data: bookmarks }, bannedIds] = await Promise.all([
        supabase.from('startup_follows').select('project_id, created_at').eq('user_id', userId).order('created_at', { ascending: false }),
        supabase.from('user_bookmarks').select('target_type, target_id, created_at').eq('user_id', userId).order('created_at', { ascending: false }),
        PublicVisibilityService.getBannedUserIds(),
      ]);

      const followedIds = (follows || []).map((f: any) => String(f.project_id));
      const bookmarkSpotlightIds = (bookmarks || []).filter((b: any) => b.target_type === 'SPOTLIGHT').map((b: any) => String(b.target_id));
      const bookmarkSparkIds = (bookmarks || []).filter((b: any) => b.target_type === 'SPARK').map((b: any) => String(b.target_id));

      const allProjectIds = Array.from(new Set([...followedIds, ...bookmarkSpotlightIds]));
      const [{ data: projRows }, { data: sparkRows }] = await Promise.all([
        allProjectIds.length > 0
          ? supabase
              .from('projects')
              .select('id, title, slug, one_line_summary, industry, owner_id, status, deleted, elevator_pitch_url, elevator_pitch_thumbnail, created_at')
              .in('id', allProjectIds)
          : Promise.resolve({ data: [] as any[] }),
        bookmarkSparkIds.length > 0
          ? supabase
              .from('sparks')
              .select('id, founder_id, domain_id, startup_name, one_sentence_pitch, spark_type, state, interaction_count, comment_count, created_at, domains(name, slug)')
              .in('id', bookmarkSparkIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const visibleProjects = (projRows || []).filter(
        (p: any) => PublicVisibilityService.isProjectStatusPublished(p) && !bannedIds.has(String(p.owner_id || ''))
      );

      // Also include recent Sparks by founders of followed projects
      const followedFounderIds = Array.from(
        new Set(visibleProjects.filter((p: any) => followedIds.includes(p.id)).map((p: any) => p.owner_id).filter(Boolean))
      );
      const { data: founderSparkRows } =
        followedFounderIds.length > 0
          ? await supabase
              .from('sparks')
              .select('id, founder_id, domain_id, startup_name, one_sentence_pitch, spark_type, state, interaction_count, comment_count, created_at, domains(name, slug)')
              .in('founder_id', followedFounderIds)
              .order('created_at', { ascending: false })
              .limit(30)
          : { data: [] as any[] };

      const visibleSparks = new Map<string, any>();
      for (const s of [...(sparkRows || []), ...(founderSparkRows || [])]) {
        if (!bannedIds.has(String(s.founder_id || ''))) {
          visibleSparks.set(s.id, {
            id: s.id,
            founder_id: s.founder_id,
            title: s.startup_name || 'Startup Spark',
            content: s.one_sentence_pitch,
            domain: (s.domains as any)?.name || 'General',
            domain_slug: (s.domains as any)?.slug || 'general',
            spark_type: s.spark_type || 'idea',
            state: s.state,
            interaction_count: s.interaction_count || 0,
            comment_count: s.comment_count || 0,
            created_at: s.created_at,
          });
        }
      }

      const followedIdSet = new Set(followedIds);
      res.json({
        projects: visibleProjects.filter((p: any) => followedIdSet.has(p.id)),
        sparks: Array.from(visibleSparks.values()),
        bookmarks: (bookmarks || []).map((b: any) => ({
          targetType: b.target_type,
          targetId: b.target_id,
          createdAt: b.created_at,
          item:
            b.target_type === 'SPOTLIGHT'
              ? visibleProjects.find((p: any) => p.id === b.target_id) || null
              : visibleSparks.get(b.target_id) || null,
        })).filter((b: any) => b.item !== null),
      });
    } catch (err: any) {
      console.error('[ConnectionsController] getFollowingFeed error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * Item 13: Public founder profile page API.
   * Returns name, photo, bio, published startups and open Sparks. NEVER returns email or phone.
   */
  public static async getPublicFounderProfile(req: Request, res: Response): Promise<void> {
    try {
      const userId = String(req.params.userId || '').trim();
      if (!userId) {
        res.status(400).json({ error: 'Founder user ID is required' });
        return;
      }

      if (await PublicVisibilityService.isUserBanned(userId)) {
        res.status(404).json({ error: 'Founder profile not found' });
        return;
      }

      // FIX 4: Hide upheld-hidden PROFILEs and blocked founders
      const { SafetyEnforcementService } = await import('../services/SafetyEnforcementService');
      if (await SafetyEnforcementService.isContentHidden('PROFILE', userId)) {
        res.status(404).json({ error: 'Founder profile not found' });
        return;
      }
      let viewerId: string | null = (req as any).user?.id || null;
      const authHdr = String(req.headers.authorization || '');
      if (!viewerId && authHdr.startsWith('Bearer ')) {
        try {
          const { data: vr } = await supabase.auth.getUser(authHdr.slice(7).trim());
          viewerId = vr?.user?.id || null;
        } catch {}
      }
      if (viewerId && viewerId !== userId) {
        if (await SafetyEnforcementService.isBlockedBetween(viewerId, userId)) {
          res.status(404).json({ error: 'Founder profile not found' });
          return;
        }
      }

      const [{ data: uRow }, { data: projects }, { data: sparks }] = await Promise.all([
        supabase.from('users').select('id, name, profile_image_url, bio, status, deleted_at, created_at').eq('id', userId).maybeSingle(),
        supabase
          .from('projects')
          .select('id, title, slug, one_line_summary, industry, status, deleted, elevator_pitch_url, elevator_pitch_thumbnail, created_at')
          .eq('owner_id', userId)
          .order('created_at', { ascending: false }),
        supabase
          .from('sparks')
          .select('id, startup_name, one_sentence_pitch, spark_type, state, interaction_count, comment_count, created_at, domains(name, slug)')
          .eq('founder_id', userId)
          .order('created_at', { ascending: false }),
      ]);

      if (uRow && ((uRow as any).deleted_at || String((uRow as any).status || '').toUpperCase() === 'DELETED')) {
        res.status(404).json({ error: 'Founder profile not found' });
        return;
      }

      let name = uRow?.name || null;
      if (!name) {
        const { data: authU } = await supabase.auth.admin.getUserById(userId).catch(() => ({ data: null as any }));
        if (!uRow && !authU?.user) {
          res.status(404).json({ error: 'Founder not found' });
          return;
        }
        name = authU?.user?.user_metadata?.full_name || authU?.user?.user_metadata?.name || null;
      }

      const publishedStartups = (projects || []).filter((p: any) => PublicVisibilityService.isProjectStatusPublished(p));

      res.json({
        id: userId,
        name: name || 'Neesh Founder',
        profileImageUrl: uRow?.profile_image_url || null,
        bio: uRow?.bio || null,
        joinedAt: uRow?.created_at || null,
        startups: publishedStartups.map((p: any) => ({
          id: p.id,
          title: p.title,
          slug: p.slug,
          oneLineSummary: p.one_line_summary,
          industry: p.industry,
          elevatorPitchUrl: p.elevator_pitch_url || null,
          elevatorPitchThumbnail: p.elevator_pitch_thumbnail || null,
          createdAt: p.created_at,
        })),
        sparks: (sparks || []).map((s: any) => ({
          id: s.id,
          title: s.startup_name || 'Startup Spark',
          content: s.one_sentence_pitch,
          domain: (s.domains as any)?.name || 'General',
          domainSlug: (s.domains as any)?.slug || 'general',
          sparkType: s.spark_type || 'idea',
          state: s.state,
          interactionCount: s.interaction_count || 0,
          commentCount: s.comment_count || 0,
          createdAt: s.created_at,
        })),
      });
    } catch (err: any) {
      console.error('[ConnectionsController] getPublicFounderProfile error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async listNotifications(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const limit = Math.min(Number(req.query.limit) || 40, 100);
      const { data: rows, error } = await supabase
        .from('in_app_notifications')
        .select('id, kind, title, body, link, read_at, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        res.status(500).json({ error: error.message || 'Failed to load notifications' });
        return;
      }

      const notifications = (rows || []).map((n: any) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        link: n.link || null,
        readAt: n.read_at || null,
        createdAt: n.created_at,
      }));
      const unreadCount = notifications.filter((n) => !n.readAt).length;

      res.json({ notifications, unreadCount });
    } catch {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async markRead(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const id = String(req.params.id || '').trim();
      await supabase
        .from('in_app_notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', userId)
        .is('read_at', null);

      res.json({ success: true });
    } catch {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async markAllRead(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await supabase
        .from('in_app_notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', userId)
        .is('read_at', null);

      res.json({ success: true });
    } catch {
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async saveDevice(req: Request, res: Response): Promise<void> {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const { token, platform } = req.body || {};
    if (typeof token !== 'string' || token.length < 20 || token.length > 4096 || platform !== 'android') {
      res.status(400).json({ error: 'This phone could not be saved.' });
      return;
    }
    try {
      await PushService.saveDevice(userId, token, platform);
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: 'This phone could not be saved.' });
    }
  }

  public static async removeDevice(req: Request, res: Response): Promise<void> {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = req.body?.token;
    if (typeof token !== 'string' || !token) {
      res.status(400).json({ error: 'Token is required.' });
      return;
    }
    try {
      await PushService.removeDevice(userId, token);
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: 'This phone could not be removed.' });
    }
  }

  public static async getPreferences(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const prefs = await InAppNotificationService.getOrCreatePreferences(userId);
      res.json({
        commentsReplies: prefs.comments_replies !== false,
        reviewsRatings: prefs.reviews_ratings !== false,
        leadsAccess: prefs.leads_access !== false,
        accessMessages: prefs.access_messages !== false,
        huddlesUpdates: prefs.huddles_updates !== false,
        gradeChanges: prefs.grade_changes !== false,
        marketingDigest: prefs.marketing_digest !== false,
        accountPaymentCase: true,
        unsubscribeToken: prefs.unsubscribe_token,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load preferences' });
    }
  }

  public static async updatePreferences(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const prefs = await InAppNotificationService.updatePreferences(userId, req.body || {});
      res.json({
        commentsReplies: prefs.comments_replies !== false,
        reviewsRatings: prefs.reviews_ratings !== false,
        leadsAccess: prefs.leads_access !== false,
        accessMessages: prefs.access_messages !== false,
        huddlesUpdates: prefs.huddles_updates !== false,
        gradeChanges: prefs.grade_changes !== false,
        marketingDigest: prefs.marketing_digest !== false,
        accountPaymentCase: true,
        unsubscribeToken: prefs.unsubscribe_token,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to update preferences' });
    }
  }

  public static async publicUnsubscribe(req: Request, res: Response): Promise<void> {
    const token = String(req.query.token || req.body?.token || '').trim();
    const category = String(req.query.category || req.body?.category || '').trim();
    const result = await InAppNotificationService.unsubscribeByToken(token, category);
    res.status(result.status).json(result);
  }
}
