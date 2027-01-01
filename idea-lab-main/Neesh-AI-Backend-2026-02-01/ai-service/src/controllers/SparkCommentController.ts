import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { PublicVisibilityService } from '../services/PublicVisibilityService';
import { InAppNotificationService } from '../services/InAppNotificationService';
import { HuddleError } from '../services/HuddleService';
import { SafetyEnforcementService } from '../services/SafetyEnforcementService';

export interface SparkCommentDTO {
  id: string;
  sparkId: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorUsername: string | null;
  authorAvatarUrl: string | null;
  authorGrade: string | null;
  body: string;
  editedAt: string | null;
  createdAt: string;
  replies: SparkCommentDTO[];
}

// Per-user anti-spam sliding window & duplicate cooldown
const commentBurstMap = new Map<string, number[]>();
const recentBodyMap = new Map<string, { normalized: string; ts: number }>();

const COMMENT_BURST_LIMIT = 20;
const COMMENT_BURST_WINDOW_MS = 60_000;
const DUPLICATE_COOLDOWN_MS = 10_000;

export class SparkCommentController {
  private static checkSpamRateLimit(userId: string, sparkId: string, body: string): { ok: boolean; error?: string } {
    const now = Date.now();
    const normalized = body.trim().toLowerCase().replace(/\s+/g, ' ');
    const dupKey = `${userId}:${sparkId}`;

    const prevBody = recentBodyMap.get(dupKey);
    if (prevBody && prevBody.normalized === normalized && now - prevBody.ts < DUPLICATE_COOLDOWN_MS) {
      return { ok: false, error: 'You already posted that comment recently. Please wait a few seconds before repeating.' };
    }

    const timestamps = (commentBurstMap.get(userId) || []).filter((ts) => now - ts < COMMENT_BURST_WINDOW_MS);
    if (timestamps.length >= COMMENT_BURST_LIMIT) {
      commentBurstMap.set(userId, timestamps);
      return { ok: false, error: 'Too many comments posted in a short time. Please wait a minute.' };
    }

    timestamps.push(now);
    commentBurstMap.set(userId, timestamps);
    recentBodyMap.set(dupKey, { normalized, ts: now });
    return { ok: true };
  }

