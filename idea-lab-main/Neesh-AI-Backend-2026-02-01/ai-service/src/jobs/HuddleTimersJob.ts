import { supabase } from '../config/supabase';
import { isHuddlesEnabled } from '../config/featureFlags';
import {
  HUDDLE_HOLD_ALERT_DAYS_BEFORE,
  HUDDLE_HOLD_AUTO_REFUND_DAYS_BEFORE,
  NOTE_SUBMIT_GRACE_HOURS,
  NOTE_UNLOCK_MIN_MESSAGES,
} from '../constants/huddlePricing';
import { CashfreeService } from '../services/CashfreeService';
import { HuddleCompletionService } from '../services/HuddleCompletionService';
import { HuddlePaymentService } from '../services/HuddlePaymentService';
import { HuddleRefundRetryService } from '../services/HuddleRefundRetryService';
import { HuddleRow, HuddleService } from '../services/HuddleService';
import { NotificationService } from '../services/NotificationService';

const STEP_LIMIT = 200;

export interface ExpiredOfferRow {
  id: string;
  huddle_id: string;
  expires_at: string;
}

export interface HuddleTimersStoreAdapter {
  findExpiredOpenOffers(nowIso: string, limit: number): Promise<ExpiredOfferRow[]>;
  markOfferExpired(offerId: string): Promise<void>;
  findAgreedPastPayBy(nowIso: string, limit: number): Promise<HuddleRow[]>;
  findScheduledToOpen(nowIso: string, limit: number): Promise<HuddleRow[]>;
  findOpenPastClose(nowIso: string, limit: number): Promise<HuddleRow[]>;
  findClosedAwaitingNotePastDeadline(nowIso: string, limit: number): Promise<HuddleRow[]>;
  findNoteSubmittedPastAutoAccept(nowIso: string, limit: number): Promise<HuddleRow[]>;
  findPayReminders(nowIso: string, upperIso: string, limit: number): Promise<HuddleRow[]>;
  findStartingSoonReminders(nowIso: string, upperIso: string, limit: number): Promise<HuddleRow[]>;
  findAutoAcceptReminders(nowIso: string, upperIso: string, limit: number): Promise<HuddleRow[]>;
  findHeldHuddlesExpiringBefore(upperIso: string, limit: number): Promise<HuddleRow[]>;
  findOrderIdsForHuddle?(huddleId: string): Promise<string[]>;
  findUnreconciledOrders?(limit: number): Promise<Array<{ orderId: string; huddleId: string; huddleState: string }>>;
  findCompletedFailedPayouts?(limit: number): Promise<HuddleRow[]>;
  hasReminderEvent(huddleId: string, reminderType: string): Promise<boolean>;
  recordReminderEvent(huddle: HuddleRow, reminderType: string, meta?: Record<string, any>): Promise<void>;
  markHoldExpiryAlerted(huddleId: string, nowIso: string): Promise<void>;
}

