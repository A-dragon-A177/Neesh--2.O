import { supabase } from '../config/supabase';
import { isHuddlesEnabled, isLocalStoreEnabled } from '../config/featureFlags';
import {
  NOTE_AUTO_ACCEPT_HOURS,
  NOTE_UNLOCK_MIN_MESSAGES,
} from '../constants/huddlePricing';
import { HuddleError, HuddleRow, HuddleService } from './HuddleService';
import { LocalHuddleStore, isSchemaCacheMissingError } from './LocalHuddleStore';
import { NotificationService } from './NotificationService';
import { StreakService } from './StreakService';

export interface HuddleMessageRow {
  id: string;
  huddle_id: string;
  sender_id: string;
  body: string;
  counted: boolean;
  created_at: string;
}

export interface SendMessageResult {
  message: HuddleMessageRow;
  founderMsgCount: number;
  explorerMsgCount: number;
  noteUnlocked: boolean;
}

export interface ClosingNoteInput {
  found?: string;
  nextSteps?: string;
  resource?: string | null;
}

export interface HuddleChatStoreAdapter {
  sendMessageTransactional(params: {
    huddleId: string;
    senderId: string;
    body: string;
    now: Date;
  }): Promise<{
    ok: boolean;
    status: number;
    code?: string;
    messageText?: string;
    senderRole?: 'FOUNDER' | 'EXPLORER';
    founderMsgCount?: number;
    explorerMsgCount?: number;
    prevFounderMsgCount?: number;
    prevExplorerMsgCount?: number;
    messageRow?: HuddleMessageRow;
  }>;
  listMessages(params: {
    huddleId: string;
    before?: string;
    limit: number;
  }): Promise<HuddleMessageRow[]>;
}

