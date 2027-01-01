import { supabase } from '../config/supabase';
import { isLocalStoreEnabled } from '../config/featureFlags';
import { LocalHuddleStore, isSchemaCacheMissingError } from './LocalHuddleStore';

export type HuddleState =
  | 'NEGOTIATING'
  | 'AGREED'
  | 'SCHEDULED'
  | 'OPEN'
  | 'CLOSED_AWAITING_NOTE'
  | 'NOTE_SUBMITTED'
  | 'DISPUTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'REFUNDED'
  | 'NOT_COMPLETED';

export type HuddleActor = 'FOUNDER' | 'EXPLORER' | 'SYSTEM' | 'ADMIN' | 'WEBHOOK';

export const TERMINAL_HUDDLE_STATES: readonly HuddleState[] = [
  'DECLINED',
  'EXPIRED',
  'CANCELLED',
  'COMPLETED',
  'REFUNDED',
  'NOT_COMPLETED',
] as const;

export const ACTIVE_HUDDLE_STATES: readonly HuddleState[] = [
  'NEGOTIATING',
  'AGREED',
  'SCHEDULED',
  'OPEN',
  'CLOSED_AWAITING_NOTE',
  'NOTE_SUBMITTED',
  'DISPUTED',
] as const;

/**
 * Exact state transition map from PRD §10.
 */
export const ALLOWED_TRANSITIONS: Record<HuddleState, readonly HuddleState[]> = {
  NEGOTIATING: ['AGREED', 'DECLINED', 'EXPIRED'],
  AGREED: ['SCHEDULED', 'OPEN', 'CANCELLED', 'REFUNDED'],
  SCHEDULED: ['OPEN', 'REFUNDED'],
  OPEN: ['CLOSED_AWAITING_NOTE', 'NOTE_SUBMITTED', 'REFUNDED', 'NOT_COMPLETED'],
  CLOSED_AWAITING_NOTE: ['NOTE_SUBMITTED', 'REFUNDED', 'NOT_COMPLETED'],
  NOTE_SUBMITTED: ['COMPLETED', 'DISPUTED'],
  DISPUTED: ['COMPLETED', 'REFUNDED', 'NOT_COMPLETED'],
  DECLINED: [],
  EXPIRED: [],
  CANCELLED: ['REFUNDED'],
  COMPLETED: [],
  REFUNDED: [],
  NOT_COMPLETED: [],
};

export class HuddleError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, any>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, any>
  ) {
    super(message);
    this.name = 'HuddleError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface HuddleRow {
  id: string;
  kind: 'HUDDLE' | 'LEGACY';
  founder_id: string;
  explorer_id: string;
  spark_id: string | null;
  source_interaction_id: string | null;
  domain_id: string | null;
  message: string;
  fee_paise: number | string;
  is_free: boolean;
  agreed_price_paise: number | string | null;
  agreed_duration_minutes: number | null;
  starts_at: string | null;
  closes_at: string | null;
  pay_by: string | null;
  paid_at: string | null;
  hold_expires_at?: string | null;
  hold_expiry_alerted_at?: string | null;
  cashfree_order_id?: string | null;
  founder_msg_count: number;
  explorer_msg_count: number;
  note_found?: string | null;
  note_next_steps?: string | null;
  note_resource?: string | null;
  note_deadline_at?: string | null;
  note_submitted_at?: string | null;
  note_auto_accept_at?: string | null;
  reject_reason?: string | null;
  ever_disputed?: boolean;
  resolution?: string | null;
  resolved_by?: string | null;
  resolved_at?: string | null;
  founder_fee_paise?: number | string;
  gst_on_fee_paise?: number | string;
  explorer_commission_paise?: number | string;
  tds_paise?: number | string;
  tcs_paise?: number | string;
  split_status?: string | null;
  counts_toward_record?: boolean;
  review_rating?: number | null;
  review_text?: string | null;
  state: HuddleState;
  version: number;
  created_at?: string;
  accepted_at?: string | null;
  declined_at?: string | null;
  completed_at?: string | null;
  expires_at?: string | null;
}

