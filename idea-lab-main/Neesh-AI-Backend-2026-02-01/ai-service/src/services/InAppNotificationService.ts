import crypto from 'crypto';
import { supabase } from '../config/supabase';
import { PushService } from './PushService';

export type EmailPrefCategory =
  | 'comments_replies'
  | 'reviews_ratings'
  | 'leads_access'
  | 'access_messages'
  | 'huddles_updates'
  | 'grade_changes'
  | 'marketing_digest'
  | 'account_payment_case';

const OPTIONAL_CATEGORY_COLUMN_MAP: Record<string, string> = {
  comments_replies: 'comments_replies',
  reviews_ratings: 'reviews_ratings',
  leads_access: 'leads_access',
  access_messages: 'access_messages',
  huddles_updates: 'huddles_updates',
  grade_changes: 'grade_changes',
  marketing_digest: 'marketing_digest',
};

const MANDATORY_TYPES = new Set<string>([
  'SPRINT_ACTIVATED',
  'SPRINT_DAY6_REMINDER',
  'GUARANTEE_CLAIMABLE',
  'EARNINGS_CREDITED',
  'HUDDLE_AGREED_PAY_NOW',
  'HUDDLE_PAYMENT_REMINDER',
  'HUDDLE_CANCELLED',
  'HUDDLE_PAID_OUT',
  'HUDDLE_REFUNDED',
  'HUDDLE_DISPUTE_RESOLVED',
  'DEMOTION_WARNING_DAY1',
  'DEMOTION_WARNING_DAY7',
  'ABUSE_CASE_DECIDED',
  'APPEAL_DECIDED',
  'COMPLAINT_PAUSED',
  'IDENTITY_MATCH_REVIEW',
  'CONTENT_HIDDEN',
  'CONTENT_RESTORED',
]);

const TYPE_TO_CATEGORY: Record<string, EmailPrefCategory> = {
  SPARK_FIRST_INTERACTION: 'reviews_ratings',
  SPARK_SPOTLIGHT_ELIGIBLE: 'reviews_ratings',
  HELPED: 'reviews_ratings',
  DIRECT_REQUEST_RECEIVED: 'leads_access',
  DIRECT_REQUEST_ACCEPTED: 'leads_access',
  ACCESS_REQUEST_RECEIVED: 'leads_access',
  ACCESS_REQUEST_DECIDED: 'leads_access',
  ACCESS_CHAT_MESSAGE: 'access_messages',
  COMMENT_ADDED: 'comments_replies',
  HUDDLE_OFFER: 'huddles_updates',
  HUDDLE_COUNTER: 'huddles_updates',
  HUDDLE_STARTING_SOON: 'huddles_updates',
  HUDDLE_OPEN: 'huddles_updates',
  NOTE_UNLOCKED: 'huddles_updates',
  NOTE_SUBMITTED: 'huddles_updates',
  NOTE_AUTO_ACCEPT_SOON: 'huddles_updates',
  HUDDLE_COMPLETED: 'huddles_updates',
  SHOWCASE_CONSENT_REQUEST: 'huddles_updates',
  PIONEER_GRADE_UPGRADED: 'grade_changes',
  HUDDLE_OFFER_CLOSED_GRADE_DROP: 'grade_changes',
  // Kinds used by in-app notifications
  EXPLORER_RESPONSE: 'reviews_ratings',
  RATING_RECEIVED: 'reviews_ratings',
  SPOTLIGHT_UNLOCKED: 'reviews_ratings',
  SPOTLIGHT_QUESTION: 'comments_replies',
  SPOTLIGHT_QUESTION_ANSWERED: 'comments_replies',
  NEW_LEAD: 'leads_access',
  SPARK_INVITE: 'leads_access',
  HUDDLE: 'huddles_updates',
  GRADE_CHANGED: 'grade_changes',
};

export interface NotifyInput {
  userId: string;
  senderUserId?: string | null;
  kind: string;
  title: string;
  body: string;
  link?: string | null;
  dedupKey?: string | null;
  /** Sends the email version. Runs only when the alert did not reach a phone. */
  emailInstead?: () => Promise<unknown>;
}

export class InAppNotificationService {
  /**
   * Inserts an in-app notification non-blockingly, deduplicating on (user_id, dedup_key).
   * J2: Skips notification when sender and recipient have blocked each other.
   */
  public static async notify(input: NotifyInput): Promise<void> {
    try {
      if (!input.userId || !input.title || !input.body) return;
      if (input.senderUserId && input.senderUserId !== input.userId) {
        const { SafetyEnforcementService } = await import('./SafetyEnforcementService');
        if (await SafetyEnforcementService.isBlockedBetween(input.senderUserId, input.userId)) {
          return;
        }
      }

      const { error } = await supabase.from('in_app_notifications').insert({
        user_id: input.userId,
        kind: String(input.kind || 'SYSTEM').slice(0, 64),
        title: String(input.title).slice(0, 160),
        body: String(input.body).slice(0, 500),
        link: input.link ? String(input.link).slice(0, 500) : null,
        dedup_key: input.dedupKey ? String(input.dedupKey).slice(0, 200) : null,
      });

      if (error) {
        // 23505: this person was already told.
        if (error.code === '23505') return;
        console.warn('[InAppNotificationService] insert warning:', error.message);
        void input.emailInstead?.().catch(() => {});
        return;
      }

      // Phone first, because it is free. Email only when no phone got it. Nothing if they turned this kind off.
      if (!process.env.FIREBASE_SERVICE_ACCOUNT && !input.emailInstead) return;
      const { allowed } = await this.isEmailAllowedForType(input.userId, String(input.kind));
      if (!allowed) return;
      void PushService.send(input.userId, input)
        .then((reached) => (reached ? undefined : input.emailInstead?.()))
        .catch(() => {});
    } catch (err: any) {
      console.warn('[InAppNotificationService] non-blocking notify error:', err?.message || err);
    }
  }

