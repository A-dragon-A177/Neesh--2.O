/** An invite reaches the Explorer in the bell, and on their phone if they use the app, or else by email. Local database only; email and Firebase are faked. */
import assert from 'assert';
import crypto from 'crypto';

if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.SUPABASE_URL || '')) throw new Error('Run this against local Supabase only.');
process.env.HUDDLES_ENABLED = 'true';
process.env.FRONTEND_URL = 'https://site.test/';
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'test', client_email: 'a@b.test', private_key: privateKey });

import { supabase as db } from '../config/supabase';
import { registerHuddleNotices } from '../services/HuddleNotices';
import { HuddleOfferService } from '../services/HuddleOfferService';
import { NotificationService, type SendNotificationParams } from '../services/NotificationService';
import { SparkInvitePassService } from '../services/SparkInvitePassService';

const mails: SendNotificationParams[] = [];
const pushes: { token: string; title: string; link: string }[] = [];
let firebaseAnswer = 200;
const realFetch = global.fetch;
global.fetch = (async (url: any, init: any) => {
  const u = String(url?.url ?? url);
  if (u.includes('oauth2.googleapis.com')) return new Response('{"access_token":"t","expires_in":3600}');
  if (u.includes('fcm.googleapis.com')) {
    const { message } = JSON.parse(init.body);
    pushes.push({ token: message.token, title: message.notification.title, link: message.data.link });
    return new Response('{}', { status: firebaseAnswer });
  }
  return realFetch(url, init);
}) as typeof fetch;