export interface HuddleEventRecord {
  id?: string;
  huddle_id: string;
  from_state: HuddleState | null;
  to_state: HuddleState;
  actor: HuddleActor;
  meta: Record<string, any>;
  created_at?: string;
}

export interface HuddleParticipantView {
  huddle: HuddleRow;
  role: 'FOUNDER' | 'EXPLORER';
  explorerUserId: string;
}

export type HuddleTransitionHook = (params: {
  huddle: HuddleRow;
  fromState: HuddleState;
  toState: HuddleState;
  actor: HuddleActor;
  meta: Record<string, any>;
}) => Promise<void> | void;

export interface HuddleStateStoreAdapter {
  getHuddleById(huddleId: string): Promise<HuddleRow | null>;
  compareAndSwapState(params: {
    huddleId: string;
    fromState: HuddleState;
    toState: HuddleState;
    expectedVersion: number;
    patch: Partial<HuddleRow>;
  }): Promise<HuddleRow | null>;
  insertEvent(event: HuddleEventRecord): Promise<void>;
  getExplorerUserId(explorerId: string): Promise<string | null>;
  getUserEmail?(userId: string): Promise<string | null>;
}

const defaultSupabaseStore: HuddleStateStoreAdapter = {
  async getHuddleById(huddleId: string): Promise<HuddleRow | null> {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE')
      .maybeSingle();

    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.getHuddleById(huddleId) as HuddleRow | null;
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return (data as HuddleRow | null) || (isLocalStoreEnabled() ? (LocalHuddleStore.getHuddleById(huddleId) as HuddleRow | null) : null);
  },

  async compareAndSwapState({
    huddleId,
    fromState,
    toState,
    expectedVersion,
    patch,
  }): Promise<HuddleRow | null> {
    const updatePayload: Record<string, any> = {
      ...patch,
      state: toState,
      version: expectedVersion + 1,
    };

    const { data, error } = await supabase
      .from('direct_requests')
      .update(updatePayload)
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE')
      .eq('state', fromState)
      .eq('version', expectedVersion)
      .select('*')
      .maybeSingle();

    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.compareAndSwapState({
          huddleId,
          fromState,
          toState,
          expectedVersion,
          patch,
        }) as HuddleRow | null;
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return (
      (data as HuddleRow | null) ||
      (isLocalStoreEnabled()
        ? (LocalHuddleStore.compareAndSwapState({
            huddleId,
            fromState,
            toState,
            expectedVersion,
            patch,
          }) as HuddleRow | null)
        : null)
    );
  },

  async insertEvent(event: HuddleEventRecord): Promise<void> {
    const { error } = await supabase.from('huddle_events').insert({
      huddle_id: event.huddle_id,
      from_state: event.from_state,
      to_state: event.to_state,
      actor: event.actor,
      meta: event.meta || {},
    });

    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        LocalHuddleStore.insertEvent(event);
        return;
      }
      throw new HuddleError(500, 'DB_EVENT_ERROR', error.message);
    }
  },

  async getExplorerUserId(explorerId: string): Promise<string | null> {
    const { data, error } = await supabase
      .from('explorer_profiles')
      .select('user_id')
      .eq('id', explorerId)
      .maybeSingle();

    if (error) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(error)) {
        return LocalHuddleStore.getExplorerUserId(explorerId);
      }
      throw new HuddleError(500, 'DB_ERROR', error.message);
    }
    return data?.user_id || (isLocalStoreEnabled() ? LocalHuddleStore.getExplorerUserId(explorerId) : null);
  },

  async getUserEmail(userId: string): Promise<string | null> {
    try {
      const { data } = await supabase.auth.admin.getUserById(userId);
      return data?.user?.email || null;
    } catch {
      return null;
    }
  },
};

export class HuddleService {
  private static store: HuddleStateStoreAdapter = defaultSupabaseStore;
  private static transitionHooks: HuddleTransitionHook[] = [];