  public static async getOrCreatePreferences(userId: string) {
    const { data: existing } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (existing) return existing;

    const token = crypto.randomBytes(24).toString('hex');
    const { data: created, error } = await supabase
      .from('notification_preferences')
      .upsert(
        {
          user_id: userId,
          unsubscribe_token: token,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();

    if (error || !created) {
      throw new Error(error?.message || 'Failed to initialize notification preferences');
    }
    return created;
  }

  public static async updatePreferences(
    userId: string,
    patch: Partial<{
      commentsReplies: boolean;
      reviewsRatings: boolean;
      leadsAccess: boolean;
      accessMessages: boolean;
      huddlesUpdates: boolean;
      gradeChanges: boolean;
      marketingDigest: boolean;
    }>
  ) {
    await this.getOrCreatePreferences(userId);
    const dbPatch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (typeof patch.commentsReplies === 'boolean') dbPatch.comments_replies = patch.commentsReplies;
    if (typeof patch.reviewsRatings === 'boolean') dbPatch.reviews_ratings = patch.reviewsRatings;
    if (typeof patch.leadsAccess === 'boolean') dbPatch.leads_access = patch.leadsAccess;
    if (typeof patch.accessMessages === 'boolean') dbPatch.access_messages = patch.accessMessages;
    if (typeof patch.huddlesUpdates === 'boolean') dbPatch.huddles_updates = patch.huddlesUpdates;
    if (typeof patch.gradeChanges === 'boolean') dbPatch.grade_changes = patch.gradeChanges;
    if (typeof patch.marketingDigest === 'boolean') dbPatch.marketing_digest = patch.marketingDigest;

    const { data: updated, error } = await supabase
      .from('notification_preferences')
      .update(dbPatch)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error || !updated) {
      throw new Error(error?.message || 'Failed to update notification preferences');
    }
    return updated;
  }

  public static async unsubscribeByToken(
    token: string,
    category: string
  ): Promise<{ ok: boolean; status: number; message: string; category?: string }> {
    const cleanToken = String(token || '').trim();
    const cleanCat = String(category || '').trim().toLowerCase();

    if (!cleanToken) {
      return { ok: false, status: 400, message: 'Unsubscribe token is required' };
    }
    if (cleanCat === 'account_payment_case' || cleanCat === 'account' || cleanCat === 'payment' || cleanCat === 'case') {
      return {
        ok: false,
        status: 400,
        message: 'Account, payment, and safety case emails cannot be switched off.',
      };
    }

    const col = OPTIONAL_CATEGORY_COLUMN_MAP[cleanCat];
    if (!col) {
      return { ok: false, status: 400, message: 'Invalid notification category' };
    }

    const { data: row } = await supabase
      .from('notification_preferences')
      .select('user_id')
      .eq('unsubscribe_token', cleanToken)
      .maybeSingle();

    if (!row) {
      return { ok: false, status: 404, message: 'Invalid or expired unsubscribe token' };
    }

    const { error } = await supabase
      .from('notification_preferences')
      .update({ [col]: false, updated_at: new Date().toISOString() })
      .eq('user_id', row.user_id);

    if (error) {
      return { ok: false, status: 500, message: 'Failed to save unsubscribe preference' };
    }

    return {
      ok: true,
      status: 200,
      category: cleanCat,
      message: 'You have been unsubscribed from these optional emails.',
    };
  }

  public static async isEmailAllowedForType(
    userId: string | undefined,
    type: string
  ): Promise<{ allowed: boolean; mandatory: boolean; category: EmailPrefCategory; unsubscribeToken?: string }> {
    if (MANDATORY_TYPES.has(type)) {
      return { allowed: true, mandatory: true, category: 'account_payment_case' };
    }
    const category = TYPE_TO_CATEGORY[type] || (type.startsWith('HUDDLE_') ? 'huddles_updates' : 'reviews_ratings');
    if (!userId) {
      return { allowed: true, mandatory: false, category };
    }
    try {
      const prefs = await this.getOrCreatePreferences(userId);
      const col = OPTIONAL_CATEGORY_COLUMN_MAP[category];
      const allowed = col ? prefs[col] !== false : true;
      return {
        allowed,
        mandatory: false,
        category,
        unsubscribeToken: prefs.unsubscribe_token,
      };
    } catch {
      return { allowed: true, mandatory: false, category };
    }
  }
}
