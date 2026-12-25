import crypto from 'crypto';
import { supabase } from '../config/supabase';
import {
  assertCashfreeStartupConfig,
  isCashfreeMockEnabled,
  isDeferredHoldConfirmed,
  isProductionEnvironment,
} from '../config/featureFlags';
import { explorerGross, founderTotal } from './HuddleMoney';
import { HuddleError, HuddleRow } from './HuddleService';

export interface CreateCashfreeOrderInput {
  orderId: string;
  orderAmountPaise: bigint;
  customerDetails: {
    customerId: string;
    customerEmail?: string;
    customerPhone?: string;
    customerName?: string;
  };
  orderNote?: string;
  returnUrl?: string;
}

export interface CashfreeOrderResponse {
  cfOrderId: string;
  orderId: string;
  paymentSessionId: string;
  orderStatus: string;
  orderAmount: number;
}

export interface CashfreeOrderStatusResult {
  orderId: string;
  cfOrderId?: string;
  orderStatus: string;
  orderAmount: number;
  orderCurrency: string;
}

export interface CashfreeSplitReleaseResult {
  status: 'RELEASED' | 'ALREADY_RELEASED' | 'NOOP_FREE';
  splitStatus: 'RELEASED' | null;
  idempotent: boolean;
  amountPaise: string;
}

export interface CashfreeRefundResult {
  status: 'REFUNDED' | 'ALREADY_REFUNDED' | 'NOOP_FREE';
  splitStatus: 'REFUNDED' | null;
  idempotent: boolean;
  refundId?: string;
  amountPaise: string;
}

export function assertPaidHuddlesAllowedInEnvironment(): void {
  assertCashfreeStartupConfig();
  if (isProductionEnvironment() && !isDeferredHoldConfirmed()) {
    throw new HuddleError(
      503,
      'DEFERRED_HOLD_UNCONFIRMED',
      'Paid Huddles are blocked in production until Cashfree Easy Split Deferred Settlement hold is confirmed (CASHFREE_DEFERRED_HOLD_CONFIRMED=true). Free Huddles remain available.'
    );
  }
}

export class CashfreeService {
  private static httpFetch: typeof fetch = fetch;
  private static mockOrderStatuses = new Map<string, CashfreeOrderStatusResult>();
  private static mockOrderPayments = new Map<string, any[]>();
  private static mockReleasedHuddles = new Set<string>();
  private static mockRefundedHuddles = new Set<string>();

  public static setHttpFetch(customFetch: typeof fetch): void {
    this.httpFetch = customFetch;
  }

  public static resetHttpFetch(): void {
    this.httpFetch = fetch;
  }

  public static setMockOrderStatus(orderId: string, status: CashfreeOrderStatusResult): void {
    this.mockOrderStatuses.set(orderId, status);
  }

  public static setMockOrderPayments(orderId: string, payments: any[]): void {
    this.mockOrderPayments.set(orderId, payments);
  }

  public static clearMockState(): void {
    this.mockOrderStatuses.clear();
    this.mockOrderPayments.clear();
    this.mockReleasedHuddles.clear();
    this.mockRefundedHuddles.clear();
  }

  private static getBaseUrl(): string {
    const env = process.env.CASHFREE_ENV || 'SANDBOX';
    return env.toUpperCase() === 'PRODUCTION'
      ? 'https://api.cashfree.com/pg'
      : 'https://sandbox.cashfree.com/pg';
  }

  private static getAppId(): string {
    return (process.env.CASHFREE_APP_ID || '').trim();
  }

  private static getSecretKey(): string {
    return (process.env.CASHFREE_SECRET_KEY || '').trim();
  }

  private static getWebhookSecret(): string {
    return process.env.CASHFREE_WEBHOOK_SECRET || process.env.CASHFREE_SECRET_KEY || '';
  }

  private static isPlaceholderCredential(value: string): boolean {
    return (
      !value ||
      value === 'your-cashfree-app-id' ||
      value === 'your-cashfree-secret-key' ||
      value === 'TEST_APP_ID'
    );
  }

