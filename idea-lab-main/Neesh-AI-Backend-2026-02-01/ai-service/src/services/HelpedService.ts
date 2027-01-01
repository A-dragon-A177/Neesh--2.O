import { supabase } from '../config/supabase';
import { isLocalStoreEnabled } from '../config/featureFlags';
import { NotificationService } from './NotificationService';
import { LocalV19Store } from './LocalV19Store';

export const HELPED_UNDO_WINDOW_MS = 10 * 60 * 1000;

export class HelpedError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'HelpedError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface HelpedTapRpcResponse {
  ok: boolean;
  status: number;
  code?: string;
  message?: string;
  tapId?: string;
  interactionId?: string;
  explorerId?: string;
  explorerUserId?: string;
  explorerEmail?: string;
  assistsCount?: number;
}

export interface HelpedUndoRpcResponse {
  ok: boolean;
  status: number;
  code?: string;
  message?: string;
  tapId?: string;
  interactionId?: string;
  explorerId?: string;
  assistsCount?: number;
}

export interface HelpedTapResult {
  tapId: string;
  interactionId: string;
  explorerId: string;
  assistsCount: number;
}

export interface HelpedUndoResult {
  tapId: string;
  interactionId: string;
  explorerId: string;
  assistsCount: number;
}

export interface HelpedStoreAdapter {
  tapHelped(founderUserId: string, interactionId: string, changeNote?: string): Promise<HelpedTapRpcResponse>;
  undoHelped(founderUserId: string, interactionId: string): Promise<HelpedUndoRpcResponse>;
}

export function normalizeHelpedChangeNote(raw?: string | null): string {
  return String(raw || '').replace(/[\r\n]+/g, ' ').trim();
}

const defaultSupabaseStore: HelpedStoreAdapter = {
  async tapHelped(founderUserId: string, interactionId: string, changeNote?: string): Promise<HelpedTapRpcResponse> {
    const cleanNote = normalizeHelpedChangeNote(changeNote);
    const { data, error } = await supabase.rpc('tap_helped', {
      p_founder_user_id: founderUserId,
      p_interaction_id: interactionId,
      p_change_note: cleanNote,
    });

    const res = data as HelpedTapRpcResponse | null;
    if (error || !res || (!res.ok && res.code === 'INTERACTION_NOT_FOUND')) {
      if (isLocalStoreEnabled()) {
        const localRes = LocalV19Store.tapHelpedLocal(founderUserId, interactionId, cleanNote);
        if (localRes.code !== 'INTERACTION_NOT_FOUND') {
          return localRes;
        }
      }
      if (error) {
        throw new HelpedError(500, 'HELPED_RPC_FAILED', error.message || 'Failed to record Helped tap');
      }
    }

    if (res?.ok && res.explorerUserId) {
      try {
        const { data: userRes } = await supabase.auth.admin.getUserById(res.explorerUserId);
        if (userRes?.user?.email) {
          res.explorerEmail = userRes.user.email;
        }
      } catch {
        // Best-effort email lookup; notification failure never blocks tap
      }
    }
    return res as HelpedTapRpcResponse;
  },

  async undoHelped(founderUserId: string, interactionId: string): Promise<HelpedUndoRpcResponse> {
    const { data, error } = await supabase.rpc('undo_helped', {
      p_founder_user_id: founderUserId,
      p_interaction_id: interactionId,
    });

    const res = data as HelpedUndoRpcResponse | null;
    if (error || !res || (!res.ok && res.code === 'INTERACTION_NOT_FOUND')) {
      if (isLocalStoreEnabled()) {
        const localRes = LocalV19Store.undoHelpedLocal(founderUserId, interactionId);
        if (localRes.code !== 'INTERACTION_NOT_FOUND') {
          return localRes;
        }
      }
      if (error) {
        throw new HelpedError(500, 'HELPED_RPC_FAILED', error.message || 'Failed to undo Helped tap');
      }
    }

    return res as HelpedUndoRpcResponse;
  },
};

export class HelpedService {
  private static store: HelpedStoreAdapter = defaultSupabaseStore;

  /**
   * Allows tests to inject a deterministic transactional store adapter.
   */
  public static setStoreAdapter(adapter: HelpedStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  /**
   * Records a founder's "Helped" tap on an ORGANIC Spark interaction,
   * increments explorer_profiles.assists_count atomically, and dispatches
   * a non-blocking HELPED notification.
   */
  public static async tap(
    founderUserId: string,
    interactionId: string,
    changeNote?: string
  ): Promise<HelpedTapResult> {
    if (!founderUserId || !interactionId) {
      throw new HelpedError(400, 'INVALID_INPUT', 'founderUserId and interactionId are required');
    }

    const cleanNote = normalizeHelpedChangeNote(changeNote);
    if (cleanNote.length < 10 || cleanNote.length > 200) {
      throw new HelpedError(
        400,
        'INVALID_CHANGE_NOTE',
        'Please write a one-line "What I will change" note (10-200 characters).'
      );
    }

    const res = await this.store.tapHelped(founderUserId, interactionId, cleanNote);
    if (!res || !res.ok) {
      throw new HelpedError(
        res?.status || 500,
        res?.code || 'HELPED_FAILED',
        res?.message || 'Unable to record Helped tap'
      );
    }

    const tapResult: HelpedTapResult = {
      tapId: res.tapId!,
      interactionId: res.interactionId || interactionId,
      explorerId: res.explorerId!,
      assistsCount: Number(res.assistsCount ?? 0),
    };

    // Non-blocking HELPED notification (PRD FR-1.3)
    if (res.explorerEmail) {
      NotificationService.send({
        type: 'HELPED',
        recipientEmail: res.explorerEmail,
        data: {
          interactionId: tapResult.interactionId,
          explorerId: tapResult.explorerId,
          assistsCount: tapResult.assistsCount,
        },
      }).catch(() => {});
    }

    return tapResult;
  }

  /**
   * Undoes a founder's "Helped" tap within the 10-minute window and decrements assists_count.
   */
  public static async undo(
    founderUserId: string,
    interactionId: string
  ): Promise<HelpedUndoResult> {
    if (!founderUserId || !interactionId) {
      throw new HelpedError(400, 'INVALID_INPUT', 'founderUserId and interactionId are required');
    }

    const res = await this.store.undoHelped(founderUserId, interactionId);
    if (!res || !res.ok) {
      throw new HelpedError(
        res?.status || 500,
        res?.code || 'HELPED_UNDO_FAILED',
        res?.message || 'Unable to undo Helped tap'
      );
    }

    return {
      tapId: res.tapId!,
      interactionId: res.interactionId || interactionId,
      explorerId: res.explorerId!,
      assistsCount: Number(res.assistsCount ?? 0),
    };
  }
}
