import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { InAppNotificationService } from '../services/InAppNotificationService';
import { NotificationService } from '../services/NotificationService';
import { HuddleError } from '../services/HuddleService';
import { SafetyEnforcementService } from '../services/SafetyEnforcementService';

export class AccessChatController {
  /**
   * Idempotently ensures an OPEN private 1:1 chat exists for an ACCEPTED access request.
   * Completely independent from Huddles (never touches direct_requests or grades).
   */
  public static async ensureChatForAcceptedMember(member: any, project: any): Promise<string | null> {
    if (!member?.id || !member?.requester_user_id || !project?.id || !project?.owner_id) {
      return null;
    }

    const { data: existing } = await supabase
      .from('access_chats')
      .select('id')
      .eq('audience_member_id', member.id)
      .maybeSingle();

    if (existing?.id) return existing.id;

    const { data: inserted, error } = await supabase
      .from('access_chats')
      .upsert(
        {
          audience_member_id: member.id,
          project_id: project.id,
          founder_id: project.owner_id,
          explorer_user_id: member.requester_user_id,
          status: 'OPEN',
        },
        { onConflict: 'audience_member_id' }
      )
      .select('id')
      .single();

    if (error || !inserted) {
      console.warn('[AccessChatController] ensureChatForAcceptedMember warning:', error?.message);
      return null;
    }
    return inserted.id;
  }