const defaultSupabaseStore: HuddleTimersStoreAdapter = {
  async findExpiredOpenOffers(nowIso, limit) {
    const { data, error } = await supabase
      .from('huddle_offers')
      .select('id, huddle_id, expires_at')
      .eq('status', 'OPEN')
      .lte('expires_at', nowIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as ExpiredOfferRow[];
  },

  async markOfferExpired(offerId) {
    await supabase.from('huddle_offers').update({ status: 'EXPIRED' }).eq('id', offerId);
  },

  async findAgreedPastPayBy(nowIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('is_free', false)
      .eq('state', 'AGREED')
      .lte('pay_by', nowIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findScheduledToOpen(nowIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'SCHEDULED')
      .lte('starts_at', nowIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findOpenPastClose(nowIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'OPEN')
      .lte('closes_at', nowIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findClosedAwaitingNotePastDeadline(nowIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'CLOSED_AWAITING_NOTE')
      .lte('note_deadline_at', nowIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findNoteSubmittedPastAutoAccept(nowIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'NOTE_SUBMITTED')
      .lte('note_auto_accept_at', nowIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findPayReminders(nowIso, upperIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('is_free', false)
      .eq('state', 'AGREED')
      .gt('pay_by', nowIso)
      .lte('pay_by', upperIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findStartingSoonReminders(nowIso, upperIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'SCHEDULED')
      .gt('starts_at', nowIso)
      .lte('starts_at', upperIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findAutoAcceptReminders(nowIso, upperIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'NOTE_SUBMITTED')
      .gt('note_auto_accept_at', nowIso)
      .lte('note_auto_accept_at', upperIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findHeldHuddlesExpiringBefore(upperIso, limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('is_free', false)
      .eq('split_status', 'HELD')
      .not('state', 'in', '("COMPLETED","REFUNDED","NOT_COMPLETED","CANCELLED","EXPIRED","DECLINED")')
      .not('hold_expires_at', 'is', null)
      .lte('hold_expires_at', upperIso)
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as HuddleRow[];
  },

  async findOrderIdsForHuddle(huddleId) {
    const { data } = await supabase
      .from('huddle_orders')
      .select('order_id')
      .eq('huddle_id', huddleId)
      .order('created_at', { ascending: false });
    return (data || []).map((r: any) => r.order_id);
  },

  async findUnreconciledOrders(limit) {
    const { data, error } = await supabase
      .from('huddle_orders')
      .select('order_id, huddle_id, direct_requests!inner(state, paid_at, is_free)')
      .in('status', ['ACTIVE', 'EXPIRED'])
      .in('direct_requests.state', ['AGREED', 'CANCELLED'])
      .is('direct_requests.paid_at', null)
      .eq('direct_requests.is_free', false)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) return [];
    return (data || []).map((r: any) => ({
      orderId: r.order_id,
      huddleId: r.huddle_id,
      huddleState: (r.direct_requests as any)?.state || 'AGREED',
    }));
  },

  async findCompletedFailedPayouts(limit) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('kind', 'HUDDLE')
      .eq('state', 'COMPLETED')
      .eq('is_free', false)
      .in('split_status', ['HELD', 'PAYOUT_FAILED'])
      .limit(limit);
    if (error) return [];
    return (data || []) as HuddleRow[];
  },

  async hasReminderEvent(huddleId, reminderType) {
    const { data, error } = await supabase
      .from('huddle_events')
      .select('id')
      .eq('huddle_id', huddleId)
      .contains('meta', { reminderType })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
  },

  async recordReminderEvent(huddle, reminderType, meta = {}) {
    await supabase.from('huddle_events').insert({
      huddle_id: huddle.id,
      from_state: huddle.state,
      to_state: huddle.state,
      actor: 'SYSTEM',
      meta: { ...meta, reminderType },
    });
  },

  async markHoldExpiryAlerted(huddleId, nowIso) {
    await supabase
      .from('direct_requests')
      .update({ hold_expiry_alerted_at: nowIso })
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE');
  },
};

export class HuddleTimersJob {
  private static store: HuddleTimersStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: HuddleTimersStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }
}

export interface HuddleTimersRunSummary {
  expiredOffers: number;
  cancelledPayExpired: number;
  reconciledOrders: number;
  openedScheduled: number;
  closedAwaitingNote: number;
  closedRefundedOrNotCompleted: number;
  expiredNoteDeadline: number;
  autoAcceptedNotes: number;
  retriedPayouts: number;
  remindersSent: number;
  holdAlertsSent: number;
  holdAutoRefunded: number;
}

/**
 * Reconciles Huddle orders (AGREED or CANCELLED without paid_at) against Cashfree GET /pg/orders/{id},
 * confirming on-time paid orders or automatically refunding late/cancelled paid orders (Issue 7).
 */
export async function reconcileMissedHuddleOrders(
  now: Date = new Date()
): Promise<number> {
  if (!isHuddlesEnabled()) return 0;
  const store = (HuddleTimersJob as any).store as HuddleTimersStoreAdapter;
  if (!store.findUnreconciledOrders) return 0;

  let reconciled = 0;
  const candidates = await store.findUnreconciledOrders(STEP_LIMIT);
  for (const item of candidates) {
    try {
      const statusRes = await CashfreeService.getOrderStatus(item.orderId);
      if (statusRes.orderStatus === 'PAID') {
        await HuddlePaymentService.processWebhookOrder({
          orderId: item.orderId,
          paymentId: `reconcile_${item.orderId}`,
          now,
        });
        reconciled++;
      }
    } catch (err) {
      console.warn(`[HuddleReconcile] Order ${item.orderId} check error:`, err);
    }
  }
  if (store === defaultSupabaseStore) {
    reconciled += await HuddleRefundRetryService.runRetryJob(now);
  }
  return reconciled;
}

export async function runHuddleTimersJob(
  now: Date = new Date()
): Promise<HuddleTimersRunSummary> {
  const summary: HuddleTimersRunSummary = {
    expiredOffers: 0,
    cancelledPayExpired: 0,
    reconciledOrders: 0,
    openedScheduled: 0,
    closedAwaitingNote: 0,
    closedRefundedOrNotCompleted: 0,
    expiredNoteDeadline: 0,
    autoAcceptedNotes: 0,
    retriedPayouts: 0,
    remindersSent: 0,
    holdAlertsSent: 0,
    holdAutoRefunded: 0,
  };

  if (!isHuddlesEnabled()) {
    return summary;
  }

  const store = (HuddleTimersJob as any).store as HuddleTimersStoreAdapter;
  const nowIso = now.toISOString();

  // 1. Open offers past expires_at -> offer EXPIRED, Huddle NEGOTIATING -> EXPIRED
  const expiredOffers = await store.findExpiredOpenOffers(nowIso, STEP_LIMIT);
  for (const offer of expiredOffers) {
    try {
      await store.markOfferExpired(offer.id);
      await HuddleService.transition(
        offer.huddle_id,
        'EXPIRED',
        'SYSTEM',
        {},
        { offerId: offer.id, reason: 'OFFER_EXPIRED' }
      );
      summary.expiredOffers++;
    } catch (err) {
      console.warn(`[HuddleTimersJob] Step 1 error for offer ${offer.id}:`, err);
    }
  }

  // 2. AGREED (paid) past pay_by -> Check Cashfree status FIRST; refund if PAID, else CANCELLED (Issue 7)
  const overduePay = await store.findAgreedPastPayBy(nowIso, STEP_LIMIT);
  for (const h of overduePay) {
    try {
      const candidateOrderIds = new Set<string>();
      if (store.findOrderIdsForHuddle) {
        const ids = await store.findOrderIdsForHuddle(h.id);
        for (const oid of ids) candidateOrderIds.add(oid);
      }
      if (h.cashfree_order_id) candidateOrderIds.add(h.cashfree_order_id);

      let foundPaidOrderId: string | null = null;
      for (const oid of candidateOrderIds) {
        const remote = await CashfreeService.getOrderStatus(oid);
        if (remote.orderStatus === 'PAID') {
          foundPaidOrderId = oid;
          break;
        }
      }

      if (foundPaidOrderId) {
        await HuddlePaymentService.processWebhookOrder({
          orderId: foundPaidOrderId,
          paymentId: `reconcile_payby_${foundPaidOrderId}`,
          now,
        });
        summary.reconciledOrders++;
        continue;
      }

      await HuddleService.transition(
        h.id,
        'CANCELLED',
        'SYSTEM',
        {},
        { reason: 'PAY_BY_PASSED' }
      );
      const { founderEmail } = await HuddleService.resolveParticipantEmails(h);
      if (founderEmail) {
        NotificationService.send({
          type: 'HUDDLE_CANCELLED',
          recipientEmail: founderEmail,
          data: { huddleId: h.id, reason: 'Payment window expired' },
        }).catch(() => {});
      }
      summary.cancelledPayExpired++;
    } catch (err) {
      console.warn(`[HuddleTimersJob] Step 2 error for huddle ${h.id}:`, err);
    }
  }

  // 2B. Reconcile any missed PAID orders across AGREED & CANCELLED Huddles
  summary.reconciledOrders += await reconcileMissedHuddleOrders(now);

  // 3. SCHEDULED with starts_at <= now -> OPEN; set closes_at = starts_at + length
  const toOpen = await store.findScheduledToOpen(nowIso, STEP_LIMIT);
  for (const h of toOpen) {
    try {
      const startMs = new Date(h.starts_at || nowIso).getTime();
      const lengthMin = h.agreed_duration_minutes || 60;
      const closesAt = new Date(startMs + lengthMin * 60 * 1000).toISOString();
      await HuddleService.transition(
        h.id,
        'OPEN',
        'SYSTEM',
        { closes_at: closesAt },
        { closesAt }
      );
      const { founderEmail, explorerEmail } = await HuddleService.resolveParticipantEmails(h);
      if (founderEmail) {
        NotificationService.send({ type: 'HUDDLE_OPEN', recipientEmail: founderEmail, data: { huddleId: h.id } }).catch(() => {});
      }
      if (explorerEmail) {
        NotificationService.send({ type: 'HUDDLE_OPEN', recipientEmail: explorerEmail, data: { huddleId: h.id } }).catch(() => {});
      }
      summary.openedScheduled++;
    } catch (err) {
      console.warn(`[HuddleTimersJob] Step 3 error for huddle ${h.id}:`, err);
    }
  }

  // 4. OPEN with closes_at <= now
  const toClose = await store.findOpenPastClose(nowIso, STEP_LIMIT);
  for (const h of toClose) {
    try {
      const { founderEmail, explorerEmail } = await HuddleService.resolveParticipantEmails(h);
      if (h.explorer_msg_count >= NOTE_UNLOCK_MIN_MESSAGES) {
        const deadline = new Date(
          now.getTime() + NOTE_SUBMIT_GRACE_HOURS * 60 * 60 * 1000
        ).toISOString();
        await HuddleService.transition(
          h.id,
          'CLOSED_AWAITING_NOTE',
          'SYSTEM',
          { note_deadline_at: deadline },
          { noteDeadlineAt: deadline }
        );
        if (explorerEmail) {
          NotificationService.send({
            type: 'NOTE_UNLOCKED',
            recipientEmail: explorerEmail,
            data: { huddleId: h.id, noteDeadlineAt: deadline },
          }).catch(() => {});
        }
        summary.closedAwaitingNote++;
      } else if (!h.is_free) {
        await HuddlePaymentService.refundSafely(h.id, 'SYSTEM', 'EXPLORER_UNDER_5_MESSAGES');
        if (founderEmail) {
          NotificationService.send({
            type: 'HUDDLE_REFUNDED',
            recipientEmail: founderEmail,
            data: { huddleId: h.id, reason: 'Explorer sent fewer than 5 messages' },
          }).catch(() => {});
        }
        summary.closedRefundedOrNotCompleted++;
      } else {
        await HuddleService.transition(
          h.id,
          'NOT_COMPLETED',
          'SYSTEM',
          {},
          { reason: 'EXPLORER_UNDER_5_MESSAGES' }
        );
        summary.closedRefundedOrNotCompleted++;
      }
    } catch (err) {
      console.warn(`[HuddleTimersJob] Step 4 error for huddle ${h.id}:`, err);
    }
  }

  // 5. CLOSED_AWAITING_NOTE past note_deadline_at -> paid REFUNDED / free NOT_COMPLETED
  const overdueNotes = await store.findClosedAwaitingNotePastDeadline(nowIso, STEP_LIMIT);
  for (const h of overdueNotes) {
    try {
      if (!h.is_free) {
        await HuddlePaymentService.refundSafely(h.id, 'SYSTEM', 'NOTE_DEADLINE_EXPIRED');
        const { founderEmail } = await HuddleService.resolveParticipantEmails(h);
        if (founderEmail) {
          NotificationService.send({
            type: 'HUDDLE_REFUNDED',
            recipientEmail: founderEmail,
            data: { huddleId: h.id, reason: 'Closing note was not submitted within 24 hours' },
          }).catch(() => {});
        }
      } else {
        await HuddleService.transition(
          h.id,
          'NOT_COMPLETED',
          'SYSTEM',
          {},
          { reason: 'NOTE_DEADLINE_EXPIRED' }
        );
      }
      summary.expiredNoteDeadline++;
    } catch (err) {
      console.warn(`[HuddleTimersJob] Step 5 error for huddle ${h.id}:`, err);
    }
  }

  // 6. NOTE_SUBMITTED past note_auto_accept_at -> COMPLETED (actor SYSTEM)
  const toAutoAccept = await store.findNoteSubmittedPastAutoAccept(nowIso, STEP_LIMIT);
  for (const h of toAutoAccept) {
    try {
      await HuddleService.transition(
        h.id,
        'COMPLETED',
        'SYSTEM',
        { completed_at: nowIso },
        { autoAccepted: true }
      );
      const { explorerEmail } = await HuddleService.resolveParticipantEmails(h);
      if (explorerEmail) {
        NotificationService.send({
          type: 'HUDDLE_COMPLETED',
          recipientEmail: explorerEmail,
          data: { huddleId: h.id, autoAccepted: true },
        }).catch(() => {});
      }
      summary.autoAcceptedNotes++;
    } catch (err) {
      console.warn(`[HuddleTimersJob] Step 6 error for huddle ${h.id}:`, err);
    }
  }

  // 6B. Retry failed payouts on COMPLETED paid Huddles (Issue 8)
  if (store.findCompletedFailedPayouts) {
    const failedPayouts = await store.findCompletedFailedPayouts(STEP_LIMIT);
    for (const h of failedPayouts) {
      try {
        await HuddleCompletionService.onHuddleCompleted(h, now);
        summary.retriedPayouts++;
      } catch (err: any) {
        await CashfreeService.logSecurityAudit({
          eventType: 'huddle_payout_retry_failed',
          orderIdAttempted: h.cashfree_order_id || undefined,
          reason: err?.message || 'Payout retry failed',
          metadata: { huddle_id: h.id },
        });
      }
    }
  }

  // 7. Reminders (once each, recorded in huddle_events.meta)
  const payUpper = new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString();
  const payReminders = await store.findPayReminders(nowIso, payUpper, STEP_LIMIT);
  for (const h of payReminders) {
    if (await store.hasReminderEvent(h.id, 'PAY_REMINDER_6H')) continue;
    await store.recordReminderEvent(h, 'PAY_REMINDER_6H', { payBy: h.pay_by });
    const { founderEmail } = await HuddleService.resolveParticipantEmails(h);
    if (founderEmail) {
      NotificationService.send({
        type: 'HUDDLE_PAYMENT_REMINDER',
        recipientEmail: founderEmail,
        data: { huddleId: h.id, payBy: h.pay_by },
      }).catch(() => {});
    }
    summary.remindersSent++;
  }

  const startUpper = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  const startReminders = await store.findStartingSoonReminders(nowIso, startUpper, STEP_LIMIT);
  for (const h of startReminders) {
    if (await store.hasReminderEvent(h.id, 'STARTING_SOON_15M')) continue;
    await store.recordReminderEvent(h, 'STARTING_SOON_15M', { startsAt: h.starts_at });
    const { founderEmail, explorerEmail } = await HuddleService.resolveParticipantEmails(h);
    if (founderEmail) {
      NotificationService.send({
        type: 'HUDDLE_STARTING_SOON',
        recipientEmail: founderEmail,
        data: { huddleId: h.id, startsAt: h.starts_at },
      }).catch(() => {});
    }
    if (explorerEmail) {
      NotificationService.send({
        type: 'HUDDLE_STARTING_SOON',
        recipientEmail: explorerEmail,
        data: { huddleId: h.id, startsAt: h.starts_at },
      }).catch(() => {});
    }
    summary.remindersSent++;
  }

  const autoUpper = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();
  const autoReminders = await store.findAutoAcceptReminders(nowIso, autoUpper, STEP_LIMIT);
  for (const h of autoReminders) {
    if (await store.hasReminderEvent(h.id, 'AUTO_ACCEPT_SOON_12H')) continue;
    await store.recordReminderEvent(h, 'AUTO_ACCEPT_SOON_12H', { noteAutoAcceptAt: h.note_auto_accept_at });
    const { founderEmail } = await HuddleService.resolveParticipantEmails(h);
    if (founderEmail) {
      NotificationService.send({
        type: 'NOTE_AUTO_ACCEPT_SOON',
        recipientEmail: founderEmail,
        data: { huddleId: h.id, noteAutoAcceptAt: h.note_auto_accept_at },
      }).catch(() => {});
    }
    summary.remindersSent++;
  }

  // 8. Cashfree Hold Expiry Protection (NEVER refund COMPLETED Huddles)
  const alertUpperIso = new Date(
    now.getTime() + HUDDLE_HOLD_ALERT_DAYS_BEFORE * 24 * 60 * 60 * 1000
  ).toISOString();
  const refundCutoffMs = now.getTime() + HUDDLE_HOLD_AUTO_REFUND_DAYS_BEFORE * 24 * 60 * 60 * 1000;
  const expiringHolds = await store.findHeldHuddlesExpiringBefore(alertUpperIso, STEP_LIMIT);

  for (const h of expiringHolds) {
    if (h.state === 'COMPLETED') continue;
    try {
      const expiresMs = h.hold_expires_at ? new Date(h.hold_expires_at).getTime() : Infinity;
      if (expiresMs <= refundCutoffMs) {
        await HuddlePaymentService.refundSafely(h.id, 'SYSTEM', 'HOLD_EXPIRY_AUTO_REFUND_5D');
        const { founderEmail } = await HuddleService.resolveParticipantEmails(h);
        if (founderEmail) {
          NotificationService.send({
            type: 'HUDDLE_REFUNDED',
            recipientEmail: founderEmail,
            data: { huddleId: h.id, reason: 'Unresolved Huddle refunded before Cashfree hold expiry' },
          }).catch(() => {});
        }
        summary.holdAutoRefunded++;
      } else if (!h.hold_expiry_alerted_at && !(await store.hasReminderEvent(h.id, 'HOLD_EXPIRY_ADMIN_ALERT_15D'))) {
        await store.recordReminderEvent(h, 'HOLD_EXPIRY_ADMIN_ALERT_15D', {
          holdExpiresAt: h.hold_expires_at,
        });
        await store.markHoldExpiryAlerted(h.id, nowIso);
        await CashfreeService.logSecurityAudit({
          eventType: 'huddle_hold_expiry_alert',
          orderIdAttempted: h.cashfree_order_id || undefined,
          reason: `Huddle ${h.id} Cashfree hold expires in <= 15 days (${h.hold_expires_at})`,
          metadata: { huddle_id: h.id, hold_expires_at: h.hold_expires_at },
        });
        summary.holdAlertsSent++;
      }
    } catch (err) {
      console.warn(`[HuddleTimersJob] Hold expiry check error for huddle ${h.id}:`, err);
    }
  }

  return summary;
}