  public static async resolveUserEmail(userId: string | null | undefined): Promise<string | undefined> {
    if (!userId) return undefined;
    try {
      if (this.store.getUserEmail) {
        return (await this.store.getUserEmail(userId)) || undefined;
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  public static async resolveParticipantEmails(huddle: HuddleRow): Promise<{
    founderEmail?: string;
    explorerEmail?: string;
  }> {
    const expUserId = await this.store.getExplorerUserId(huddle.explorer_id).catch(() => null);
    const [founderEmail, explorerEmail] = await Promise.all([
      this.resolveUserEmail(huddle.founder_id),
      this.resolveUserEmail(expUserId),
    ]);
    return { founderEmail, explorerEmail };
  }

  public static setStoreAdapter(adapter: HuddleStateStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  public static registerTransitionHook(hook: HuddleTransitionHook): () => void {
    this.transitionHooks.push(hook);
    return () => {
      this.transitionHooks = this.transitionHooks.filter((h) => h !== hook);
    };
  }

  public static clearTransitionHooks(): void {
    this.transitionHooks = [];
  }

  /**
   * Optimistically transitions a Huddle using state + version check,
   * writes huddle_events, treats already-in-target-state as idempotent no-op,
   * and invokes registered transition hooks.
   */
  public static async transition(
    huddleId: string,
    toState: HuddleState,
    actor: HuddleActor,
    patch: Partial<HuddleRow> = {},
    meta: Record<string, any> = {}
  ): Promise<HuddleRow> {
    const current = await this.store.getHuddleById(huddleId);
    if (!current) {
      throw new HuddleError(404, 'HUDDLE_NOT_FOUND', `Huddle not found: ${huddleId}`);
    }

    // Idempotent repeat: already in target state -> no-op
    if (current.state === toState) {
      return current;
    }

    const allowed = ALLOWED_TRANSITIONS[current.state] || [];
    if (!allowed.includes(toState)) {
      throw new HuddleError(
        409,
        'INVALID_STATE',
        `Transition from '${current.state}' to '${toState}' is not allowed`
      );
    }

    const updated = await this.store.compareAndSwapState({
      huddleId,
      fromState: current.state,
      toState,
      expectedVersion: current.version,
      patch,
    });

    if (!updated) {
      // Concurrent writer beat us: re-read to check idempotency vs conflict
      const reread = await this.store.getHuddleById(huddleId);
      if (reread && reread.state === toState) {
        return reread;
      }
      throw new HuddleError(
        409,
        'INVALID_STATE',
        `Concurrent state conflict transitioning '${current.state}' -> '${toState}'`
      );
    }

    await this.store.insertEvent({
      huddle_id: huddleId,
      from_state: current.state,
      to_state: toState,
      actor,
      meta: meta || {},
    });

    // Non-blocking transition hooks (notifications & completion side-effects in T9/T10)
    for (const hook of this.transitionHooks) {
      try {
        await hook({
          huddle: updated,
          fromState: current.state,
          toState,
          actor,
          meta: meta || {},
        });
      } catch (hookErr) {
        console.warn('[HuddleService] Non-blocking transition hook error:', hookErr);
      }
    }

    return updated;
  }

  /**
   * Returns the Huddle + caller's role if the caller is the founder or the explorer;
   * throws 404 for non-participants so private Huddle IDs cannot be enumerated.
   */
  public static async getForParticipant(
    huddleId: string,
    userId: string
  ): Promise<HuddleParticipantView> {
    if (!userId || !huddleId) {
      throw new HuddleError(404, 'HUDDLE_NOT_FOUND', 'Huddle not found');
    }

    const huddle = await this.store.getHuddleById(huddleId);
    if (!huddle) {
      throw new HuddleError(404, 'HUDDLE_NOT_FOUND', 'Huddle not found');
    }

    const explorerUserId = await this.store.getExplorerUserId(huddle.explorer_id);
    if (huddle.founder_id === userId) {
      return { huddle, role: 'FOUNDER', explorerUserId: explorerUserId || '' };
    }
    if (explorerUserId && explorerUserId === userId) {
      return { huddle, role: 'EXPLORER', explorerUserId };
    }

    throw new HuddleError(404, 'HUDDLE_NOT_FOUND', 'Huddle not found');
  }
}