  public static async listChats(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { data: chats, error } = await supabase
        .from('access_chats')
        .select('id, audience_member_id, project_id, founder_id, explorer_user_id, status, closed_by, blocked_by, closed_at, created_at, updated_at')
        .or(`founder_id.eq.${userId},explorer_user_id.eq.${userId}`)
        .order('updated_at', { ascending: false });

      if (error) {
        res.status(500).json({ error: error.message || 'Failed to load access chats' });
        return;
      }

      const list = chats || [];
      if (list.length === 0) {
        res.json({ chats: [] });
        return;
      }

      const projectIds = Array.from(new Set(list.map((c: any) => c.project_id)));
      const counterpartyIds = Array.from(
        new Set(list.map((c: any) => (c.founder_id === userId ? c.explorer_user_id : c.founder_id)))
      );

      const [{ data: projRows }, { data: userRows }, { data: expRows }] = await Promise.all([
        supabase.from('projects').select('id, title, slug').in('id', projectIds),
        supabase.from('users').select('id, name, profile_image_url').in('id', counterpartyIds),
        supabase.from('explorer_profiles').select('user_id, display_name, username').in('user_id', counterpartyIds),
      ]);

      const projMap = new Map<string, any>((projRows || []).map((p: any) => [p.id, p]));
      const userMap = new Map<string, any>((userRows || []).map((u: any) => [u.id, u]));
      const expMap = new Map<string, any>((expRows || []).map((e: any) => [e.user_id, e]));

      const enriched = list.map((c: any) => {
        const otherId = c.founder_id === userId ? c.explorer_user_id : c.founder_id;
        const proj = projMap.get(c.project_id);
        const u = userMap.get(otherId);
        const ep = expMap.get(otherId);
        return {
          id: c.id,
          projectId: c.project_id,
          projectTitle: proj?.title || 'Spotlight',
          projectSlug: proj?.slug || null,
          role: c.founder_id === userId ? 'FOUNDER' : 'EXPLORER',
          counterpartyId: otherId,
          counterpartyName: ep?.display_name || u?.name || ep?.username || 'Neesh Member',
          counterpartyAvatarUrl: u?.profile_image_url || null,
          status: c.status,
          createdAt: c.created_at,
          updatedAt: c.updated_at,
        };
      });

      res.json({ chats: enriched });
    } catch (err: any) {
      console.error('[AccessChatController] listChats error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  private static async loadAuthorizedChat(chatId: string, userId: string) {
    const { data: chat, error } = await supabase
      .from('access_chats')
      .select('*')
      .eq('id', chatId)
      .maybeSingle();

    if (error || !chat) {
      return { errorStatus: 404, errorMsg: 'Chat not found', chat: null };
    }
    if (chat.founder_id !== userId && chat.explorer_user_id !== userId) {
      return { errorStatus: 403, errorMsg: 'Only chat participants can view this conversation', chat: null };
    }
    return { errorStatus: 0, errorMsg: '', chat };
  }

  public static async getChat(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const chatId = String(req.params.chatId || '').trim();
      const authz = await this.loadAuthorizedChat(chatId, userId);
      if (!authz.chat) {
        res.status(authz.errorStatus).json({ error: authz.errorMsg });
        return;
      }

      const chat = authz.chat;
      const [{ data: msgs }, { data: proj }, { data: users }, { data: exps }] = await Promise.all([
        supabase
          .from('access_chat_messages')
          .select('id, chat_id, sender_id, body, created_at')
          .eq('chat_id', chatId)
          .order('created_at', { ascending: true }),
        supabase.from('projects').select('id, title, slug').eq('id', chat.project_id).maybeSingle(),
        supabase.from('users').select('id, name, profile_image_url').in('id', [chat.founder_id, chat.explorer_user_id]),
        supabase
          .from('explorer_profiles')
          .select('user_id, display_name, username')
          .in('user_id', [chat.founder_id, chat.explorer_user_id]),
      ]);

      const uMap = new Map<string, any>((users || []).map((u: any) => [u.id, u]));
      const eMap = new Map<string, any>((exps || []).map((e: any) => [e.user_id, e]));
      const nameOf = (uid: string) =>
        eMap.get(uid)?.display_name || uMap.get(uid)?.name || eMap.get(uid)?.username || 'Neesh Member';

      const hiddenChatMsgIds = await SafetyEnforcementService.getHiddenTargetIds('CHAT');
      res.json({
        chat: {
          id: chat.id,
          projectId: chat.project_id,
          projectTitle: proj?.title || 'Spotlight',
          projectSlug: proj?.slug || null,
          founderId: chat.founder_id,
          explorerUserId: chat.explorer_user_id,
          founderName: nameOf(chat.founder_id),
          explorerName: nameOf(chat.explorer_user_id),
          status: chat.status,
          closedBy: chat.closed_by || null,
          blockedBy: chat.blocked_by || null,
          createdAt: chat.created_at,
          updatedAt: chat.updated_at,
        },
        messages: (msgs || []).map((m: any) => {
          const isHidden = hiddenChatMsgIds.has(String(m.id));
          return {
            id: m.id,
            chatId: m.chat_id,
            senderId: m.sender_id,
            senderName: nameOf(m.sender_id),
            body: isHidden ? '[Message hidden by moderation]' : m.body,
            hidden: isHidden,
            createdAt: m.created_at,
          };
        }),
      });
    } catch (err: any) {
      console.error('[AccessChatController] getChat error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async sendMessage(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const chatId = String(req.params.chatId || '').trim();
      const body = String(req.body?.body || '').trim();
      if (!body || body.length > 2000) {
        res.status(400).json({ error: 'Message must be between 1 and 2000 characters' });
        return;
      }

      const authz = await this.loadAuthorizedChat(chatId, userId);
      if (!authz.chat) {
        res.status(authz.errorStatus).json({ error: authz.errorMsg });
        return;
      }

      const chat = authz.chat;
      if (chat.status !== 'OPEN') {
        res.status(409).json({ error: `This chat is ${chat.status.toLowerCase()} and no longer accepts messages.` });
        return;
      }
      const otherParticipantId = chat.founder_id === userId ? chat.explorer_user_id : chat.founder_id;
      await SafetyEnforcementService.assertNotBlocked(userId, otherParticipantId, 'send messages to this user');

      const { data: msg, error: insErr } = await supabase
        .from('access_chat_messages')
        .insert({ chat_id: chatId, sender_id: userId, body })
        .select('id, chat_id, sender_id, body, created_at')
        .single();

      if (insErr || !msg) {
        res.status(500).json({ error: insErr?.message || 'Failed to send message' });
        return;
      }

      await supabase
        .from('access_chats')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', chatId);

      const recipientId = chat.founder_id === userId ? chat.explorer_user_id : chat.founder_id;
      const [{ data: senderUser }, { data: recipientUser }, { data: proj }] = await Promise.all([
        supabase.from('users').select('name').eq('id', userId).maybeSingle(),
        supabase.from('users').select('email').eq('id', recipientId).maybeSingle(),
        supabase.from('projects').select('title').eq('id', chat.project_id).maybeSingle(),
      ]);

      const senderName = senderUser?.name || 'Neesh Member';
      await InAppNotificationService.notify({
        userId: recipientId,
        kind: 'ACCESS_CHAT_MESSAGE',
        title: `New message from ${senderName}`,
        body: `${proj?.title ? `${proj.title}: ` : ''}${body.slice(0, 120)}`,
        link: chat.founder_id === recipientId ? `/project/${chat.project_id}` : '/dashboard/explorer',
        dedupKey: `access_msg_${msg.id}`,
      });

      if (recipientUser?.email) {
        await NotificationService.send({
          userId: recipientId,
          recipientEmail: recipientUser.email,
          type: 'ACCESS_CHAT_MESSAGE',
          data: {
            projectId: chat.project_id,
            projectTitle: proj?.title || 'Spotlight',
            senderName,
          },
        });
      }

      res.status(201).json({
        message: {
          id: msg.id,
          chatId: msg.chat_id,
          senderId: msg.sender_id,
          senderName,
          body: msg.body,
          createdAt: msg.created_at,
        },
      });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[AccessChatController] sendMessage error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  public static async closeOrBlockChat(req: Request, res: Response, mode: 'CLOSED' | 'BLOCKED'): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const chatId = String(req.params.chatId || '').trim();
      const authz = await this.loadAuthorizedChat(chatId, userId);
      if (!authz.chat) {
        res.status(authz.errorStatus).json({ error: authz.errorMsg });
        return;
      }

      const nowIso = new Date().toISOString();
      const patch: Record<string, any> = {
        status: mode,
        closed_at: nowIso,
        updated_at: nowIso,
        ...(mode === 'BLOCKED' ? { blocked_by: userId } : { closed_by: userId }),
      };

      const { data: updated, error } = await supabase
        .from('access_chats')
        .update(patch)
        .eq('id', chatId)
        .select('*')
        .single();

      if (error || !updated) {
        res.status(500).json({ error: error?.message || 'Failed to update chat status' });
        return;
      }

      res.json({
        chat: {
          id: updated.id,
          status: updated.status,
          closedBy: updated.closed_by,
          blockedBy: updated.blocked_by,
          closedAt: updated.closed_at,
        },
      });
    } catch (err: any) {
      console.error('[AccessChatController] closeOrBlockChat error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}