  /**
   * Rule 2: Mock mode must only run when CASHFREE_MOCK === 'true' (and never in production).
   * Missing credentials must ALWAYS throw instead of silently falling back to mock.
   */
  private static resolveHuddleCredentials(): {
    mock: boolean;
    appId: string;
    secretKey: string;
    baseUrl: string;
  } {
    assertCashfreeStartupConfig();

    if (isCashfreeMockEnabled()) {
      return {
        mock: true,
        appId: 'mock',
        secretKey: 'mock',
        baseUrl: this.getBaseUrl(),
      };
    }

    const appId = this.getAppId();
    const secretKey = this.getSecretKey();
    if (this.isPlaceholderCredential(appId) || this.isPlaceholderCredential(secretKey)) {
      throw new HuddleError(
        500,
        'CASHFREE_CREDENTIALS_MISSING',
        'CASHFREE_APP_ID and CASHFREE_SECRET_KEY are required (set real sandbox keys or set CASHFREE_MOCK=true in non-production).'
      );
    }

    return {
      mock: false,
      appId,
      secretKey,
      baseUrl: this.getBaseUrl(),
    };
  }

  /**
   * Creates a legacy Sprint order with Cashfree PG.
   */
  public static async createOrder(input: CreateCashfreeOrderInput): Promise<CashfreeOrderResponse> {
    const appId = this.getAppId();
    const secretKey = this.getSecretKey();

    const amountMajor = Number(input.orderAmountPaise) / 100;

    if (!appId || !secretKey || appId.startsWith('mock') || appId === 'TEST_APP_ID') {
      console.log('[CashfreeService] Using Sandbox Simulated Order for development/test');
      return {
        cfOrderId: `cf_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
        orderId: input.orderId,
        paymentSessionId: `session_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`,
        orderStatus: 'ACTIVE',
        orderAmount: amountMajor,
      };
    }

    const url = `${this.getBaseUrl()}/orders`;
    const payload = {
      order_id: input.orderId,
      order_amount: amountMajor,
      order_currency: 'USD',
      customer_details: {
        customer_id: input.customerDetails.customerId,
        customer_email: input.customerDetails.customerEmail || 'founder@neesh.ai',
        customer_phone: input.customerDetails.customerPhone || '9999999999',
        customer_name: input.customerDetails.customerName || 'Neesh Founder',
      },
      order_meta: {
        return_url: input.returnUrl || 'https://neesh.ai/payment/status?order_id={order_id}',
      },
      order_note: input.orderNote || 'Neesh Sprint Day Purchase',
    };

    const response = await this.httpFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': '2026-01-01',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[CashfreeService] Cashfree create order failed:', response.status, errText);
      throw new Error(`Cashfree Order Creation Failed (${response.status}): ${errText}`);
    }

    const data: any = await response.json();
    return {
      cfOrderId: data.cf_order_id,
      orderId: data.order_id,
      paymentSessionId: data.payment_session_id,
      orderStatus: data.order_status,
      orderAmount: data.order_amount,
    };
  }

  /**
   * Creates a Cashfree PG order for a paid Huddle (Rule 1: Split After Payment, NO order_splits here).
   */
  public static async createHuddleOrder(
    huddle: HuddleRow,
    options?: {
      orderId?: string;
      attempt?: number;
      customerEmail?: string;
      customerPhone?: string;
      customerName?: string;
      returnUrl?: string;
    }
  ): Promise<CashfreeOrderResponse & { orderAmountPaise: string }> {
    assertPaidHuddlesAllowedInEnvironment();
    const creds = this.resolveHuddleCredentials();

    if (huddle.is_free) {
      throw new HuddleError(400, 'HUDDLE_IS_FREE', 'Free Huddles do not require payment');
    }

    const pricePaise = BigInt(huddle.agreed_price_paise || 0);
    if (pricePaise <= 0n) {
      throw new HuddleError(400, 'INVALID_HUDDLE_PRICE', 'Huddle agreed_price_paise must be positive');
    }

    const url = `${creds.baseUrl}/orders`;
    const emailClean = (options?.customerEmail || '').trim();
    const phoneClean = (options?.customerPhone || '').replace(/^\+91/, '').replace(/\D/g, '');
    if (
      !emailClean ||
      emailClean === 'founder@neesh.ai' ||
      emailClean === 'user@example.com'
    ) {
      throw new HuddleError(400, 'CUSTOMER_EMAIL_REQUIRED', 'Founder real email is required before creating Cashfree order');
    }
    if (!/^[6-9]\d{9}$/.test(phoneClean)) {
      throw new HuddleError(400, 'CUSTOMER_PHONE_REQUIRED', 'Founder valid 10-digit mobile number is required before creating Cashfree order');
    }

    const totalPaise = founderTotal(pricePaise);
    const amountMajor = Number(totalPaise) / 100;
    const attempt = options?.attempt ?? (huddle.version || 0) + 1;
    const orderId = options?.orderId || `HDL_${huddle.id}_${attempt}`;

    if (creds.mock) {
      const simulated: CashfreeOrderResponse = {
        cfOrderId: `cf_hdl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        orderId,
        paymentSessionId: `session_hdl_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        orderStatus: 'ACTIVE',
        orderAmount: amountMajor,
      };
      this.mockOrderStatuses.set(orderId, {
        orderId,
        cfOrderId: simulated.cfOrderId,
        orderStatus: 'ACTIVE',
        orderAmount: amountMajor,
        orderCurrency: 'INR',
      });
      return { ...simulated, orderAmountPaise: totalPaise.toString() };
    }

    // Rule 1: Do NOT attach order_splits here — use Split After Payment upon COMPLETED.
    const payload = {
      order_id: orderId,
      order_amount: amountMajor,
      order_currency: 'INR',
      customer_details: {
        customer_id: huddle.founder_id,
        customer_email: emailClean,
        customer_phone: phoneClean,
        customer_name: (options?.customerName || emailClean.split('@')[0]).slice(0, 100),
      },
      order_meta: {
        return_url: options?.returnUrl || `https://neesh.ai/huddles/${huddle.id}/pay?order_id={order_id}`,
      },
      order_note: `Neesh Huddle ${huddle.id}`,
    };

    const response = await this.httpFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
        'x-api-version': '2026-01-01',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new HuddleError(502, 'CASHFREE_ORDER_FAILED', `Cashfree Huddle order failed (${response.status}): ${errText}`);
    }

