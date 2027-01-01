/**
 * Fail-first verification tests for Commit F (F1-F7) against real local Supabase.
 */
import assert from 'assert';
import { execSync } from 'child_process';
import express from 'express';
import http from 'http';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

function getLocalSupabaseEnv() {
  const raw = execSync('npx --no-install supabase status -o env', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const map: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m) map[m[1]] = m[2];
  }
  return {
    apiUrl: map.API_URL || 'http://127.0.0.1:54321',
    anonKey: map.ANON_KEY || map.PUBLISHABLE_KEY || '',
    serviceRoleKey: map.SERVICE_ROLE_KEY || map.SECRET_KEY || '',
  };
}

function findSupabaseDbContainer() {
  const names = execSync('docker ps --format "{{.Names}}"', { encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const c = names.find((n) => n.startsWith('supabase_db_'));
  if (!c) throw new Error('No running supabase_db_* container found');
  return c;
}

function runSql(container: string, sql: string) {
  return execSync(`docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -t -A`, {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

async function createUser(apiUrl: string, anonKey: string, admin: any, email: string, roleMeta = 'EXPLORER') {
  const password = 'CommitFPassword!123';
  await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { role: roleMeta },
  });
  const c = createClient(apiUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`Auth failed for ${email}: ${error?.message}`);
  return { client: c, userId: data.user!.id, token: data.session.access_token };
}

async function run() {
  const env = getLocalSupabaseEnv();
  const dbContainer = findSupabaseDbContainer();
  const admin = createClient(env.apiUrl, env.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  process.env.NODE_ENV = 'test';
  process.env.SUPABASE_URL = env.apiUrl;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
  process.env.SUPABASE_ANON_KEY = env.anonKey;
  process.env.ADMIN_USERNAME = 'commitf-admin@neeshai.com';
  process.env.ADMIN_PASSWORD = 'CommitFAdminPassword!123';
  process.env.ADMIN_TOKEN_SECRET = 'commitf-admin-token-secret-at-least-32chars';
  process.env.IDENTITY_HASH_SECRET = 'commitf-identity-hash-secret-at-least-32c';
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_MOCK = 'true';

  // F7 check: every SECURITY DEFINER function in public schema must have a fixed search_path
  const secDefMissing = runSql(
    dbContainer,
    `SELECT COUNT(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosecdef = true
       AND NOT EXISTS (SELECT 1 FROM unnest(COALESCE(p.proconfig, '{}')) cfg WHERE cfg LIKE 'search_path=%');`
  );
  assert.strictEqual(Number(secDefMissing), 0, `F7 FAIL: ${secDefMissing} SECURITY DEFINER functions lack fixed search_path`);
  console.log('[PASS] F7: All SECURITY DEFINER functions in public schema have fixed search_path');

  const { supabaseAuth } = await import('../middleware/supabaseAuth');
  const { requireRole } = await import('../middleware/requireRole');
  const { signAdminToken, requireAdminAuth } = await import('../middleware/adminTokenAuth');
  const { AbuseCaseService } = await import('../services/AbuseCaseService');
  const { AbuseCaseController } = await import('../controllers/AbuseCaseController');
  const { HuddlePaymentService } = await import('../services/HuddlePaymentService');
  const { CashfreeService } = await import('../services/CashfreeService');
  const { HuddleRefundRetryService } = await import('../services/HuddleRefundRetryService');
  const { NotificationService } = await import('../services/NotificationService');

  const app = express();
  app.use(express.json());
  app.post('/api/admin/login', (req, res) => {
    if (req.body?.username === process.env.ADMIN_USERNAME && req.body?.password === process.env.ADMIN_PASSWORD) {
      return res.json({ token: signAdminToken('admin', 'Admin') });
    }
    return res.status(401).json({ error: 'Invalid credentials' });
  });
  app.post('/api/admin/abuse-cases', requireAdminAuth, requireRole('ADMIN'), (req, res) => AbuseCaseController.openAndApply(req, res));
  app.post('/api/admin/abuse-cases/:id/decide', requireAdminAuth, requireRole('ADMIN'), (req, res) => AbuseCaseController.decideCase(req, res));
  app.post('/api/admin/abuse-cases/:id/appeal-decide', requireAdminAuth, requireRole('ADMIN'), (req, res) => AbuseCaseController.decideAppeal(req, res));
  app.get('/api/admin/refund-failures', requireAdminAuth, requireRole('ADMIN'), (req, res) => AbuseCaseController.listRefundFailures(req, res));
  app.post('/api/huddles/:id/pay', supabaseAuth, requireRole('FOUNDER', 'ADMIN'), async (req, res) => {
    try {
      const out = await HuddlePaymentService.initiatePayment(req.params.id, req.user!.id);
      res.status(200).json(out);
    } catch (e: any) {
      res.status(e.statusCode || 500).json({ error: e.code || e.message });
    }
  });

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  const adminToken = signAdminToken('admin', 'Admin');
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: `AdminToken ${adminToken}` };
  const suffix = Date.now();
  const domId = runSql(dbContainer, `SELECT id FROM domains LIMIT 1;`) || '11111111-1111-1111-1111-111111111111';
  const createdUsers: string[] = [];

  try {
    const uExp1 = await createUser(env.apiUrl, env.anonKey, admin, `cf-exp1-${suffix}@local.test`, 'EXPLORER');
    const uExp2 = await createUser(env.apiUrl, env.anonKey, admin, `cf-exp2-${suffix}@local.test`, 'EXPLORER');
    const uFnd1 = await createUser(env.apiUrl, env.anonKey, admin, `cf-fnd1-${suffix}@local.test`, 'FOUNDER');
    const uFnd2 = await createUser(env.apiUrl, env.anonKey, admin, `cf-fnd2-${suffix}@local.test`, 'FOUNDER');
    createdUsers.push(uExp1.userId, uExp2.userId, uFnd1.userId, uFnd2.userId);

    const { data: ep1 } = await admin.from('explorer_profiles').insert({
      user_id: uExp1.userId, username: `cf_exp1_${suffix}`, display_name: 'Exp One', domain_id: domId,
      pioneer_grade: 'RISING', fee_min_paise: 19900, fee_max_paise: 79900, paid_huddles_enabled: true, linkedin_verified: true,
    }).select('id').single();
    await admin.from('explorer_private').upsert({
      explorer_id: ep1!.id, phone: '9876511101', upi_id: 'cfexp1@okicici', cashfree_vendor_id: 'cf_v_1', pan_last4: '1111', pan_verified: true,
    });
    await admin.from('explorer_huddle_prices').insert({
      explorer_id: ep1!.id, duration_minutes: 30, usual_price_paise: 59900, floor_paise: 29900,
    });

    const { data: ep2 } = await admin.from('explorer_profiles').insert({
      user_id: uExp2.userId, username: `cf_exp2_${suffix}`, display_name: 'Exp Two', domain_id: domId,
      pioneer_grade: 'SEED', fee_min_paise: 19900, fee_max_paise: 39900, paid_huddles_enabled: true, linkedin_verified: true,
    }).select('id').single();
    await admin.from('explorer_private').upsert({
      explorer_id: ep2!.id, phone: '9876522202', upi_id: 'cfexp2@okicici', cashfree_vendor_id: 'cf_v_2', pan_last4: '2222', pan_verified: true,
    });

    const { data: spk1 } = await admin.from('sparks').insert({
      founder_id: uFnd1.userId, domain_id: domId, startup_name: `CFSpark1_${suffix}`,
      one_sentence_pitch: 'Testing Commit F safety invariants end-to-end on local Postgres.',
      problem_solving: 'Fraud safety', current_traction: 'Early', biggest_unknown: 'Scale', state: 'SPARK',
    }).select('id').single();

    // F1: Scoped FRAUD_HOLD & release with overlapping fraud cases + restore original split_status
    const { data: h1 } = await admin.from('direct_requests').insert({
      kind: 'HUDDLE', founder_id: uFnd1.userId, explorer_id: ep1!.id, spark_id: spk1!.id, domain_id: domId,
      message: 'Fraud scope H1', state: 'COMPLETED', is_free: false, fee_paise: 30000, agreed_price_paise: 30000, split_status: 'HELD',
    }).select('id').single();
    const { data: h2 } = await admin.from('direct_requests').insert({
      kind: 'HUDDLE', founder_id: uFnd2.userId, explorer_id: ep1!.id, spark_id: spk1!.id, domain_id: domId,
      message: 'Fraud scope H2', state: 'COMPLETED', is_free: false, fee_paise: 30000, agreed_price_paise: 30000, split_status: 'PENDING',
    }).select('id').single();
    const { data: hUnrel } = await admin.from('direct_requests').insert({
      kind: 'HUDDLE', founder_id: uFnd2.userId, explorer_id: ep1!.id, spark_id: spk1!.id, domain_id: domId,
      message: 'Honest unrelated H3', state: 'COMPLETED', is_free: false, fee_paise: 30000, agreed_price_paise: 30000, split_status: 'HELD',
    }).select('id').single();

    const fCase1 = await AbuseCaseService.openAndApply({
      userId: uExp1.userId, type: 'PAYMENT_FRAUD', removedHuddleIds: [h1!.id, h2!.id], applyNow: true, adminId: 'admin', note: 'Fraud 1',
    });
    const { data: hUnrelAfter1 } = await admin.from('direct_requests').select('split_status').eq('id', hUnrel!.id).single();
    assert.strictEqual(hUnrelAfter1?.split_status, 'HELD', 'F1: Unlisted honest Huddle must NEVER be held');

    const fCase2 = await AbuseCaseService.openAndApply({
      userId: uExp1.userId, type: 'PAYMENT_FRAUD', removedHuddleIds: [h2!.id], applyNow: true, adminId: 'admin', note: 'Fraud 2',
    });
    // Reverse Fraud Case 1 -> h1 releases to HELD, h2 stays FRAUD_HOLD (held by Case 2)
    await AbuseCaseService.decideAppeal(fCase1.caseRow.id, 'admin', { decision: 'REVERSE', note: 'Reverse 1' });
    const { data: h1AfterRev1 } = await admin.from('direct_requests').select('split_status').eq('id', h1!.id).single();
    const { data: h2AfterRev1 } = await admin.from('direct_requests').select('split_status').eq('id', h2!.id).single();
    assert.strictEqual(h1AfterRev1?.split_status, 'HELD', 'F1: h1 must restore to HELD');
    assert.strictEqual(h2AfterRev1?.split_status, 'FRAUD_HOLD', 'F1: h2 must stay FRAUD_HOLD while Case 2 active');

    await AbuseCaseService.decideAppeal(fCase2.caseRow.id, 'admin', { decision: 'REVERSE', note: 'Reverse 2' });
    const { data: h2AfterRev2 } = await admin.from('direct_requests').select('split_status').eq('id', h2!.id).single();
    assert.strictEqual(h2AfterRev2?.split_status, 'PENDING', 'F1: h2 must restore to PENDING after all holding cases reversed');
    console.log('[PASS] F1: FRAUD_HOLD scoped to listed Huddles & restores prior split_status cleanly');

    // F2 & F4: Reversed cases do NOT increment next penalty step, AND multi-case reversal in either order restores pre-first state
    const { caseRow: nextStepCase } = await AbuseCaseService.openAndApply({
      userId: uExp1.userId, type: 'OTHER', applyNow: true, adminId: 'admin', note: 'First active after full reversal',
    });
    assert.strictEqual(nextStepCase.step, 1, 'F2: Next penalty step after all prior cases reversed must be Step 1');
    await AbuseCaseService.decideAppeal(nextStepCase.id, 'admin', { decision: 'REVERSE', note: 'Clean again' });

    // Chain A (step 2 -> NEW, paid=false) then B (step 3 -> SUSPENDED), then reverse A FIRST, then B SECOND
    const cA = await AbuseCaseService.openAndApply({ userId: uExp1.userId, type: 'BOUGHT_SIGNATURES', applyNow: true, adminId: 'admin', note: 'Case A' });
    const cB = await AbuseCaseService.openAndApply({ userId: uExp1.userId, type: 'FAKE_SIGNATURES', applyNow: true, adminId: 'admin', note: 'Case B (escalates to 3)' });
    assert.strictEqual(cA.caseRow.step, 2);
    assert.strictEqual(cB.caseRow.step, 3);
    // Reverse A first -> B still active so still SUSPENDED
    await AbuseCaseService.decideAppeal(cA.caseRow.id, 'admin', { decision: 'REVERSE', note: 'Reverse A first' });
    const { data: midEp } = await admin.from('explorer_profiles').select('pioneer_grade, is_banned').eq('id', ep1!.id).single();
    assert.strictEqual(midEp?.is_banned, true);
    // Reverse B second -> restores RISING, fees 19900..79900, paid_huddles_enabled=true, prices=(30, 59900, 29900)
    await AbuseCaseService.decideAppeal(cB.caseRow.id, 'admin', { decision: 'REVERSE', note: 'Reverse B second' });
    const { data: restEp } = await admin.from('explorer_profiles').select('pioneer_grade, fee_min_paise, fee_max_paise, paid_huddles_enabled, is_banned').eq('id', ep1!.id).single();
    assert.strictEqual(restEp?.pioneer_grade, 'RISING', 'F4: Grade restored from before Case A even when A reversed before B');
    assert.strictEqual(Number(restEp?.fee_max_paise), 79900);
    assert.strictEqual(restEp?.paid_huddles_enabled, true);
    assert.strictEqual(restEp?.is_banned, false);
    const { data: restPrices } = await admin.from('explorer_huddle_prices').select('*').eq('explorer_id', ep1!.id);
    assert.strictEqual(restPrices?.length, 1);
    assert.strictEqual(Number(restPrices![0].usual_price_paise), 59900);
    console.log('[PASS] F2 & F4: Reversed cases ignored in step calculation & out-of-order reversal restores pre-first grade/prices/paid');

    // F3: Reversing founder case restores founder_trust status unless another active case applies
    await admin.from('founder_trust').insert({
      founder_id: uFnd1.userId, status: 'APPROVED', reason: 'Manual phone & LI check ok',
    });
    const fc1 = await AbuseCaseService.openAndApply({
      userId: uFnd1.userId, subjectRole: 'FOUNDER', type: 'PROVEN_THREAT', applyNow: true, adminId: 'admin', note: 'Founder Case 1',
    });
    const { data: ftRev } = await admin.from('founder_trust').select('status').eq('founder_id', uFnd1.userId).single();
    assert.strictEqual(ftRev?.status, 'REVOKED');
    await AbuseCaseService.decideAppeal(fc1.caseRow.id, 'admin', { decision: 'REVERSE', note: 'Founder cleared' });
    const { data: ftRest } = await admin.from('founder_trust').select('status, reason').eq('founder_id', uFnd1.userId).single();
    assert.strictEqual(ftRest?.status, 'APPROVED', 'F3: founder_trust status restored on reversal');
    assert.strictEqual(ftRest?.reason, 'Manual phone & LI check ok');
    console.log('[PASS] F3: Founder case reversal restores earlier founder_trust status & reason');

    // F5 & F6: Ban closes unpaid AGREED Huddles, blocks payment order creation/reuse, refunds late webhook & retries failed refunds
    const sentEmails: Array<{ type: string; to?: string }> = [];
    NotificationService.setTestMockSender(async (p) => {
      sentEmails.push({ type: p.type, to: p.recipientEmail });
      return { success: true };
    });

    const { data: agreedUnpaid } = await admin.from('direct_requests').insert({
      kind: 'HUDDLE', founder_id: uFnd2.userId, explorer_id: ep2!.id, spark_id: spk1!.id, domain_id: domId,
      message: 'Agreed unpaid before ban', state: 'AGREED', is_free: false, fee_paise: 30000, agreed_price_paise: 30000,
      agreed_duration_minutes: 30, pay_by: new Date(Date.now() + 86400000).toISOString(),
    }).select('id').single();

    // Create an active payment order before ban so we test late arrival + ban block
    const prePay = await HuddlePaymentService.initiatePayment(agreedUnpaid!.id, uFnd2.userId, {
      phone: '9876543210',
      email: `cf-fnd2-${suffix}@local.test`,
      name: 'Founder Two',
    });
    assert.ok(prePay.orderId.startsWith('HDL_'));

    // Also seed a paid SCHEDULED Huddle where Founder uFnd2 will be banned -> F5 refund on FOUNDER ban!
    const { data: fndScheduledPaid } = await admin.from('direct_requests').insert({
      kind: 'HUDDLE', founder_id: uFnd2.userId, explorer_id: ep1!.id, spark_id: spk1!.id, domain_id: domId,
      message: 'Founder scheduled paid', state: 'SCHEDULED', is_free: false, fee_paise: 30000, agreed_price_paise: 30000,
      agreed_duration_minutes: 30, cashfree_order_id: `HDL_fnd_sched_${suffix}`, split_status: 'HELD',
      paid_at: new Date().toISOString(), starts_at: new Date(Date.now() + 86400000).toISOString(),
    }).select('id').single();

    // Simulate Cashfree refund error once for fndScheduledPaid so F6 pending_refunds FAILED + Admin visibility + retry works!
    const origRefund = CashfreeService.refundHuddle;
    let forceRefundFail = true;
    (CashfreeService as any).refundHuddle = async (huddle: any, opts?: any) => {
      if (forceRefundFail && huddle.id === fndScheduledPaid!.id) {
        throw new Error('Cashfree temporary 503 outage');
      }
      return origRefund.call(CashfreeService, huddle, opts);
    };

    try {
      await AbuseCaseService.openAndApply({
        userId: uFnd2.userId, subjectRole: 'FOUNDER', type: 'PAYMENT_FRAUD', applyNow: true, adminId: 'admin', note: 'Ban founder F5',
      });

      // Unpaid AGREED closed + Explorer notified
      const { data: agrAfterBan } = await admin.from('direct_requests').select('state, reject_reason').eq('id', agreedUnpaid!.id).single();
      assert.strictEqual(agrAfterBan?.state, 'CANCELLED', 'F5: Unpaid AGREED closed on ban');
      assert.strictEqual(agrAfterBan?.reject_reason, 'USER_BANNED');
      assert.ok(sentEmails.some((e) => e.to?.includes('cf-exp2')), 'F5: Other person notified when unpaid AGREED closed');

      // Re-trying initiatePayment on any AGREED Huddle involving banned user returns 403
      const payRes = await fetch(`${baseUrl}/api/huddles/${agreedUnpaid!.id}/pay`, {
        method: 'POST', headers: { Authorization: `Bearer ${uFnd2.token}` },
      });
      assert.strictEqual(payRes.status, 403, 'F5: Banned user blocked from creating/reusing payment order');

      // Late webhook arriving on prePay.orderId after ban -> auto-refunded!
      CashfreeService.setMockOrderStatus(prePay.orderId, { orderId: prePay.orderId, orderStatus: 'PAID', orderAmount: 310.62, orderCurrency: 'INR' });
      const whOut = await HuddlePaymentService.processWebhookOrder({ orderId: prePay.orderId, paymentId: `pay_late_${suffix}` });
      assert.strictEqual(whOut.status, 'refunded', 'F5: Payment arriving after ban must auto-refund');

      // Check F6: Failed refund recorded in pending_refunds & exposed via GET /api/admin/refund-failures
      const rfRes = await fetch(`${baseUrl}/api/admin/refund-failures`, { headers: adminHeaders });
      assert.strictEqual(rfRes.status, 200);
      const rfJson = (await rfRes.json()) as any;
      assert.ok((rfJson.failures || []).some((f: any) => f.huddle_id === fndScheduledPaid!.id && f.status === 'FAILED'), 'F6: Failed refund visible to admin');

      // Clear outage & run refund retry job -> succeeds!
      forceRefundFail = false;
      const retried = await HuddleRefundRetryService.runRetryJob(new Date(Date.now() + 3600000));
      assert.ok(retried >= 1, 'F6: Refund retry job must retry and succeed');
      const { data: schedAfterRetry } = await admin.from('direct_requests').select('state, split_status').eq('id', fndScheduledPaid!.id).single();
      assert.strictEqual(schedAfterRetry?.split_status, 'REFUNDED', 'F5/F6: Banned founder upcoming paid Huddle refunded after retry');
    } finally {
      (CashfreeService as any).refundHuddle = origRefund;
      NotificationService.setTestMockSender(null);
    }

    console.log('[PASS] F5 & F6: Ban closes AGREED, blocks/refunds pay, refunds founder scheduled, retries failed refunds + admin alert');
  } finally {
    server.close();
    for (const uid of createdUsers) {
      await admin.from('pending_refunds').delete().in('huddle_id', (
        await admin.from('direct_requests').select('id').eq('founder_id', uid)
      ).data?.map((r: any) => r.id) || ['00000000-0000-0000-0000-000000000000']);
      await admin.from('banned_identifier_hashes').delete().eq('source_user_id', uid);
      await admin.from('abuse_cases').delete().eq('user_id', uid);
      await admin.from('founder_trust').delete().eq('founder_id', uid);
      await admin.from('sparks').delete().eq('founder_id', uid);
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
}

run().catch((err) => {
  console.error('COMMIT_F_TEST_FAIL:', err);
  process.exit(1);
});
