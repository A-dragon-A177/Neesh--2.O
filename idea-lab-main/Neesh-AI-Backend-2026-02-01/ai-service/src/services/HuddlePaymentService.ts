import { supabase } from '../config/supabase';
import { isHuddlesEnabled } from '../config/featureFlags';
import { HUDDLE_HOLD_DAYS } from '../constants/huddlePricing';
import { PLATFORM_SYSTEM_ID } from '../constants/pricing';
import { assertPaidHuddlesAllowedInEnvironment, CashfreeService } from './CashfreeService';
import { IdentityHashService } from './IdentityHashService';
import { founderFee, founderTotal, gstOn } from './HuddleMoney';
import { HuddleActor, HuddleError, HuddleRow, HuddleService } from './HuddleService';
import { CreateLedgerEntryInput, LedgerService } from './LedgerService';
import { NotificationService } from './NotificationService';
import { HuddleRefundRetryService } from './HuddleRefundRetryService';

function parsePaise(raw: unknown): bigint {
  const s = String(raw ?? '0').trim();
  const [intPart, frac = ''] = s.split('.');
  const paddedFrac = frac.padEnd(2, '0').slice(0, 2);
  return BigInt((intPart || '0') + paddedFrac);
}

export interface HuddleOrderRecord {
  orderId: string;
  huddleId: string;
  cfOrderId?: string | null;
  paymentSessionId?: string | null;
  amountPaise: string;
  status: string;
}

export interface HuddlePaymentStoreAdapter {
  getHuddleByOrderId(orderId: string): Promise<HuddleRow | null>;
  getHuddleById(huddleId: string): Promise<HuddleRow | null>;
  saveOrderId(
    huddleId: string,
    orderId: string,
    meta?: { cfOrderId?: string; paymentSessionId?: string; amountPaise?: string; status?: string }
  ): Promise<void>;
  getLatestOrderForHuddle?(huddleId: string): Promise<HuddleOrderRecord | null>;
  listOrdersForHuddle?(huddleId: string): Promise<HuddleOrderRecord[]>;
  updateOrderStatus?(orderId: string, status: string): Promise<void>;
  recordPayerHash?(input: {
    huddleId: string;
    orderId: string;
    founderId: string;
    explorerId: string;
    payerHash: string;
  }): Promise<void>;
  getFounderContact?(founderId: string): Promise<{ email?: string; phone?: string; name?: string }>;
  updateSplitStatus(huddleId: string, splitStatus: string): Promise<void>;
  getExplorerVendorId(explorerId: string): Promise<string | null>;
  hasLedgerIdempotencyKey(key: string): Promise<boolean>;
  recordLedgerEntry(input: CreateLedgerEntryInput): Promise<void>;
  logSecurityAudit(params: {
    eventType: string;
    sourceIp?: string;
    orderIdAttempted?: string;
    reason?: string;
    metadata?: Record<string, any>;
  }): Promise<void>;
}