    const data: any = await response.json();
    return {
      cfOrderId: data.cf_order_id,
      orderId: data.order_id || orderId,
      paymentSessionId: data.payment_session_id,
      orderStatus: data.order_status,
      orderAmount: Number(data.order_amount),
      orderAmountPaise: totalPaise.toString(),
    };
  }

  /**
   * Rule 7: Server-side order status verification against GET /pg/orders/{order_id}.
   */
  public static async getOrderStatus(orderId: string): Promise<CashfreeOrderStatusResult> {
    const creds = this.resolveHuddleCredentials();

    if (creds.mock) {
      const mockRow = this.mockOrderStatuses.get(orderId);
      if (!mockRow) {
        return {
          orderId,
          orderStatus: 'NOT_FOUND',
          orderAmount: 0,
          orderCurrency: 'INR',
        };
      }
      return { ...mockRow };
    }

    const url = `${creds.baseUrl}/orders/${encodeURIComponent(orderId)}`;
    const response = await this.httpFetch(url, {
      method: 'GET',
      headers: {
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
        'x-api-version': '2026-01-01',
      },
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new HuddleError(502, 'CASHFREE_ORDER_LOOKUP_FAILED', `Cashfree getOrder failed (${response.status}): ${errText}`);
    }

    const data: any = await response.json();
    return {
      orderId: data.order_id || orderId,
      cfOrderId: data.cf_order_id,
      orderStatus: data.order_status,
      orderAmount: Number(data.order_amount || 0),
      orderCurrency: data.order_currency || 'INR',
    };
  }

  /**
   * Rule 1 & Rule 6: Idempotent Easy Split After Payment release, only when COMPLETED
   * and never allowed if already refunded. Uses Huddle ID as x-idempotency-key.
   */
  public static async releaseHuddleSplit(
    huddle: HuddleRow,
    options: { vendorId?: string | null; netPayoutPaise?: bigint }
  ): Promise<CashfreeSplitReleaseResult> {
    if (huddle.is_free) {
      return { status: 'NOOP_FREE', splitStatus: null, idempotent: true, amountPaise: '0' };
    }

    const agreedPaise = BigInt(huddle.agreed_price_paise || 0);
    const payoutPaise = options.netPayoutPaise ?? explorerGross(agreedPaise);

    if (huddle.split_status === 'REFUNDED' || huddle.state === 'REFUNDED' || this.mockRefundedHuddles.has(huddle.id)) {
      throw new HuddleError(
        409,
        'SPLIT_ALREADY_REFUNDED',
        'Cannot release split for a Huddle that has already been refunded'
      );
    }

    if (huddle.split_status === 'RELEASED' || this.mockReleasedHuddles.has(huddle.id)) {
      return {
        status: 'ALREADY_RELEASED',
        splitStatus: 'RELEASED',
        idempotent: true,
        amountPaise: payoutPaise.toString(),
      };
    }

    if (huddle.state !== 'COMPLETED') {
      throw new HuddleError(
        409,
        'HUDDLE_NOT_COMPLETED',
        `Cannot release split while Huddle is in state '${huddle.state}' (must be COMPLETED)`
      );
    }

    if (!huddle.cashfree_order_id) {
      throw new HuddleError(400, 'MISSING_ORDER_ID', 'Huddle is missing cashfree_order_id');
    }

    if (!options.vendorId) {
      throw new HuddleError(400, 'MISSING_VENDOR_ID', 'Explorer is missing cashfree_vendor_id');
    }

    const creds = this.resolveHuddleCredentials();
    if (creds.mock) {
      this.mockReleasedHuddles.add(huddle.id);
      return {
        status: 'RELEASED',
        splitStatus: 'RELEASED',
        idempotent: false,
        amountPaise: payoutPaise.toString(),
      };
    }

    const url = `${creds.baseUrl}/easy-split/orders/${encodeURIComponent(huddle.cashfree_order_id)}/split`;
    const payload = {
      split: [
        {
          vendor_id: options.vendorId,
          amount: Number(payoutPaise) / 100,
        },
      ],
      disable_split: false,
    };

    const response = await this.httpFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
        'x-api-version': '2026-01-01',
        'x-idempotency-key': huddle.id,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new HuddleError(502, 'CASHFREE_SPLIT_RELEASE_FAILED', `Cashfree split release failed (${response.status}): ${errText}`);
    }

    return {
      status: 'RELEASED',
      splitStatus: 'RELEASED',
      idempotent: false,
      amountPaise: payoutPaise.toString(),
    };
  }

  /**
   * Rule 6: Idempotent full Huddle refund (including fee + GST).
   * Forbidden once the Explorer split has been released. Uses Huddle ID as x-idempotency-key.
   */
  public static async refundHuddle(
    huddle: HuddleRow,
    options?: { reason?: string; orderIdOverride?: string }
  ): Promise<CashfreeRefundResult> {
    if (huddle.is_free) {
      return { status: 'NOOP_FREE', splitStatus: null, idempotent: true, amountPaise: '0' };
    }

    if (huddle.state === 'COMPLETED') {
      throw new HuddleError(
        409,
        'HUDDLE_ALREADY_COMPLETED',
        'Cannot refund a Huddle that is already COMPLETED'
      );
    }

    const totalPaise = founderTotal(BigInt(huddle.agreed_price_paise || 0));
    const refundId = `rfnd_${huddle.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`;

    if (huddle.split_status === 'RELEASED' || this.mockReleasedHuddles.has(huddle.id)) {
      throw new HuddleError(
        409,
        'SPLIT_ALREADY_RELEASED',
        'Cannot refund a Huddle whose Explorer split has already been released'
      );
    }

    if (huddle.split_status === 'REFUNDED' || this.mockRefundedHuddles.has(huddle.id)) {
      return {
        status: 'ALREADY_REFUNDED',
        splitStatus: 'REFUNDED',
        idempotent: true,
        refundId,
        amountPaise: totalPaise.toString(),
      };
    }

    const orderIdToRefund = options?.orderIdOverride || huddle.cashfree_order_id;
    if (!orderIdToRefund) {
      throw new HuddleError(400, 'MISSING_ORDER_ID', 'Huddle is missing cashfree_order_id');
    }

    const creds = this.resolveHuddleCredentials();
    if (creds.mock) {
      this.mockRefundedHuddles.add(huddle.id);
      return {
        status: 'REFUNDED',
        splitStatus: 'REFUNDED',
        idempotent: false,
        refundId,
        amountPaise: totalPaise.toString(),
      };
    }

    const url = `${creds.baseUrl}/orders/${encodeURIComponent(orderIdToRefund)}/refunds`;
    const payload = {
      refund_amount: Number(totalPaise) / 100,
      refund_id: refundId,
      refund_note: (options?.reason || 'Neesh Huddle full refund').slice(0, 250),
      refund_speed: 'STANDARD',
    };

    const response = await this.httpFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
        'x-api-version': '2026-01-01',
        'x-idempotency-key': huddle.id,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text();
      if (response.status === 409 || /already.*refund|duplicate refund/i.test(errText)) {
        return {
          status: 'ALREADY_REFUNDED',
          splitStatus: 'REFUNDED',
          idempotent: true,
          refundId,
          amountPaise: totalPaise.toString(),
        };
      }
      throw new HuddleError(502, 'CASHFREE_REFUND_FAILED', `Cashfree refund failed (${response.status}): ${errText}`);
    }

    return {
      status: 'REFUNDED',
      splitStatus: 'REFUNDED',
      idempotent: false,
      refundId,
      amountPaise: totalPaise.toString(),
    };
  }

  private static isMaskedIdentifier(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed) return true;
    return /x{3,}|\*{3,}/i.test(trimmed);
  }

  /**
   * Fetches payment attempts for an order via GET /pg/orders/{order_id}/payments (B7).
   */
  public static async getOrderPayments(orderId: string): Promise<any[]> {
    const creds = this.resolveHuddleCredentials();
    if (creds.mock) {
      return this.mockOrderPayments.get(orderId) || [];
    }

    const url = `${creds.baseUrl}/orders/${encodeURIComponent(orderId)}/payments`;
    const response = await this.httpFetch(url, {
      method: 'GET',
      headers: {
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
        'x-api-version': '2026-01-01',
      },
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new HuddleError(502, 'CASHFREE_PAYMENTS_FETCH_FAILED', `Cashfree getOrderPayments failed (${response.status}): ${errText}`);
    }

    const data: any = await response.json();
    return Array.isArray(data) ? data : [];
  }

  /**
   * Extracts a usable, unmasked payer identifier candidate from Cashfree payment payload
   * (e.g., UPI VPA `upi.upi_id` or card PAR/hash). Ignores masked values such as XXXXXXX6024.
   * Callers must hash the returned candidate via IdentityHashService.hashPayer() before storage.
   */
  public static extractPayerIdentifier(paymentPayload: any): string | null {
    if (!paymentPayload || typeof paymentPayload !== 'object') return null;
    if (Array.isArray(paymentPayload)) {
      const preferred =
        paymentPayload.find((p) => String(p?.payment_status || '').toUpperCase() === 'SUCCESS') || paymentPayload[0];
      return preferred ? this.extractPayerIdentifier(preferred) : null;
    }
    const pm = paymentPayload.payment_method || paymentPayload;
    const upiId = pm?.upi?.upi_id || paymentPayload?.upi?.upi_id;
    if (typeof upiId === 'string') {
      const trimmed = upiId.trim().toLowerCase();
      if (trimmed.includes('@') && !this.isMaskedIdentifier(trimmed)) {
        return `upi:${trimmed}`;
      }
    }
    const cardToken = pm?.card?.card_number_hash || pm?.card?.par;
    if (typeof cardToken === 'string') {
      const trimmed = cardToken.trim().toLowerCase();
      if (trimmed.length > 0 && !this.isMaskedIdentifier(trimmed)) {
        return `card:${trimmed}`;
      }
    }
    return null;
  }

  /**
   * Verifies the Cashfree webhook signature strictly using:
   * base64(HMAC_SHA256(timestamp + rawBody, clientSecret))
   * Rejects body-only and hex signatures.
   */
  public static verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string | undefined,
    timestampHeader?: string,
    secretOverride?: string
  ): boolean {
    if (!signatureHeader || !rawBody || !timestampHeader) {
      return false;
    }

    const secret = secretOverride || this.getWebhookSecret();
    if (!secret) {
      console.warn('[CashfreeService] Warning: Webhook secret not configured');
      return false;
    }

    try {
      const hmac = crypto.createHmac('sha256', secret);
      hmac.update(`${timestampHeader}${rawBody}`);
      const computedBase64 = hmac.digest('base64');

      const sigClean = signatureHeader.trim();
      return (
        sigClean.length === computedBase64.length &&
        crypto.timingSafeEqual(Buffer.from(sigClean), Buffer.from(computedBase64))
      );
    } catch (err) {
      console.error('[CashfreeService] Signature verification exception:', err);
      return false;
    }
  }

  /**
   * Verifies that the x-webhook-timestamp header is within 300 seconds of the server time.
   */
  public static verifyWebhookTimestamp(
    timestampHeader: string | undefined,
    currentServerTimeSeconds?: number
  ): boolean {
    if (!timestampHeader) {
      return false;
    }

    const ts = Number(timestampHeader);
    if (isNaN(ts) || ts <= 0) {
      return false;
    }

    const webhookSeconds = ts > 10000000000 ? Math.floor(ts / 1000) : ts;
    const nowSeconds =
      currentServerTimeSeconds !== undefined
        ? currentServerTimeSeconds
        : Math.floor(Date.now() / 1000);

    const diff = Math.abs(nowSeconds - webhookSeconds);
    return diff <= 300;
  }

  /**
   * Logs a security anomaly to the security_audit_log table.
   */
  public static async logSecurityAudit(params: {
    eventType: string;
    sourceIp?: string;
    orderIdAttempted?: string;
    reason?: string;
    metadata?: Record<string, any>;
  }): Promise<void> {
    try {
      await supabase.from('security_audit_log').insert({
        event_type: params.eventType,
        source_ip: params.sourceIp || null,
        order_id_attempted: params.orderIdAttempted || null,
        reason: params.reason || null,
        metadata: params.metadata || {},
      });
      console.log(`[CashfreeService:SecurityAudit] ${params.eventType} logged for order ${params.orderIdAttempted}`);
    } catch (err) {
      console.error('[CashfreeService] Failed to write security audit log:', err);
    }
  }

  /**
   * Determines whether Cashfree vendor data indicates verified ACTIVE KYC.
   */
  private static evaluateVendorKyc(data: any): {
    panVerified: boolean;
    kycStatus: 'PENDING' | 'VERIFIED' | 'FAILED';
    verifiedName: string | null;
  } {
    const status = String(data?.status || '').toUpperCase();
    const kycState = String(
      data?.kyc_details?.status ||
      data?.kyc_status ||
      data?.verification_status ||
      ''
    ).toUpperCase();

    // Only accept a verified name returned directly by Cashfree KYC/bank verification; never user-submitted data.name
    const verifiedNameRaw =
      data?.kyc_details?.name_on_pan ||
      data?.kyc_details?.pan_verified_name ||
      data?.upi?.name_at_bank ||
      data?.bank?.name_at_bank ||
      null;
    const verifiedName =
      typeof verifiedNameRaw === 'string' && verifiedNameRaw.trim().length > 0
        ? verifiedNameRaw.trim()
        : null;

    if (status === 'BLOCKED' || status === 'DELETED' || kycState === 'REJECTED' || kycState === 'FAILED') {
      return { panVerified: false, kycStatus: 'FAILED', verifiedName };
    }
    const kycConfirmed =
      kycState === 'VERIFIED' ||
      kycState === 'APPROVED' ||
      kycState === 'ACTIVE' ||
      (kycState === '' && data?.verify_account !== false && status === 'ACTIVE');

    if (status === 'ACTIVE' && kycConfirmed) {
      return { panVerified: true, kycStatus: 'VERIFIED', verifiedName };
    }
    return { panVerified: false, kycStatus: 'PENDING', verifiedName };
  }

  /**
   * Registers or updates an Explorer as an Easy Split vendor in Cashfree Sandbox
   * and evaluates PAN KYC. Never marks panVerified=true unless Cashfree reports ACTIVE + verified.
   */
  public static async registerExplorerVendorPan(params: {
    explorerId: string;
    existingVendorId?: string | null;
    pan: string;
    name?: string;
    email?: string;
    phone?: string;
    upiId?: string | null;
  }): Promise<{
    vendorId: string;
    panLast4: string;
    panVerified: boolean;
    kycStatus: 'PENDING' | 'VERIFIED' | 'FAILED';
    verifiedName: string | null;
  }> {
    const creds = this.resolveHuddleCredentials();
    const cleanPan = (params.pan || '').trim().toUpperCase();
    const panLast4 = cleanPan.slice(-4);
    const vendorId =
      params.existingVendorId ||
      `neesh_exp_${params.explorerId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`;

    const emailClean = (params.email || '').trim();
    const phoneClean = (params.phone || '').replace(/^\+91/, '').replace(/\D/g, '');
    if (!emailClean || emailClean === 'explorer@neesh.ai' || emailClean === 'user@example.com') {
      throw new HuddleError(400, 'EMAIL_REQUIRED', 'A valid Explorer email is required for vendor KYC');
    }
    if (!/^[6-9]\d{9}$/.test(phoneClean)) {
      throw new HuddleError(400, 'VALID_PHONE_REQUIRED', 'A valid 10-digit Indian phone number is required for vendor KYC');
    }

    if (creds.mock) {
      // Never invent a verified name in mock mode; return null so admin name review triggers unless verified
      return {
        vendorId,
        panLast4,
        panVerified: true,
        kycStatus: 'VERIFIED',
        verifiedName: null,
      };
    }

    const url = `${creds.baseUrl}/easy-split/vendors`;
    const payload: Record<string, any> = {
      vendor_id: vendorId,
      status: 'ACTIVE',
      name: (params.name || emailClean.split('@')[0]).slice(0, 100),
      email: emailClean,
      phone: phoneClean,
      verify_account: true,
      dashboard_access: false,
      schedule_option: 1,
      kyc_details: {
        account_type: 'INDIVIDUAL',
        business_type: 'Education',
        pan: cleanPan,
      },
    };

    if (params.upiId) {
      payload.upi = {
        vpa: params.upiId,
        account_holder: (params.name || emailClean.split('@')[0]).slice(0, 100),
      };
    }

    const response = await this.httpFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
        'x-api-version': '2026-01-01',
      },
      body: JSON.stringify(payload),
    });

    if (response.status === 409) {
      const existing = await this.getVendorKycStatus(vendorId);
      return {
        vendorId,
        panLast4,
        panVerified: existing.panVerified,
        kycStatus: existing.kycStatus,
        verifiedName: existing.verifiedName,
      };
    }

    if (!response.ok) {
      const errText = await response.text();
      console.error(`[CashfreeService] Vendor KYC failed for vendor ${vendorId}: status=${response.status}`);
      throw new Error(`Cashfree Vendor KYC Failed (${response.status}): ${errText}`);
    }

    const data: any = await response.json().catch(() => ({}));
    const evaluated = this.evaluateVendorKyc(data);
    return {
      vendorId: data?.vendor_id || vendorId,
      panLast4,
      panVerified: evaluated.panVerified,
      kycStatus: evaluated.kycStatus,
      verifiedName: evaluated.verifiedName,
    };
  }

  /**
   * Polls Cashfree GET /easy-split/vendors/{vendor_id} for pending vendor PAN KYC updates.
   */
  public static async getVendorKycStatus(vendorId: string): Promise<{
    panVerified: boolean;
    kycStatus: 'PENDING' | 'VERIFIED' | 'FAILED';
    verifiedName: string | null;
  }> {
    const creds = this.resolveHuddleCredentials();
    if (creds.mock) {
      return { panVerified: true, kycStatus: 'VERIFIED', verifiedName: null };
    }

    const url = `${creds.baseUrl}/easy-split/vendors/${encodeURIComponent(vendorId)}`;
    const response = await this.httpFetch(url, {
      method: 'GET',
      headers: {
        'x-client-id': creds.appId,
        'x-client-secret': creds.secretKey,
        'x-api-version': '2026-01-01',
      },
    });
    if (!response.ok) {
      return { panVerified: false, kycStatus: 'PENDING', verifiedName: null };
    }
    const data: any = await response.json().catch(() => ({}));
    return this.evaluateVendorKyc(data);
  }
}