  private static async resolveOptionalUserId(req: Request): Promise<string | null> {
    if ((req as any).user?.id) return String((req as any).user.id);
    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Bearer ')) {
      try {
        const { data } = await supabase.auth.getUser(authHeader.slice(7).trim());
        return data?.user?.id || null;
      } catch {
        return null;
      }
    }
    return null;
  }

  public static async listCommentsForSpark(sparkId: string, viewerId?: string | null): Promise<SparkCommentDTO[]> {
    const [{ data: rows, error }, hiddenCommentIds, blockedUserIds] = await Promise.all([
      supabase
        .from('spark_comments')
        .select('id, spark_id, parent_id, author_id, body, edited_at, created_at')
        .eq('spark_id', sparkId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true }),
      SafetyEnforcementService.getHiddenTargetIds('COMMENT'),
      SafetyEnforcementService.getBlockedUserIdsFor(viewerId),
    ]);

    if (error || !rows || rows.length === 0) {
      return [];
    }

    const visibleRows = rows.filter(
      (r: any) => !hiddenCommentIds.has(String(r.id)) && !blockedUserIds.has(String(r.author_id))
    );
    if (visibleRows.length === 0) {
      return [];
    }

    const authorIds = Array.from(new Set(visibleRows.map((r: any) => String(r.author_id))));
    const [usersRes, explorerRes] = await Promise.all([
      supabase.from('users').select('id, name, profile_image_url').in('id', authorIds),
      supabase
        .from('explorer_profiles')
        .select('user_id, username, display_name, pioneer_grade, is_banned')
        .in('user_id', authorIds),
    ]);

    const userMap = new Map<string, { name: string | null; avatar: string | null }>();
    for (const u of usersRes.data || []) {
      userMap.set(String(u.id), {
        name: u.name || null,
        avatar: u.profile_image_url || null,
      });
    }

    const explorerMap = new Map<string, { username: string | null; displayName: string | null; grade: string | null; isBanned: boolean }>();
    for (const ep of explorerRes.data || []) {
      explorerMap.set(String(ep.user_id), {
        username: ep.username || null,
        displayName: ep.display_name || null,
        grade: ep.pioneer_grade || null,
        isBanned: Boolean(ep.is_banned),
      });
    }

    const topMap = new Map<string, SparkCommentDTO>();
    const result: SparkCommentDTO[] = [];
    const pendingReplies: any[] = [];

    for (const row of visibleRows as any[]) {
      const uid = String(row.author_id);
      const u = userMap.get(uid);
      const ep = explorerMap.get(uid);
      if (ep?.isBanned) continue;

      const dto: SparkCommentDTO = {
        id: row.id,
        sparkId: row.spark_id,
        parentId: row.parent_id || null,
        authorId: uid,
        authorName: ep?.displayName || u?.name || ep?.username || 'Member',
        authorUsername: ep?.username || null,
        authorAvatarUrl: u?.avatar || null,
        authorGrade: ep?.grade || null,
        body: row.body,
        editedAt: row.edited_at || null,
        createdAt: row.created_at,
        replies: [],
      };

      if (!dto.parentId) {
        topMap.set(dto.id, dto);
        result.push(dto);
      } else {
        pendingReplies.push(dto);
      }
    }

    for (const reply of pendingReplies) {
      const parent = topMap.get(String(reply.parentId));
      if (parent) {
        parent.replies.push(reply);
      }
    }

    return result;
  }

  public static async getComments(req: Request, res: Response): Promise<void> {
    try {
      const sparkId = String(req.params.id || '').trim();
      if (!sparkId) {
        res.status(400).json({ error: 'Spark ID is required' });
        return;
      }

      const { data: spark, error } = await supabase
        .from('sparks')
        .select('id, founder_id')
        .eq('id', sparkId)
        .maybeSingle();

      if (error || !spark) {
        res.status(404).json({ error: 'Spark not found' });
        return;
      }

      const viewerId = await this.resolveOptionalUserId(req);
      if (viewerId !== spark.founder_id && (await PublicVisibilityService.isUserBanned(spark.founder_id))) {
        res.status(404).json({ error: 'Spark not found' });
        return;
      }

      const comments = await this.listCommentsForSpark(sparkId, viewerId);
      const total = comments.reduce((acc, c) => acc + 1 + c.replies.length, 0);
      res.status(200).json({ comments, total });
    } catch (err: any) {
      console.error('[SparkCommentController] getComments error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async createComment(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const sparkId = String(req.params.id || '').trim();
      const body = String(req.body?.body || '').trim();
      const parentId = req.body?.parentId ? String(req.body.parentId).trim() : null;

      if (body.length < 2 || body.length > 1500) {
        res.status(400).json({ error: 'Comment must be between 2 and 1500 characters' });
        return;
      }

      const { data: spark, error: spErr } = await supabase
        .from('sparks')
        .select('id, founder_id')
        .eq('id', sparkId)
        .maybeSingle();

      if (spErr || !spark) {
        res.status(404).json({ error: 'Spark not found' });
        return;
      }
      if (await PublicVisibilityService.isUserBanned(spark.founder_id)) {
        res.status(404).json({ error: 'Spark not found' });
        return;
      }
      await SafetyEnforcementService.assertNotBlocked(userId, spark.founder_id, 'comment on this Spark');

      if (parentId) {
        const { data: parent, error: pErr } = await supabase
          .from('spark_comments')
          .select('id, spark_id, parent_id, author_id, deleted_at')
          .eq('id', parentId)
          .maybeSingle();

        if (pErr || !parent || parent.deleted_at) {
          res.status(404).json({ error: 'Parent comment not found' });
          return;
        }
        if (parent.author_id) {
          await SafetyEnforcementService.assertNotBlocked(userId, parent.author_id, 'reply to this comment');
        }
        if (parent.spark_id !== sparkId) {
          res.status(400).json({ error: 'Reply must belong to the same Spark' });
          return;
        }
        if (parent.parent_id !== null) {
          res.status(400).json({ error: 'Replies are limited to one level deep' });
          return;
        }
      }

      const spamCheck = this.checkSpamRateLimit(userId, sparkId, body);
      if (!spamCheck.ok) {
        res.status(429).json({ error: spamCheck.error });
        return;
      }

      const { data: inserted, error: insErr } = await supabase
        .from('spark_comments')
        .insert({
          spark_id: sparkId,
          parent_id: parentId,
          author_id: userId,
          body,
        })
        .select('id, spark_id, parent_id, author_id, body, edited_at, created_at')
        .single();

      if (insErr || !inserted) {
        res.status(400).json({ error: insErr?.message || 'Failed to save comment' });
        return;
      }

      const [uRes, epRes] = await Promise.all([
        supabase.from('users').select('name, profile_image_url').eq('id', userId).maybeSingle(),
        supabase.from('explorer_profiles').select('username, display_name, pioneer_grade').eq('user_id', userId).maybeSingle(),
      ]);

      const dto: SparkCommentDTO = {
        id: inserted.id,
        sparkId: inserted.spark_id,
        parentId: inserted.parent_id || null,
        authorId: inserted.author_id,
        authorName: epRes.data?.display_name || uRes.data?.name || epRes.data?.username || 'Member',
        authorUsername: epRes.data?.username || null,
        authorAvatarUrl: uRes.data?.profile_image_url || null,
        authorGrade: epRes.data?.pioneer_grade || null,
        body: inserted.body,
        editedAt: inserted.edited_at || null,
        createdAt: inserted.created_at,
        replies: [],
      };

      const recipientIds = new Set<string>();
      if (spark.founder_id && spark.founder_id !== userId) {
        recipientIds.add(String(spark.founder_id));
      }
      if (parentId) {
        const { data: pRow } = await supabase.from('spark_comments').select('author_id').eq('id', parentId).maybeSingle();
        if (pRow?.author_id && pRow.author_id !== userId) {
          recipientIds.add(String(pRow.author_id));
        }
      }
      for (const recId of recipientIds) {
        await InAppNotificationService.notify({
          userId: recId,
          kind: parentId ? 'COMMENT_REPLY' : 'COMMENT_ADDED',
          title: `${dto.authorName} ${parentId ? 'replied to your comment' : 'commented on your Spark'}`,
          body: body.slice(0, 120),
          link: `/spark/${sparkId}`,
          dedupKey: `comment_${inserted.id}_${recId}`,
        });
      }

      res.status(201).json({ comment: dto });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[SparkCommentController] createComment error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async updateComment(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const sparkId = String(req.params.id || '').trim();
      const commentId = String(req.params.commentId || '').trim();
      const body = String(req.body?.body || '').trim();

      if (body.length < 2 || body.length > 1500) {
        res.status(400).json({ error: 'Comment must be between 2 and 1500 characters' });
        return;
      }

      const { data: existing, error } = await supabase
        .from('spark_comments')
        .select('id, spark_id, author_id, deleted_at')
        .eq('id', commentId)
        .eq('spark_id', sparkId)
        .maybeSingle();

      if (error || !existing || existing.deleted_at) {
        res.status(404).json({ error: 'Comment not found' });
        return;
      }

      if (existing.author_id !== userId) {
        res.status(403).json({ error: 'Only the comment author can edit this comment' });
        return;
      }

      const { data: updated, error: updErr } = await supabase
        .from('spark_comments')
        .update({ body, edited_at: new Date().toISOString() })
        .eq('id', commentId)
        .select('id, spark_id, parent_id, author_id, body, edited_at, created_at')
        .single();

      if (updErr || !updated) {
        res.status(500).json({ error: updErr?.message || 'Failed to update comment' });
        return;
      }

      res.status(200).json({
        comment: {
          id: updated.id,
          sparkId: updated.spark_id,
          parentId: updated.parent_id || null,
          authorId: updated.author_id,
          body: updated.body,
          editedAt: updated.edited_at,
          createdAt: updated.created_at,
        },
      });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[SparkCommentController] updateComment error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async deleteComment(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      const role = (req as any).user?.role;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const sparkId = String(req.params.id || '').trim();
      const commentId = String(req.params.commentId || '').trim();

      const { data: existing, error } = await supabase
        .from('spark_comments')
        .select('id, spark_id, author_id, parent_id, deleted_at')
        .eq('id', commentId)
        .eq('spark_id', sparkId)
        .maybeSingle();

      if (error || !existing || existing.deleted_at) {
        res.status(404).json({ error: 'Comment not found' });
        return;
      }

      if (existing.author_id !== userId && role !== 'ADMIN') {
        res.status(403).json({ error: 'Only the comment author can delete this comment' });
        return;
      }

      const nowIso = new Date().toISOString();
      const { error: delErr } = await supabase
        .from('spark_comments')
        .update({ deleted_at: nowIso })
        .eq('id', commentId);

      if (delErr) {
        res.status(500).json({ error: delErr.message || 'Failed to delete comment' });
        return;
      }

      // Soft-delete direct replies when a parent comment is deleted so no orphan replies remain
      if (existing.parent_id === null) {
        await supabase
          .from('spark_comments')
          .update({ deleted_at: nowIso })
          .eq('parent_id', commentId)
          .is('deleted_at', null);
      }

      res.status(200).json({ success: true });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[SparkCommentController] deleteComment error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}