const defaultSupabaseStore: HuddlePaymentStoreAdapter = {
  async getHuddleByOrderId(orderId: string) {
    const { data: orderRow, error: orderErr } = await supabase
      .from('huddle_orders')
      .select('huddle_id')
      .eq('order_id', orderId)
      .maybeSingle();
    if (orderErr) throw new HuddleError(500, 'DB_ERROR', orderErr.message);

    if (orderRow?.huddle_id) {
      const { data, error } = await supabase
        .from('direct_requests')
        .select('*')
        .eq('id', orderRow.huddle_id)
        .eq('kind', 'HUDDLE')
        .maybeSingle();
      if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
      if (data) return data as HuddleRow;
    }

    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('cashfree_order_id', orderId)
      .eq('kind', 'HUDDLE')
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return (data as HuddleRow | null) || null;
  },

  async getHuddleById(huddleId: string) {
    const { data, error } = await supabase
      .from('direct_requests')
      .select('*')
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE')
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return (data as HuddleRow | null) || null;
  },

  async saveOrderId(huddleId: string, orderId: string, meta) {
    const { error: orderInsErr } = await supabase.from('huddle_orders').upsert(
      {
        order_id: orderId,
        huddle_id: huddleId,
        cf_order_id: meta?.cfOrderId || null,
        payment_session_id: meta?.paymentSessionId || null,
        amount_paise: Number(meta?.amountPaise || 0),
        status: meta?.status || 'ACTIVE',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'order_id' }
    );
    if (orderInsErr) throw new HuddleError(500, 'DB_ERROR', orderInsErr.message);

    const { error } = await supabase
      .from('direct_requests')
      .update({ cashfree_order_id: orderId })
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE');
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
  },

  async getLatestOrderForHuddle(huddleId: string) {
    const { data, error } = await supabase
      .from('huddle_orders')
      .select('order_id, huddle_id, cf_order_id, payment_session_id, amount_paise, status')
      .eq('huddle_id', huddleId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return {
      orderId: data.order_id,
      huddleId: data.huddle_id,
      cfOrderId: data.cf_order_id,
      paymentSessionId: data.payment_session_id,
      amountPaise: String(data.amount_paise || 0),
      status: data.status,
    };
  },

  async listOrdersForHuddle(huddleId: string) {
    const { data, error } = await supabase
      .from('huddle_orders')
      .select('order_id, huddle_id, cf_order_id, payment_session_id, amount_paise, status')
      .eq('huddle_id', huddleId)
      .order('created_at', { ascending: false });
    if (error) return [];
    return (data || []).map((d: any) => ({
      orderId: d.order_id,
      huddleId: d.huddle_id,
      cfOrderId: d.cf_order_id,
      paymentSessionId: d.payment_session_id,
      amountPaise: String(d.amount_paise || 0),
      status: d.status,
    }));
  },

  async updateOrderStatus(orderId: string, status: string) {
    await supabase
      .from('huddle_orders')
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq('order_id', orderId);
  },

  async recordPayerHash(input) {
    const { error } = await supabase.from('huddle_payer_hashes').upsert(
      {
        huddle_id: input.huddleId,
        order_id: input.orderId,
        founder_id: input.founderId,
        explorer_id: input.explorerId,
        payer_hash: input.payerHash,
      },
      { onConflict: 'huddle_id' }
    );
    if (error) {
      throw new HuddleError(500, 'DB_ERROR', `Failed to store payer hash: ${error.message}`);
    }
  },

  async getFounderContact(founderId: string) {
    try {
      const { data } = await supabase.auth.admin.getUserById(founderId);
      const u = data?.user;
      const meta = (u?.user_metadata || {}) as Record<string, any>;
      return {
        email: u?.email || undefined,
        phone: u?.phone || meta.phone || undefined,
        name: meta.full_name || meta.name || undefined,
      };
    } catch {
      return {};
    }
  },

  async updateSplitStatus(huddleId: string, splitStatus: string) {
    const { error } = await supabase
      .from('direct_requests')
      .update({ split_status: splitStatus })
      .eq('id', huddleId)
      .eq('kind', 'HUDDLE');
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
  },

  async getExplorerVendorId(explorerId: string) {
    const { data, error } = await supabase
      .from('explorer_private')
      .select('cashfree_vendor_id')
      .eq('explorer_id', explorerId)
      .maybeSingle();
    if (error) throw new HuddleError(500, 'DB_ERROR', error.message);
    return data?.cashfree_vendor_id || null;
  },

  async hasLedgerIdempotencyKey(key: string) {
    const { data } = await supabase
      .from('ledger_entries')
      .select('id')
      .eq('idempotency_key', key)
      .maybeSingle();
    return Boolean(data);
  },

  async recordLedgerEntry(input: CreateLedgerEntryInput) {
    await LedgerService.createEntry(input);
  },

  async logSecurityAudit(params) {
    await CashfreeService.logSecurityAudit(params);
  },
};

export class HuddlePaymentService {
  private static store: HuddlePaymentStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: HuddlePaymentStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  /**
   * POST /api/huddles/:id/pay (FOUNDER, state AGREED, before pay_by).
   * Issue 9: Reuses ACTIVE order/paymentSessionId if still valid at Cashfree;
   * otherwise creates a new unique order_id while preserving all previous order_ids.
   */
  public static async initiatePayment(
    huddleId: string,
    founderUserId: string,
    customerMeta?: { email?: string; phone?: string; name?: string },
    now: Date = new Date()
  ): Promise<{
    orderId: string;
    cfOrderId: string;
    paymentSessionId: string;
    amountPaise: string;
    payBy: string | null;
  }> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    assertPaidHuddlesAllowedInEnvironment();

    const { huddle, role } = await HuddleService.getForParticipant(huddleId, founderUserId);
    if (role !== 'FOUNDER') {
      throw new HuddleError(403, 'ONLY_FOUNDER_CAN_PAY', 'Only the founder can pay for this Huddle');
    }

    // F5: Enforce bans on BOTH founder and Explorer before reusing OR creating any payment order
    if (this.store === defaultSupabaseStore) {
      const { AbuseCaseService } = await import('./AbuseCaseService');
      await AbuseCaseService.assertNotBanned(huddle.founder_id);
      const { data: exp } = await supabase
        .from('explorer_profiles')
        .select('user_id, is_banned, pioneer_grade')
        .eq('id', huddle.explorer_id)
        .maybeSingle();
      if (exp?.is_banned || exp?.pioneer_grade === 'SUSPENDED' || exp?.pioneer_grade === 'DELETED') {
        throw new HuddleError(403, 'USER_BANNED', 'This Explorer is banned from Huddles');
      }
      if (exp?.user_id) {
        await AbuseCaseService.assertNotBanned(exp.user_id);
      }
    }

    if (huddle.is_free) {
      throw new HuddleError(400, 'HUDDLE_IS_FREE', 'Free Huddles do not require payment');
    }
    if (huddle.state !== 'AGREED') {
      throw new HuddleError(
        409,
        'INVALID_STATE',
        `Cannot pay for Huddle in state '${huddle.state}' (must be AGREED)`
      );
    }
    if (huddle.pay_by && now > new Date(huddle.pay_by)) {
      throw new HuddleError(409, 'PAY_WINDOW_EXPIRED', 'Payment deadline has passed');
    }

    const expectedTotalPaise = founderTotal(BigInt(huddle.agreed_price_paise || 0));
    const existingOrders = this.store.listOrdersForHuddle
      ? await this.store.listOrdersForHuddle(huddle.id)
      : [];
    const latestOrder =
      existingOrders[0] ||
      (this.store.getLatestOrderForHuddle ? await this.store.getLatestOrderForHuddle(huddle.id) : null);

    if (latestOrder && latestOrder.paymentSessionId) {
      try {
        const remote = await CashfreeService.getOrderStatus(latestOrder.orderId);
        if (remote.orderStatus === 'PAID') {
          await this.processWebhookOrder({
            orderId: latestOrder.orderId,
            paymentId: `reconcile_${latestOrder.orderId}`,
            now,
          });
          throw new HuddleError(409, 'ALREADY_PAID', 'Payment already completed for this Huddle');
        }
        if (
          remote.orderStatus === 'ACTIVE' &&
          (!latestOrder.amountPaise || latestOrder.amountPaise === '0' || BigInt(latestOrder.amountPaise) === expectedTotalPaise)
        ) {
          return {
            orderId: latestOrder.orderId,
            cfOrderId: latestOrder.cfOrderId || '',
            paymentSessionId: latestOrder.paymentSessionId,
            amountPaise: expectedTotalPaise.toString(),
            payBy: huddle.pay_by,
          };
        }
        if (this.store.updateOrderStatus) {
          await this.store.updateOrderStatus(latestOrder.orderId, remote.orderStatus || 'EXPIRED');
        }
      } catch (err) {
        if (err instanceof HuddleError && err.code === 'ALREADY_PAID') throw err;
        // Remote check unavailable/expired -> proceed to issue fresh unique order_id
      }
    }

    const founderContact = this.store.getFounderContact
      ? await this.store.getFounderContact(founderUserId)
      : {};
    const customerEmail = customerMeta?.email || founderContact.email;
    const customerPhone = customerMeta?.phone || founderContact.phone;
    const customerName = customerMeta?.name || founderContact.name;

    const seq = Math.max((huddle.version || 0) + 1, existingOrders.length + 1);
    const shortId =
      huddle.id.length <= 24
        ? huddle.id.replace(/[^a-zA-Z0-9-]/g, '')
        : huddle.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
    const newOrderId = `HDL_${shortId}_${seq}_${now.getTime().toString(36)}`;

    const order = await CashfreeService.createHuddleOrder(huddle, {
      orderId: newOrderId,
      attempt: seq,
      customerEmail,
      customerPhone,
      customerName,
    });

    await this.store.saveOrderId(huddle.id, order.orderId, {
      cfOrderId: order.cfOrderId,
      paymentSessionId: order.paymentSessionId,
      amountPaise: order.orderAmountPaise,
      status: order.orderStatus || 'ACTIVE',
    });

    return {
      orderId: order.orderId,
      cfOrderId: order.cfOrderId,
      paymentSessionId: order.paymentSessionId,
      amountPaise: order.orderAmountPaise,
      payBy: huddle.pay_by,
    };
  }

  /**
   * Processes a verified Cashfree webhook for an HDL_* order after HMAC + timestamp checks.
   * Rule 7: Always confirms order_status === 'PAID' from GET /pg/orders/{order_id} first.
   */
  public static async processWebhookOrder(params: {
    orderId: string;
    paymentId: string;
    payerIdentifier?: string | null;
    sourceIp?: string;
    now?: Date;
  }): Promise<{ status: string; reason?: string; state?: string; splitStatus?: string | null }> {
    const { orderId, paymentId, payerIdentifier, sourceIp, now = new Date() } = params;
    const paymentKey = `HUDDLE_FOUNDER_PAYMENT:${orderId}`;

    // 1. Lookup Huddle by huddle_orders or internal cashfree_order_id binding
    const huddle = await this.store.getHuddleByOrderId(orderId);
    if (!huddle) {
      await this.store.logSecurityAudit({
        eventType: 'unknown_huddle_order_id',
        sourceIp,
        orderIdAttempted: orderId,
        reason: 'Order ID not bound to any Huddle',
      });
      return { status: 'ignored', reason: 'unknown_order' };
    }

    // 2. Idempotency check (already processed replay)
    const alreadyLogged = await this.store.hasLedgerIdempotencyKey(paymentKey);
    const lateRefundKey = `HUDDLE_LATE_REFUND:${orderId}`;
    const alreadyLateRefunded = await this.store.hasLedgerIdempotencyKey(lateRefundKey);
    if (
      alreadyLogged ||
      alreadyLateRefunded ||
      (huddle.paid_at && huddle.state !== 'AGREED') ||
      huddle.split_status === 'REFUNDED' ||
      huddle.split_status === 'RELEASED'
    ) {
      return { status: 'success', reason: 'already_processed', state: huddle.state };
    }

    // 3. Server-side verification via GET /pg/orders/{order_id} (Rule 7)
    const remoteOrder = await CashfreeService.getOrderStatus(orderId);
    if (remoteOrder.orderStatus !== 'PAID') {
      return { status: 'ignored', reason: `order_status_${remoteOrder.orderStatus}` };
    }

    if (remoteOrder.orderCurrency !== 'INR') {
      await this.store.logSecurityAudit({
        eventType: 'currency_mismatch',
        sourceIp,
        orderIdAttempted: orderId,
        reason: `Expected INR, got ${remoteOrder.orderCurrency}`,
      });
      return { status: 'ignored', reason: 'currency_mismatch' };
    }

    const pricePaise = BigInt(huddle.agreed_price_paise || 0);
    const expectedTotalPaise = founderTotal(pricePaise);
    const remoteTotalPaise = parsePaise(remoteOrder.orderAmount);
    if (remoteTotalPaise !== expectedTotalPaise) {
      await this.store.logSecurityAudit({
        eventType: 'amount_mismatch',
        sourceIp,
        orderIdAttempted: orderId,
        reason: `Expected ${expectedTotalPaise} paise, Cashfree returned ${remoteTotalPaise} paise`,
      });
      return { status: 'ignored', reason: 'amount_mismatch' };
    }

    if (this.store.updateOrderStatus) {
      await this.store.updateOrderStatus(orderId, 'PAID');
    }

    // 4. Late payment, ban-closed Huddle, or banned participant -> Refund automatically (F5)
    let participantBanned = false;
    if (this.store === defaultSupabaseStore) {
      try {
        const { AbuseCaseService } = await import('./AbuseCaseService');
        await AbuseCaseService.assertNotBanned(huddle.founder_id);
        const { data: exp } = await supabase
          .from('explorer_profiles')
          .select('user_id, is_banned, pioneer_grade')
          .eq('id', huddle.explorer_id)
          .maybeSingle();
        if (exp?.is_banned || exp?.pioneer_grade === 'SUSPENDED' || exp?.pioneer_grade === 'DELETED') {
          participantBanned = true;
        } else if (exp?.user_id) {
          await AbuseCaseService.assertNotBanned(exp.user_id);
        }
      } catch (banErr) {
        if (banErr instanceof HuddleError && banErr.code === 'USER_BANNED') {
          participantBanned = true;
        }
      }
    }

    const isLate =
      participantBanned ||
      Boolean(huddle.pay_by && now > new Date(huddle.pay_by)) ||
      huddle.state === 'CANCELLED' ||
      Boolean(huddle.paid_at);
    if (isLate) {
      const refundRes = await CashfreeService.refundHuddle(huddle, {
        reason: 'Late payment received after pay_by or cancellation',
        orderIdOverride: orderId,
      });
      await this.store.updateSplitStatus(huddle.id, 'REFUNDED');
      if (huddle.state === 'AGREED' || huddle.state === 'CANCELLED') {
        await HuddleService.transition(
          huddle.id,
          'REFUNDED',
          'WEBHOOK',
          { split_status: 'REFUNDED', paid_at: huddle.paid_at || now.toISOString() },
          { reason: 'LATE_PAYMENT_REFUNDED', orderId, paymentId }
        );
      }
      await this.store.recordLedgerEntry({
        entryType: 'HUDDLE_REFUND',
        direction: 'CREDIT',
        amountPaise: expectedTotalPaise,
        userId: huddle.founder_id,
        referenceType: 'HUDDLE',
        referenceId: huddle.id,
        idempotencyKey: lateRefundKey,
        status: 'COMPLETED',
        metadata: { cashfree_order_id: orderId, cashfree_payment_id: paymentId, refund_id: refundRes.refundId },
      });
      const founderEmail = await HuddleService.resolveUserEmail(huddle.founder_id);
      if (founderEmail) {
        NotificationService.send({
          type: 'HUDDLE_REFUNDED',
          recipientEmail: founderEmail,
          data: { huddleId: huddle.id, reason: 'Late payment automatically refunded' },
        }).catch(() => {});
      }

      // C1: Record payer hash only AFTER late refund is saved; never fail refund on hash/DB error
      await this.recordPayerHashSafely(huddle, orderId, payerIdentifier, sourceIp);

      return { status: 'refunded', reason: 'late_payment', state: 'REFUNDED', splitStatus: 'REFUNDED' };
    }

    if (huddle.state !== 'AGREED') {
      return { status: 'ignored', reason: `invalid_state_${huddle.state}` };
    }

    // 5. Confirm payment, set hold_expires_at (45-day cap), transition AGREED -> SCHEDULED or OPEN
    const nowIso = now.toISOString();
    const holdExpiresAt = new Date(now.getTime() + HUDDLE_HOLD_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const startsImmediately = !huddle.starts_at || new Date(huddle.starts_at) <= now;
    const durationMin = huddle.agreed_duration_minutes || 60;
    const closesAt = startsImmediately
      ? new Date(now.getTime() + durationMin * 60 * 1000).toISOString()
      : null;
    const targetState = startsImmediately ? 'OPEN' : 'SCHEDULED';

    await HuddleService.transition(
      huddle.id,
      targetState,
      'WEBHOOK',
      {
        cashfree_order_id: orderId,
        paid_at: nowIso,
        hold_expires_at: holdExpiresAt,
        split_status: 'HELD',
        ...(startsImmediately ? { starts_at: nowIso, closes_at: closesAt } : {}),
      },
      { cashfreeOrderId: orderId, cashfreePaymentId: paymentId, holdExpiresAt }
    );

    const fFee = founderFee(pricePaise);
    const gstFee = gstOn(fFee);

    await this.store.recordLedgerEntry({
      entryType: 'HUDDLE_FOUNDER_PAYMENT',
      direction: 'DEBIT',
      amountPaise: expectedTotalPaise,
      userId: huddle.founder_id,
      referenceType: 'HUDDLE',
      referenceId: huddle.id,
      idempotencyKey: paymentKey,
      status: 'COMPLETED',
      metadata: { cashfree_order_id: orderId, cashfree_payment_id: paymentId },
    });

    await this.store.recordLedgerEntry({
      entryType: 'HUDDLE_FOUNDER_FEE',
      direction: 'CREDIT',
      amountPaise: fFee,
      userId: PLATFORM_SYSTEM_ID,
      referenceType: 'HUDDLE',
      referenceId: huddle.id,
      idempotencyKey: `HUDDLE_FOUNDER_FEE:${orderId}`,
      status: 'COMPLETED',
      metadata: { cashfree_order_id: orderId, founder_id: huddle.founder_id },
    });

    await this.store.recordLedgerEntry({
      entryType: 'HUDDLE_GST_ON_FEE',
      direction: 'CREDIT',
      amountPaise: gstFee,
      userId: PLATFORM_SYSTEM_ID,
      referenceType: 'HUDDLE',
      referenceId: huddle.id,
      idempotencyKey: `HUDDLE_GST_ON_FEE:${orderId}`,
      status: 'COMPLETED',
      metadata: { cashfree_order_id: orderId, founder_id: huddle.founder_id },
    });

    if (targetState === 'OPEN') {
      const { founderEmail, explorerEmail } = await HuddleService.resolveParticipantEmails(huddle);
      if (founderEmail) {
        NotificationService.send({ type: 'HUDDLE_OPEN', recipientEmail: founderEmail, data: { huddleId: huddle.id } }).catch(() => {});
      }
      if (explorerEmail) {
        NotificationService.send({ type: 'HUDDLE_OPEN', recipientEmail: explorerEmail, data: { huddleId: huddle.id } }).catch(() => {});
      }
    }

    // C1: Record payer hash only AFTER payment confirmation & ledger entries succeed
    await this.recordPayerHashSafely(huddle, orderId, payerIdentifier, sourceIp);

    return { status: 'success', state: targetState, splitStatus: 'HELD' };
  }

  /**
   * C1: Safe non-blocking payer hash persistence; logs security_audit_log without raw payer ID on failure.
   */
  private static async recordPayerHashSafely(
    huddle: HuddleRow,
    orderId: string,
    payerIdentifier?: string | null,
    sourceIp?: string
  ): Promise<void> {
    if (!this.store.recordPayerHash) return;
    try {
      let rawPayerCandidate = payerIdentifier || null;
      if (!rawPayerCandidate) {
        const payments = await CashfreeService.getOrderPayments(orderId);
        rawPayerCandidate = CashfreeService.extractPayerIdentifier(payments);
      }
      if (!rawPayerCandidate) return;

      const payerHash = IdentityHashService.isSha256Hex(rawPayerCandidate)
        ? rawPayerCandidate.trim().toLowerCase()
        : IdentityHashService.hashPayer(rawPayerCandidate);

      await this.store.recordPayerHash({
        huddleId: huddle.id,
        orderId,
        founderId: huddle.founder_id,
        explorerId: huddle.explorer_id,
        payerHash,
      });
    } catch (err: any) {
      try {
        await this.store.logSecurityAudit({
          eventType: 'huddle_payer_hash_record_failed',
          sourceIp,
          orderIdAttempted: orderId,
          reason: String(err?.message || 'Payer hash recording failed').slice(0, 200),
          metadata: { huddleId: huddle.id },
        });
      } catch {
        // Never allow audit logging failure to fail confirmed payment/refund webhook
      }
    }
  }

  /**
   * C1: Idempotent retry helper for recording a Huddle's hashed payer identifier.
   */
  public static async retryRecordPayerHash(params: {
    huddleId: string;
    orderId: string;
    founderId: string;
    explorerId: string;
    payerIdentifier?: string | null;
  }): Promise<{ saved: boolean }> {
    if (!this.store.recordPayerHash) {
      return { saved: false };
    }
    let rawCandidate = params.payerIdentifier || null;
    if (!rawCandidate) {
      const payments = await CashfreeService.getOrderPayments(params.orderId);
      rawCandidate = CashfreeService.extractPayerIdentifier(payments);
    }
    if (!rawCandidate) {
      return { saved: false };
    }
    const payerHash = IdentityHashService.isSha256Hex(rawCandidate)
      ? rawCandidate.trim().toLowerCase()
      : IdentityHashService.hashPayer(rawCandidate);
    await this.store.recordPayerHash({
      huddleId: params.huddleId,
      orderId: params.orderId,
      founderId: params.founderId,
      explorerId: params.explorerId,
      payerHash,
    });
    return { saved: true };
  }

  /**
   * Idempotent split release helper for COMPLETED paid Huddles (Rule 1 + Rule 6).
   */
  public static async releaseSplitSafely(
    huddleId: string,
    netPayoutPaise?: bigint
  ) {
    const huddle = await this.store.getHuddleById(huddleId);
    if (!huddle) {
      throw new HuddleError(404, 'HUDDLE_NOT_FOUND', `Huddle not found: ${huddleId}`);
    }
    if (huddle.split_status === 'FRAUD_HOLD') {
      throw new HuddleError(
        409,
        'FRAUD_HOLD',
        'Payout release is held pending an active payment fraud investigation'
      );
    }
    const vendorId = await this.store.getExplorerVendorId(huddle.explorer_id);
    const res = await CashfreeService.releaseHuddleSplit(huddle, {
      vendorId,
      netPayoutPaise,
    });
    if (res.splitStatus === 'RELEASED' && huddle.split_status !== 'RELEASED') {
      await this.store.updateSplitStatus(huddle.id, 'RELEASED');
    }
    return res;
  }

  /**
   * Idempotent & recoverable full refund helper (Issue 11: handles half-finished refunds).
   */
  public static async refundSafely(
    huddleId: string,
    actor: HuddleActor,
    reason?: string
  ) {
    const huddle = await this.store.getHuddleById(huddleId);
    if (!huddle) {
      throw new HuddleError(404, 'HUDDLE_NOT_FOUND', `Huddle not found: ${huddleId}`);
    }

    let orderIdOverride: string | undefined;
    if (!huddle.cashfree_order_id && this.store.listOrdersForHuddle) {
      const orders = await this.store.listOrdersForHuddle(huddle.id);
      const paid = orders.find((o) => o.status === 'PAID') || orders[0];
      orderIdOverride = paid?.orderId;
    }

    let res: Awaited<ReturnType<typeof CashfreeService.refundHuddle>>;
    try {
      res = await CashfreeService.refundHuddle(huddle, { reason, orderIdOverride });
    } catch (err: any) {
      if (this.store === defaultSupabaseStore) {
        await HuddleRefundRetryService.recordFailure(
          huddleId,
          err?.message || 'Cashfree refund error',
          actor,
          reason
        );
      }
      throw err;
    }

    if (res.splitStatus === 'REFUNDED') {
      if (huddle.split_status !== 'REFUNDED') {
        await this.store.updateSplitStatus(huddle.id, 'REFUNDED');
      }

      if (
        huddle.state === 'AGREED' ||
        huddle.state === 'SCHEDULED' ||
        huddle.state === 'OPEN' ||
        huddle.state === 'CLOSED_AWAITING_NOTE' ||
        huddle.state === 'DISPUTED' ||
        huddle.state === 'CANCELLED'
      ) {
        await HuddleService.transition(
          huddle.id,
          'REFUNDED',
          actor,
          { split_status: 'REFUNDED' },
          { reason: reason || 'FULL_REFUND', refundId: res.refundId }
        );
      }

      const refundKey = `HUDDLE_REFUND:${huddle.id}`;
      const hasRefundLedger = await this.store.hasLedgerIdempotencyKey(refundKey);
      if (!hasRefundLedger) {
        const totalPaise = founderTotal(BigInt(huddle.agreed_price_paise || 0));
        await this.store.recordLedgerEntry({
          entryType: 'HUDDLE_REFUND',
          direction: 'CREDIT',
          amountPaise: totalPaise,
          userId: huddle.founder_id,
          referenceType: 'HUDDLE',
          referenceId: huddle.id,
          idempotencyKey: refundKey,
          status: 'COMPLETED',
          metadata: { reason: reason || 'FULL_REFUND', refund_id: res.refundId },
        });
      }

      if (this.store === defaultSupabaseStore) {
        await HuddleRefundRetryService.markSucceeded(huddle.id);
      }
    }

    return res;
  }
}
