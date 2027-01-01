/** Video calls in Huddles: who may call, how time counts, missed calls and the backup safety stop. Local database only; Firebase, email and Cloudflare are faked. */
import assert from 'assert';
import crypto from 'crypto';

if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.SUPABASE_URL || '')) throw new Error('Run this against local Supabase only.');
process.env.HUDDLES_ENABLED = 'true';
process.env.VIDEO_CALLS_ENABLED = 'true';
delete process.env.CLOUDFLARE_TURN_KEY_ID;
delete process.env.CLOUDFLARE_TURN_API_TOKEN;
delete process.env.VIDEO_BACKUP_LIMIT_GB;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'test', client_email: 'a@b.test', private_key: privateKey });

import { createClient } from '@supabase/supabase-js';
import { supabase as db } from '../config/supabase';
import { NotificationService, type SendNotificationParams } from '../services/NotificationService';
import { VideoCallService } from '../services/VideoCallService';

const mails: SendNotificationParams[] = [];
const pushes: any[] = [];
let cloudflare: { status: number; body: unknown } = { status: 201, body: { iceServers: [{ urls: ['stun:x'] }, { urls: ['turn:x'], username: 'u', credential: 'c' }] } };
let cloudflareAsked: any = null;
const realFetch = global.fetch;
global.fetch = (async (url: any, init: any) => {
  const u = String(url?.url ?? url);
  if (u.includes('oauth2.googleapis.com')) return new Response('{"access_token":"t","expires_in":3600}');
  if (u.includes('fcm.googleapis.com')) return pushes.push(JSON.parse(init.body).message), new Response('{}');
  if (u.includes('rtc.live.cloudflare.com')) {
    cloudflareAsked = { u, auth: init.headers.Authorization, ttl: JSON.parse(init.body).ttl };
    return new Response(JSON.stringify(cloudflare.body), { status: cloudflare.status });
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
const code = (c: string) => (e: any) => (assert.strictEqual(e.code, c), true);

async function main() {
  NotificationService.setTestMockSender(async (p) => (mails.push(p), { success: true }));
  const n = Date.now();
  const users: string[] = [];
  const password = crypto.randomUUID();
  const person = async (name: string) => {
    const { user } = must(await db.auth.admin.createUser({ email: `${name}-${n}@example.test`, password, email_confirm: true }));
    users.push(user!.id);
    return user!.id;
  };
  const founder = await person('vc-founder');
  const explorer = await person('vc-explorer');
  const stranger = await person('vc-stranger');
  let explorerId = '';
  try {
    const domain = must(await db.from('domains').select('id').limit(1).single());
    explorerId = must(await db.from('explorer_profiles').insert({ user_id: explorer, username: `vc_${n}`, display_name: 'Call Test', domain_id: domain.id, pioneer_grade: 'NEW' }).select('id').single()).id;
    const huddle = must(
      await db.from('direct_requests').insert({ kind: 'HUDDLE', founder_id: founder, explorer_id: explorerId, message: 'Call test', fee_paise: 0, is_free: true, state: 'OPEN', closes_at: new Date(n + 3600_000).toISOString() }).select('id').single()
    ).id;
    const row = async (id: string) => must(await db.from('huddle_calls').select('*').eq('id', id).single());

    // 1. Who may call
    await assert.rejects(VideoCallService.start(huddle, stranger), code('HUDDLE_NOT_FOUND'));
    assert.deepStrictEqual(await VideoCallService.status(stranger), { enabled: true, listen: false, incoming: null });
    must(await db.from('push_devices').insert({ token: `vc-${n}`, user_id: explorer, platform: 'android' }).select().single());
    const first = await VideoCallService.start(huddle, founder);
    assert.deepStrictEqual([first.backup, first.iceServers.length], [false, 1], 'no Cloudflare key: direct only');
    assert.deepStrictEqual(await VideoCallService.status(explorer), { enabled: true, listen: true, incoming: { id: first.callId, huddleId: huddle } });
    assert.strictEqual((await VideoCallService.status(founder)).incoming, null);
    await until(() => pushes.length === 1, 'the phone rings');
    assert.deepStrictEqual([pushes[0].android, pushes[0].data.link], [{ priority: 'high', ttl: '45s' }, `/huddles/${huddle}`]);
    await assert.rejects(VideoCallService.start(huddle, explorer), code('CALL_ALREADY_ON'));
    await assert.rejects(VideoCallService.accept(first.callId, founder), code('NOT_YOUR_CALL'));
    for (const act of ['accept', 'decline', 'end'] as const) await assert.rejects(VideoCallService[act](first.callId, stranger), code('CALL_NOT_FOUND'));
    await assert.rejects(VideoCallService.beat('not-an-id', founder, false), code('CALL_NOT_FOUND'));
    console.log('[PASS] Only the two people in an open Huddle can call, one call at a time');

    // 2. Nobody answers, then a decline
    await VideoCallService.end(first.callId, founder);
    assert.strictEqual((await row(first.callId)).status, 'MISSED');
    await until(() => pushes.some((p) => p.notification.title === 'You missed a video call'), 'missed call alert');
    await assert.rejects(VideoCallService.accept(first.callId, explorer), code('CALL_OVER'));
    await db.from('push_devices').delete().eq('user_id', explorer);
    await db.from('in_app_notifications').delete().eq('user_id', explorer);
    const second = await VideoCallService.start(huddle, founder);
    await VideoCallService.end(second.callId, founder);
    await until(() => mails.length === 1, 'missed call email without the app');
    assert.deepStrictEqual([mails[0].type, mails[0].userId], ['HUDDLE_MISSED_CALL', explorer]);
    const third = await VideoCallService.start(huddle, explorer);
    await VideoCallService.decline(third.callId, founder);
    assert.strictEqual((await row(third.callId)).status, 'DECLINED');
    console.log('[PASS] Missed calls are told once, declined calls stop');

    // 3. Time counts only while both are connected. The clock is moved by hand.
    const call = await VideoCallService.start(huddle, founder);
    await VideoCallService.accept(call.callId, explorer);
    const t0 = Date.now();
    const beat = async (user: string, second: number, relayed = false) =>
      must(await db.rpc('huddle_call_beat', { p_call_id: call.callId, p_user_id: user, p_relayed: relayed, p_count_seconds: 600, p_count_messages: 5, p_max_seconds: 7200, p_now: new Date(t0 + second * 1000).toISOString() }));
    for (let s = 0; s <= 300; s += 15) await beat(founder, s);
    assert.strictEqual((await row(call.callId)).talk_seconds, 0, 'one person alone never counts');
    for (let s = 315; s < 900; s += 15) await Promise.all([beat(founder, s, true), beat(explorer, s, true)]);
    let counts = must(await db.from('direct_requests').select('founder_msg_count, explorer_msg_count').eq('id', huddle).single());
    assert.deepStrictEqual(counts, { founder_msg_count: 0, explorer_msg_count: 0 }, 'just under 10 minutes');
    const talked = (await row(call.callId)).talk_seconds;
    assert(talked >= 555 && talked <= 600, `talked ${talked}`);
    let last: any;
    for (let s = 900; s <= 930; s += 15) for (const u of [founder, explorer]) { const r = await beat(u, s, true); if (r.justUnlocked) last = r; }
    assert(last.counted && last.talkSeconds >= 600);
    counts = must(await db.from('direct_requests').select('founder_msg_count, explorer_msg_count').eq('id', huddle).single());
    assert.deepStrictEqual(counts, { founder_msg_count: 5, explorer_msg_count: 5 });
    assert.strictEqual((await beat(founder, 945)).justUnlocked, false, 'told once');
    assert.strictEqual((await beat(founder, 3700)).ended, true, 'ends when the Huddle closes');
    assert.strictEqual((await row(call.callId)).status, 'ENDED');
    console.log('[PASS] 10 minutes together counts as 5 messages each');

    // 4. Backup and the safety stop
    process.env.CLOUDFLARE_TURN_KEY_ID = 'key';
    process.env.CLOUDFLARE_TURN_API_TOKEN = 'secret';
    const used = await VideoCallService.backupGbThisMonth();
    assert(used > 0.15, `counted ${used} GB`);
    const withBackup = await VideoCallService.iceServers();
    assert(withBackup.backup && withBackup.iceServers[1].credential === 'c');
    assert.deepStrictEqual(cloudflareAsked, { u: 'https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers', auth: 'Bearer secret', ttl: 7800 });
    process.env.VIDEO_BACKUP_LIMIT_GB = '0.1';
    assert.strictEqual((await VideoCallService.iceServers()).backup, false, 'over the limit');
    delete process.env.VIDEO_BACKUP_LIMIT_GB;
    cloudflare = { status: 500, body: {} };
    assert.strictEqual((await VideoCallService.iceServers()).backup, false, 'Cloudflare down: still direct');
    console.log('[PASS] The backup stops at the limit and calls go on');

    // 5. The private line and the call list are closed to everyone else
    const url = process.env.SUPABASE_URL!, anon = process.env.SUPABASE_ANON_KEY!;
    const live = await VideoCallService.start(huddle, founder);
    const joins = async (email: string | null) => {
      const c = createClient(url, anon, { auth: { persistSession: false } });
      if (email) must(await c.auth.signInWithPassword({ email: `${email}-${n}@example.test`, password }));
      const seen = (await c.from('huddle_calls').select('id')).data?.length || 0;
      const write = await c.from('huddle_calls').update({ status: 'ENDED' }).eq('id', live.callId).select();
      assert(write.error, 'nobody writes calls by hand');
      await c.realtime.setAuth();
      const status = await new Promise<string>((resolve) => {
        const ch = c.channel(`huddle-call:${live.callId}`, { config: { private: true } });
        ch.subscribe((s) => s !== 'CLOSED' && resolve(s));
        setTimeout(() => resolve('TIMED_OUT'), 8000);
      });
      await c.removeAllChannels();
      return [status === 'SUBSCRIBED', seen > 0];
    };
    assert.deepStrictEqual(await Promise.all([joins('vc-founder'), joins('vc-explorer'), joins('vc-stranger'), joins(null)]), [[true, true], [true, true], [false, false], [false, false]]);
    console.log('[PASS] Strangers cannot listen in or see calls');

    // 6. Blocking, too many calls, a closed Huddle and the off switch
    await VideoCallService.accept(live.callId, explorer);
    must(await db.from('user_blocks').insert({ blocker_user_id: explorer, blocked_user_id: founder }).select().single());
    assert.strictEqual((await VideoCallService.beat(live.callId, founder, false)).ended, true, 'blocking ends the call');
    await assert.rejects(VideoCallService.start(huddle, founder), code('USER_BLOCKED'));
    await db.from('user_blocks').delete().eq('blocker_user_id', explorer);
    for (let i = 0; i < 3; i++) await VideoCallService.end((await VideoCallService.start(huddle, founder)).callId, founder);
    await assert.rejects(VideoCallService.start(huddle, founder), code('TOO_MANY_CALLS'));
    await db.from('huddle_calls').update({ created_at: new Date(n - 7200_000).toISOString() }).eq('huddle_id', huddle);
    const lost = await VideoCallService.start(huddle, founder);
    await db.from('huddle_calls').update({ created_at: new Date(n - 300_000).toISOString() }).eq('id', lost.callId);
    const after = await VideoCallService.start(huddle, explorer);
    assert.strictEqual((await row(lost.callId)).status, 'MISSED', 'a forgotten call does not block the next');
    await VideoCallService.decline(after.callId, founder);
    await db.from('direct_requests').update({ state: 'CLOSED_AWAITING_NOTE' }).eq('id', huddle);
    await assert.rejects(VideoCallService.start(huddle, founder), code('HUDDLE_NOT_OPEN'));
    process.env.VIDEO_CALLS_ENABLED = 'false';
    assert.deepStrictEqual(await VideoCallService.status(founder), { enabled: false, listen: false, incoming: null });
    console.log('[PASS] Blocking, limits, closed Huddles and the off switch');
  } finally {
    await db.from('user_blocks').delete().in('blocker_user_id', users);
    await db.from('direct_requests').delete().eq('founder_id', founder);
    if (explorerId) {
      for (const t of ['explorer_grade_state', 'pioneer_grade_history', 'explorer_private']) await db.from(t).delete().eq('explorer_id', explorerId);
      await db.from('explorer_profiles').delete().eq('id', explorerId);
    }
    for (const id of users) {
      for (const t of ['in_app_notifications', 'notification_preferences', 'push_devices']) await db.from(t).delete().eq('user_id', id);
      const { error } = await db.auth.admin.deleteUser(id);
      if (error) console.log('cleanup:', error.message);
    }
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