const until = async (ok: () => boolean | Promise<boolean>, what: string) => {
  for (let i = 0; i < 50; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(`Timed out: ${what}`);
};
function must<R extends { data: unknown; error: any }>({ data, error }: R): NonNullable<R['data']> {
  if (error || !data) throw new Error(error?.message || 'no data');
  return data as NonNullable<R['data']>;
}

async function main() {
  NotificationService.setTestMockSender(async (p) => (mails.push(p), { success: true }));
  registerHuddleNotices();
  const n = Date.now();
  const users: string[] = [];
  const person = async (name: string) => {
    const { user } = must(await db.auth.admin.createUser({ email: `${name}-${n}@example.test`, password: crypto.randomUUID(), email_confirm: true }));
    users.push(user!.id);
    return user!.id;
  };
  const founder = await person('inv-founder');
  const explorerUser = await person('inv-explorer');
  let sparkId = '', explorerId = '';
  try {
    const domain = must(await db.from('domains').select('id').limit(1).single());
    // A brand new Explorer: nothing switched on by hand, LinkedIn not checked.
    const ep = must(await db.from('explorer_profiles').insert({ user_id: explorerUser, username: `inv_${n}`, display_name: 'Invite Test', domain_id: domain.id, pioneer_grade: 'NEW' }).select('id, free_huddles_enabled, linkedin_verified').single());
    explorerId = ep.id;
    assert.strictEqual(ep.free_huddles_enabled, true, 'new Explorers can be invited');
    assert.strictEqual(Boolean(ep.linkedin_verified), false);
    must(await db.from('push_devices').insert({ token: `phone-${n}`, user_id: explorerUser, platform: 'android' }).select().single());
    sparkId = must(await db.from('sparks').insert({ founder_id: founder, domain_id: domain.id, startup_name: 'Invite <b>Test</b>', one_sentence_pitch: 'p', problem_solving: 'p', current_traction: 'p', biggest_unknown: 'p', state: 'SPARK', created_at: new Date(n - 72 * 3600_000).toISOString() }).select('id').single()).id;
    const bell = async (userId: string) => (await db.from('in_app_notifications').select('title, link, kind').eq('user_id', userId).order('created_at')).data || [];

    // 1. Huddle invite
    const { huddle } = await HuddleOfferService.createHuddle(founder, { explorerId, sparkId, question: 'Is <i>this</i> price right?', offer: { listedDurationMinutes: 1440, free: true } } as any);
    const link = `/huddles/${huddle.id}`;
    const quiet = () => new Promise((r) => setTimeout(r, 700));
    await until(() => pushes.length === 1, 'invite on the phone');
    await quiet();
    assert.strictEqual(mails.length, 0, 'has the app: no email');
    assert.deepStrictEqual(pushes[0], { token: `phone-${n}`, title: 'You have a new free Huddle invite', link });
    assert.deepStrictEqual((await bell(explorerUser)).map((b) => [b.kind, b.link]), [['HUDDLE', link]]);
    console.log('[PASS] Has the app: bell and phone, no email');

    // 2. Accepting tells both people
    await HuddleOfferService.acceptOffer(huddle.id, explorerUser);
    await until(async () => mails.length === 1 && (await bell(founder)).length === 1, 'open notices');
    await quiet();
    assert.deepStrictEqual(mails.map((m) => [m.type, m.userId]), [['HUDDLE_OPEN', founder]], 'only the founder, who has no app, gets email');
    assert.deepStrictEqual((await bell(founder)).map((b) => [b.title, b.link]), [['Your Huddle is open', link]], 'one alert, not three');
    assert.deepStrictEqual((await bell(explorerUser)).map((b) => b.title), ['You have a new free Huddle invite', 'Your Huddle is open']);
    console.log('[PASS] Accept: both people are told');

    // 3. Spark invite. The app was deleted from the phone, so Firebase answers 404 and the email goes out.
    firebaseAnswer = 404;
    must(await db.from('spark_invite_passes').insert({ spark_id: sparkId, founder_id: founder, amount_dollars: 1, hours_granted: 24, invites_limit: 10, expires_at: new Date(n + 3600_000).toISOString() }).select().single());
    await SparkInvitePassService.sendInvite(sparkId, founder, explorerId, 'Please <script>look</script>');
    await until(() => mails.some((m) => m.type === 'SPARK_INVITE') && pushes.some((p) => p.link === `/spark/${sparkId}`), 'Spark invite');
    const spark = NotificationService.buildEmailPayload('SPARK_INVITE', mails.find((m) => m.type === 'SPARK_INVITE')!.data);
    assert(!spark.html.includes('<script>') && !spark.html.includes('<b>'));
    assert.strictEqual((await db.from('push_devices').select('token').eq('user_id', explorerUser)).data?.length, 0, 'the old phone is forgotten');
    console.log('[PASS] App deleted: email instead');

    // 4. No app, and a phone that Firebase cannot reach: email. Huddle updates switched off: only the bell.
    const invite = async (question: string) => {
      await db.from('direct_requests').update({ state: 'CANCELLED' }).eq('founder_id', founder);
      mails.length = pushes.length = 0;
      const made = await HuddleOfferService.createHuddle(founder, { explorerId, sparkId, question, offer: { listedDurationMinutes: 1440, free: true } } as any);
      return made.huddle.id;
    };
    await invite('Is <i>this</i> price right?');
    await until(() => mails.length === 1, 'email without the app');
    assert.deepStrictEqual([mails[0].type, mails[0].recipientEmail, mails[0].userId, pushes.length], ['HUDDLE_OFFER', `inv-explorer-${n}@example.test`, explorerUser, 0]);
    const { html } = NotificationService.buildEmailPayload('HUDDLE_OFFER', mails[0].data);
    assert(html.includes('&lt;i&gt;this&lt;/i&gt;') && !html.includes('<i>'), 'typed text is escaped');
    console.log('[PASS] No app: email and bell');
    must(await db.from('push_devices').insert({ token: `phone2-${n}`, user_id: explorerUser, platform: 'android' }).select().single());
    firebaseAnswer = 500;
    await invite('Firebase is down');
    await until(() => mails.length === 1 && pushes.length === 1, 'email when Firebase fails');
    firebaseAnswer = 200;
    console.log('[PASS] Firebase fails: email instead');
    await db.from('notification_preferences').update({ huddles_updates: false }).eq('user_id', explorerUser);
    await db.from('direct_requests').update({ state: 'CANCELLED' }).eq('founder_id', founder);
    const before = [mails.length, pushes.length];
    const second = await HuddleOfferService.createHuddle(founder, { explorerId, sparkId, question: 'Again?', offer: { listedDurationMinutes: 1440, free: true } } as any);
    await until(async () => (await bell(explorerUser)).some((b) => b.link === `/huddles/${second.huddle.id}`), 'bell');
    await new Promise((r) => setTimeout(r, 500));
    assert.deepStrictEqual([mails.length, pushes.length], before);
    console.log('[PASS] Switched off: no email or phone, bell stays');

    // 5. Free is open to all, money still needs a checked LinkedIn
    const terms = { prices: [{ durationMinutes: 1440, usualPricePaise: 19900, floorPaise: 19900 }], availability: [], pricePaise: 19900n, durationMinutes: 1440, startsAtRaw: null, now: new Date() };
    process.env.PAID_HUDDLES_ENABLED = 'true';
    assert.throws(() => (HuddleOfferService as any).validateTerms({ ...terms, explorer: { paid_huddles_enabled: true, free_huddles_enabled: true, linkedin_verified: false, pioneer_grade: 'SEED' } }), /LinkedIn/);
    // 6. Switched off by the Explorer: no invite
    await db.from('direct_requests').update({ state: 'CANCELLED' }).eq('id', second.huddle.id);
    await db.from('explorer_profiles').update({ free_huddles_enabled: false }).eq('id', explorerId);
    await assert.rejects(HuddleOfferService.createHuddle(founder, { explorerId, sparkId, question: 'x', offer: { listedDurationMinutes: 1440, free: true } } as any), /not enabled/);
    console.log('[PASS] Paid needs LinkedIn; an Explorer can switch Huddles off');
  } finally {
    const { data: hs } = await db.from('direct_requests').select('id').eq('founder_id', founder);
    for (const { id } of hs || []) for (const t of ['huddle_events', 'huddle_messages', 'huddle_offers']) await db.from(t).delete().eq('huddle_id', id);
    await db.from('direct_requests').delete().eq('founder_id', founder);
    if (sparkId) {
      await db.from('spark_ignition_invites').delete().eq('spark_id', sparkId);
      await db.from('spark_invite_passes').delete().eq('spark_id', sparkId);
      await db.from('sparks').delete().eq('id', sparkId);
    }
    if (explorerId) for (const t of ['explorer_grade_state', 'pioneer_grade_history', 'explorer_private']) await db.from(t).delete().eq('explorer_id', explorerId);
    if (explorerId) await db.from('explorer_profiles').delete().eq('id', explorerId);
    for (const id of users) {
      for (const t of ['in_app_notifications', 'notification_preferences', 'push_devices']) await db.from(t).delete().eq('user_id', id);
      const { error } = await db.auth.admin.deleteUser(id);
      if (error) console.log('cleanup:', error.message);
    }
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