const defaultSupabaseStore: HuddleChatStoreAdapter = {
  async sendMessageTransactional({ huddleId, senderId, body, now }) {
    const { data, error } = await supabase.rpc('send_huddle_message', {
      p_huddle_id: huddleId,
      p_sender_id: senderId,
      p_body: body,
      p_now: now.toISOString(),
    });

    if (error) {
      if (isLocalStoreEnabled() && (isSchemaCacheMissingError(error) || LocalHuddleStore.getHuddleById(huddleId))) {
        return LocalHuddleStore.sendMessageTransactional({ huddleId, senderId, body, now });
      }
      throw new HuddleError(500, 'DB_RPC_ERROR', error.message);
    }

    const res: any = data || {};
    if (!res.ok && res.code === 'NOT_FOUND' && isLocalStoreEnabled() && LocalHuddleStore.getHuddleById(huddleId)) {
      return LocalHuddleStore.sendMessageTransactional({ huddleId, senderId, body, now });
    }
    return {
      ok: Boolean(res.ok),
      status: Number(res.status || 500),
      code: res.code,
      messageText: res.message && typeof res.message === 'string' ? res.message : undefined,
      senderRole: res.senderRole,
      founderMsgCount: res.founderMsgCount,
      explorerMsgCount: res.explorerMsgCount,
      prevFounderMsgCount: res.prevFounderMsgCount,
      prevExplorerMsgCount: res.prevExplorerMsgCount,
      messageRow: res.message && typeof res.message === 'object' ? (res.message as HuddleMessageRow) : undefined,
    };
  },

  async listMessages({ huddleId, before, limit }) {
    let query = supabase
      .from('huddle_messages')
      .select('id, huddle_id, sender_id, body, counted, created_at')
      .eq('huddle_id', huddleId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (before) {
      query = query.lt('created_at', before);
    }

    const { data, error } = await query;
    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.listMessages(huddleId, before, limit) as HuddleMessageRow[];
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    const dbMsgs = ((data || []) as HuddleMessageRow[]).reverse();
    if (dbMsgs.length === 0 && isLocalStoreEnabled() && LocalHuddleStore.getHuddleById(huddleId)) {
      return LocalHuddleStore.listMessages(huddleId, before, limit) as HuddleMessageRow[];
    }
    return dbMsgs;
  },
};

export function isClosingNoteUnlocked(huddle: HuddleRow): boolean {
  if (huddle.state === 'OPEN') {
    return (
      huddle.founder_msg_count >= NOTE_UNLOCK_MIN_MESSAGES &&
      huddle.explorer_msg_count >= NOTE_UNLOCK_MIN_MESSAGES
    );
  }
  if (huddle.state === 'CLOSED_AWAITING_NOTE') {
    return huddle.explorer_msg_count >= NOTE_UNLOCK_MIN_MESSAGES;
  }
  return false;
}

export class HuddleChatService {
  private static store: HuddleChatStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: HuddleChatStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  /**
   * POST /api/huddles/:id/messages
   */
  public static async sendMessage(
    huddleId: string,
    senderUserId: string,
    body: string,
    now: Date = new Date()
  ): Promise<SendMessageResult> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    if (typeof body !== 'string') {
      throw new HuddleError(400, 'INVALID_MESSAGE', 'body must be a string');
    }
    const trimmed = body.trim();
    if (trimmed.length < 1 || body.length > 2000) {
      throw new HuddleError(
        400,
        'INVALID_MESSAGE',
        'Message body must be between 1 and 2000 characters'
      );
    }

    const res = await this.store.sendMessageTransactional({
      huddleId,
      senderId: senderUserId,
      body,
      now,
    });

    if (!res.ok || !res.messageRow) {
      throw new HuddleError(
        res.status || 500,
        res.code || 'SEND_MESSAGE_FAILED',
        res.messageText || 'Unable to send message'
      );
    }

    const founderMsgCount = Number(res.founderMsgCount ?? 0);
    const explorerMsgCount = Number(res.explorerMsgCount ?? 0);
    const prevFounder = Number(res.prevFounderMsgCount ?? 0);
    const prevExplorer = Number(res.prevExplorerMsgCount ?? 0);

    const wasUnlocked =
      prevFounder >= NOTE_UNLOCK_MIN_MESSAGES && prevExplorer >= NOTE_UNLOCK_MIN_MESSAGES;
    const noteUnlocked =
      founderMsgCount >= NOTE_UNLOCK_MIN_MESSAGES && explorerMsgCount >= NOTE_UNLOCK_MIN_MESSAGES;

    const participant = await HuddleService.getForParticipant(huddleId, senderUserId).catch(() => null);
    if (participant?.role === 'EXPLORER' && participant.huddle?.explorer_id) {
      await StreakService.recordServerAction(
        participant.huddle.explorer_id,
        'HUDDLE_MESSAGE',
        now
      );
    }

    if (!wasUnlocked && noteUnlocked) {
      const expEmail = participant?.huddle
        ? (await HuddleService.resolveParticipantEmails(participant.huddle)).explorerEmail
        : undefined;
      if (expEmail) {
        NotificationService.send({
          type: 'NOTE_UNLOCKED',
          recipientEmail: expEmail,
          data: { huddleId },
        }).catch(() => {});
      }
    }

    return {
      message: res.messageRow,
      founderMsgCount,
      explorerMsgCount,
      noteUnlocked,
    };
  }

  /**
   * GET /api/huddles/:id/messages?before=&limit=
   */
  public static async listMessages(
    huddleId: string,
    callerUserId: string,
    options?: { before?: string; limit?: number }
  ): Promise<{
    messages: HuddleMessageRow[];
    founderMsgCount: number;
    explorerMsgCount: number;
    noteUnlocked: boolean;
  }> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle } = await HuddleService.getForParticipant(huddleId, callerUserId);
    const rawLimit = Number(options?.limit || 50);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 50;

    if (options?.before && isNaN(new Date(options.before).getTime())) {
      throw new HuddleError(400, 'INVALID_CURSOR', 'before must be a valid ISO timestamp');
    }

    const messages = await this.store.listMessages({
      huddleId,
      before: options?.before,
      limit,
    });

    // FIX 4: Redact upheld-hidden CHAT messages inside Huddle chats too
    const { SafetyEnforcementService } = await import('./SafetyEnforcementService');
    const hiddenIds = await SafetyEnforcementService.getHiddenTargetIds('CHAT');
    const safeMessages = messages.map((m) =>
      hiddenIds.has(String(m.id))
        ? { ...m, body: '[Message hidden by moderation]' }
        : m
    );

    return {
      messages: safeMessages,
      founderMsgCount: huddle.founder_msg_count,
      explorerMsgCount: huddle.explorer_msg_count,
      noteUnlocked: isClosingNoteUnlocked(huddle),
    };
  }

  /**
   * POST /api/huddles/:id/note (EXPLORER)
   */
  public static async submitNote(
    huddleId: string,
    callerUserId: string,
    input: ClosingNoteInput,
    now: Date = new Date()
  ): Promise<HuddleRow> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (role !== 'EXPLORER') {
      throw new HuddleError(403, 'ONLY_EXPLORER_CAN_SUBMIT_NOTE', 'Only the Explorer can submit the closing note');
    }

    if (huddle.state !== 'OPEN' && huddle.state !== 'CLOSED_AWAITING_NOTE') {
      throw new HuddleError(
        409,
        'INVALID_STATE',
        `Cannot submit closing note in state '${huddle.state}'`
      );
    }

    if (huddle.state === 'OPEN' && huddle.closes_at && now >= new Date(huddle.closes_at)) {
      throw new HuddleError(
        409,
        'CHAT_WINDOW_ELAPSED',
        'Chat close time has passed; await timer transition or retry momentarily'
      );
    }

    if (
      huddle.state === 'CLOSED_AWAITING_NOTE' &&
      huddle.note_deadline_at &&
      now > new Date(huddle.note_deadline_at)
    ) {
      throw new HuddleError(409, 'NOTE_DEADLINE_EXPIRED', 'Closing note submission deadline has passed');
    }

    if (!isClosingNoteUnlocked(huddle)) {
      throw new HuddleError(
        409,
        'NOTE_NOT_UNLOCKED',
        huddle.state === 'OPEN'
          ? `Closing note unlocks once both participants send at least ${NOTE_UNLOCK_MIN_MESSAGES} counted messages`
          : `Closing note requires at least ${NOTE_UNLOCK_MIN_MESSAGES} Explorer counted messages`
      );
    }

    const found = (input?.found || '').trim();
    const nextSteps = (input?.nextSteps || '').trim();
    const resource = input?.resource ? input.resource.trim() : null;

    if (!found || found.length > 300) {
      throw new HuddleError(400, 'INVALID_NOTE_FOUND', 'found is required (1 to 300 characters)');
    }
    if (!nextSteps || nextSteps.length > 300) {
      throw new HuddleError(400, 'INVALID_NOTE_NEXT_STEPS', 'nextSteps is required (1 to 300 characters)');
    }
    if (resource && resource.length > 200) {
      throw new HuddleError(400, 'INVALID_NOTE_RESOURCE', 'resource must be <= 200 characters');
    }

    const nowIso = now.toISOString();
    const autoAcceptAt = new Date(now.getTime() + NOTE_AUTO_ACCEPT_HOURS * 60 * 60 * 1000).toISOString();

    const updated = await HuddleService.transition(
      huddleId,
      'NOTE_SUBMITTED',
      'EXPLORER',
      {
        note_found: found,
        note_next_steps: nextSteps,
        note_resource: resource || null,
        note_submitted_at: nowIso,
        note_auto_accept_at: autoAcceptAt,
        // Submitted early while OPEN -> close chat now
        ...(huddle.state === 'OPEN' ? { closes_at: nowIso } : {}),
      },
      { submittedEarly: huddle.state === 'OPEN', noteAutoAcceptAt: autoAcceptAt }
    );

    const founderEmail = await HuddleService.resolveUserEmail(huddle.founder_id);
    if (founderEmail) {
      NotificationService.send({
        type: 'NOTE_SUBMITTED',
        recipientEmail: founderEmail,
        data: { huddleId, autoAcceptAt },
      }).catch(() => {});
    }

    return updated;
  }

  /**
   * POST /api/huddles/:id/note/accept (FOUNDER) -> COMPLETED (+ triggers registered T10 hooks).
   */
  public static async acceptNote(
    huddleId: string,
    callerUserId: string,
    now: Date = new Date()
  ): Promise<HuddleRow> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (role !== 'FOUNDER') {
      throw new HuddleError(403, 'ONLY_FOUNDER_CAN_ACCEPT', 'Only the founder can accept the closing note');
    }
    if (huddle.state !== 'NOTE_SUBMITTED') {
      throw new HuddleError(
        409,
        'INVALID_STATE',
        `Cannot accept closing note in state '${huddle.state}' (must be NOTE_SUBMITTED)`
      );
    }

    const updated = await HuddleService.transition(
      huddleId,
      'COMPLETED',
      'FOUNDER',
      { completed_at: now.toISOString() },
      { acceptedByFounder: true }
    );

    const { explorerEmail } = await HuddleService.resolveParticipantEmails(huddle);
    if (explorerEmail) {
      NotificationService.send({
        type: 'HUDDLE_COMPLETED',
        recipientEmail: explorerEmail,
        data: { huddleId },
      }).catch(() => {});
    }

    return updated;
  }

  /**
   * POST /api/huddles/:id/note/reject (FOUNDER) -> DISPUTED (reason 20-500 chars required).
   */
  public static async rejectNote(
    huddleId: string,
    callerUserId: string,
    input: { reason?: string }
  ): Promise<HuddleRow> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, callerUserId);
    if (role !== 'FOUNDER') {
      throw new HuddleError(403, 'ONLY_FOUNDER_CAN_REJECT', 'Only the founder can reject the closing note');
    }
    if (huddle.state !== 'NOTE_SUBMITTED') {
      throw new HuddleError(
        409,
        'INVALID_STATE',
        `Cannot reject closing note in state '${huddle.state}' (must be NOTE_SUBMITTED)`
      );
    }

    const reason = (input?.reason || '').trim();
    if (reason.length < 20 || reason.length > 500) {
      throw new HuddleError(
        400,
        'INVALID_REJECT_REASON',
        'Rejection reason must be between 20 and 500 characters'
      );
    }

    return HuddleService.transition(
      huddleId,
      'DISPUTED',
      'FOUNDER',
      {
        reject_reason: reason,
        ever_disputed: true,
      },
      { rejectReasonLength: reason.length }
    );
  }
}
