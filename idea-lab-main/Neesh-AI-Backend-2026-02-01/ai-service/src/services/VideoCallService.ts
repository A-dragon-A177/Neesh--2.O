import { supabase } from '../config/supabase';
import { isHuddlesEnabled } from '../config/featureFlags';
import { NOTE_UNLOCK_MIN_MESSAGES } from '../constants/huddlePricing';
import { HuddleError, HuddleService } from './HuddleService';
import { InAppNotificationService } from './InAppNotificationService';
import { NotificationService } from './NotificationService';
import { PushService } from './PushService';
import { SafetyEnforcementService } from './SafetyEnforcementService';

/** How long a call rings. */
export const RING_SECONDS = 45;
/** This much talking in one Huddle counts as 5 messages from each person. */
export const CALL_COUNTS_AFTER_SECONDS = 600;
const MAX_CALL_SECONDS = 2 * 3600;
const MAX_CALLS_PER_HOUR = 8;
/** Nobody has been connected for this long, so the call is over. */
const LOST_AFTER_SECONDS = 90;

/** Two people at about 1 Mbps each, with sound and overhead. */
const BACKUP_GB_PER_SECOND = 0.00028;
/** Cloudflare gives 1,000 GB a month. We stop early because ours is an estimate. */
const DEFAULT_BACKUP_LIMIT_GB = 900;

const STUN = { urls: ['stun:stun.cloudflare.com:3478'] };

interface CallRow {
  id: string;
  huddle_id: string;
  caller_id: string;
  callee_id: string;
  status: 'RINGING' | 'ACTIVE' | 'DECLINED' | 'MISSED' | 'ENDED';
  created_at: string;
  accepted_at: string | null;
  caller_seen_at: string | null;
  callee_seen_at: string | null;
}

export const isVideoCallsEnabled = () => isHuddlesEnabled() && process.env.VIDEO_CALLS_ENABLED === 'true';

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();

function rows<T>({ data, error }: { data: T; error: any }): T {
  if (error) throw new Error(error.message);
  return data;
}

export class VideoCallService {
  /** What the app needs to know when it opens: is someone calling, and is it worth listening for calls. */
  public static async status(userId: string) {
    if (!isVideoCallsEnabled()) return { enabled: false, listen: false, incoming: null };
    const ringing = rows(
      await supabase.from('huddle_calls').select('id, huddle_id').eq('callee_id', userId).eq('status', 'RINGING')
        .gt('created_at', ago(RING_SECONDS)).order('created_at', { ascending: false }).limit(1).maybeSingle()
    );
    const explorer = rows(await supabase.from('explorer_profiles').select('id').eq('user_id', userId).limit(1).maybeSingle());
    const open = rows(
      await supabase.from('direct_requests').select('id').eq('kind', 'HUDDLE').eq('state', 'OPEN')
        .or(explorer ? `founder_id.eq.${userId},explorer_id.eq.${explorer.id}` : `founder_id.eq.${userId}`).limit(1)
    );
    return {
      enabled: true,
      listen: Boolean(open?.length),
      incoming: ringing ? { id: ringing.id, huddleId: ringing.huddle_id } : null,
    };
  }

  /** Starts ringing the other person. */
  public static async start(huddleId: string, userId: string) {
    const { otherId, role, closesAt } = await this.checkOpen(huddleId, userId);
    await this.closeLost(huddleId);

    const { count, error: countError } = await supabase
      .from('huddle_calls').select('id', { count: 'exact', head: true }).eq('huddle_id', huddleId).gt('created_at', ago(3600));
    if (countError) throw new Error(countError.message);
    if ((count || 0) >= MAX_CALLS_PER_HOUR) {
      throw new HuddleError(429, 'TOO_MANY_CALLS', 'There were many calls in the last hour. Use the chat for now and call again later.');
    }

    const { data, error } = await supabase
      .from('huddle_calls').insert({ huddle_id: huddleId, caller_id: userId, callee_id: otherId }).select('*').single();
    if (error?.code === '23505') throw new HuddleError(409, 'CALL_ALREADY_ON', 'There is already a call in this Huddle.');
    const call = rows({ data, error }) as CallRow;

    void this.ring(call, role).catch(() => {});
    return { callId: call.id, closesAt, ringSeconds: RING_SECONDS, ...(await this.iceServers()) };
  }

  public static async accept(callId: string, userId: string) {
    const call = await this.mine(callId, userId);
    if (call.callee_id !== userId) throw new HuddleError(403, 'NOT_YOUR_CALL', 'Only the person being called can answer.');
    const { closesAt } = await this.checkOpen(call.huddle_id, userId);
    const answered = rows(
      await supabase.from('huddle_calls').update({ status: 'ACTIVE', accepted_at: new Date().toISOString() })
        .eq('id', callId).eq('status', 'RINGING').gt('created_at', ago(RING_SECONDS + 15)).select('id').maybeSingle()
    );
    if (!answered) throw new HuddleError(409, 'CALL_OVER', 'This call has already ended.');
    return { callId, huddleId: call.huddle_id, closesAt, ...(await this.iceServers()) };
  }

  public static async decline(callId: string, userId: string) {
    const call = await this.mine(callId, userId);
    if (call.callee_id !== userId) throw new HuddleError(403, 'NOT_YOUR_CALL', 'Only the person being called can decline.');
    await this.finish(callId, 'RINGING', 'DECLINED');
    return { ok: true };
  }

  /** Either person hangs up. A call nobody answered becomes a missed call. */
  public static async end(callId: string, userId: string) {
    const call = await this.mine(callId, userId);
    if (call.status === 'RINGING' && (await this.finish(callId, 'RINGING', 'MISSED'))) await this.tellMissed(call);
    else await this.finish(callId, 'ACTIVE', 'ENDED');
    return { ok: true };
  }

  public static async beat(callId: string, userId: string, relayed: boolean) {
    const call = await this.mine(callId, userId);
    if (call.status === 'ACTIVE' && (await SafetyEnforcementService.isBlockedBetween(call.caller_id, call.callee_id))) {
      await this.finish(callId, 'ACTIVE', 'ENDED');
    }
    const result = rows(
      await supabase.rpc('huddle_call_beat', {
        p_call_id: callId,
        p_user_id: userId,
        p_relayed: relayed,
        p_count_seconds: CALL_COUNTS_AFTER_SECONDS,
        p_count_messages: NOTE_UNLOCK_MIN_MESSAGES,
        p_max_seconds: MAX_CALL_SECONDS,
      })
    );
    if (!result) throw new HuddleError(404, 'CALL_NOT_FOUND', 'Call not found.');
    if (result.justUnlocked) void this.tellNoteUnlocked(result.huddleId, userId).catch(() => {});
    return { ended: result.ended, talkSeconds: result.talkSeconds, counted: result.counted };
  }

  /** The addresses a phone needs to find the other one. Without the backup, calls still try the direct way. */
  public static async iceServers(): Promise<{ iceServers: { urls: string | string[]; username?: string; credential?: string }[]; backup: boolean }> {
    const direct = { iceServers: [STUN], backup: false };
    const keyId = (process.env.CLOUDFLARE_TURN_KEY_ID || '').trim();
    const token = (process.env.CLOUDFLARE_TURN_API_TOKEN || '').trim();
    if (!keyId || !token) return direct;
    try {
      if ((await this.backupGbThisMonth()) >= this.backupLimitGb()) {
        console.warn('[VideoCallService] The monthly backup limit is reached. Calls are direct only until the 1st.');
        return direct;
      }
      const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: MAX_CALL_SECONDS + 600 }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`Cloudflare answered ${res.status}`);
      const { iceServers }: any = await res.json();
      if (!Array.isArray(iceServers) || !iceServers.some((s) => s.credential)) throw new Error('Cloudflare sent no backup address');
      return { iceServers, backup: true };
    } catch (err: any) {
      console.warn('[VideoCallService] No backup for this call:', err?.message || err);
      return direct;
    }
  }

  public static backupLimitGb(): number {
    const set = Number(process.env.VIDEO_BACKUP_LIMIT_GB);
    return process.env.VIDEO_BACKUP_LIMIT_GB && Number.isFinite(set) && set >= 0 ? set : DEFAULT_BACKUP_LIMIT_GB;
  }

  public static async backupGbThisMonth(now = new Date()): Promise<number> {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    return Number(rows(await supabase.rpc('huddle_call_backup_seconds', { p_since: monthStart }))) * BACKUP_GB_PER_SECOND;
  }

  private static async mine(callId: string, userId: string): Promise<CallRow> {
    const isId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(callId);
    const call = isId ? (rows(await supabase.from('huddle_calls').select('*').eq('id', callId).maybeSingle()) as CallRow | null) : null;
    if (!call || ![call.caller_id, call.callee_id].includes(userId)) throw new HuddleError(404, 'CALL_NOT_FOUND', 'Call not found.');
    return call;
  }

  private static async checkOpen(huddleId: string, userId: string) {
    const { huddle, role, explorerUserId } = await HuddleService.getForParticipant(huddleId, userId);
    if (huddle.state !== 'OPEN' || (huddle.closes_at && new Date(huddle.closes_at).getTime() <= Date.now())) {
      throw new HuddleError(409, 'HUDDLE_NOT_OPEN', 'You can call only while the Huddle is open.');
    }
    const otherId = role === 'FOUNDER' ? explorerUserId : huddle.founder_id;
    await SafetyEnforcementService.assertNotBlocked(userId, otherId, 'call this person');
    return { otherId, role, closesAt: huddle.closes_at };
  }

  /** Answers true when this request was the one that ended the call. */
  private static async finish(callId: string, from: CallRow['status'], to: CallRow['status']): Promise<boolean> {
    const done = rows(
      await supabase.from('huddle_calls').update({ status: to, ended_at: new Date().toISOString() })
        .eq('id', callId).eq('status', from).select('id').maybeSingle()
    );
    return Boolean(done);
  }

  /** Clears calls left behind by a closed browser or a phone that lost its connection. */
  private static async closeLost(huddleId: string) {
    const live = rows(await supabase.from('huddle_calls').select('*').eq('huddle_id', huddleId).in('status', ['RINGING', 'ACTIVE'])) as CallRow[];
    for (const call of live) {
      const last = Math.max(...[call.created_at, call.accepted_at, call.caller_seen_at, call.callee_seen_at].map((t) => (t ? Date.parse(t) : 0)));
      const quiet = (Date.now() - last) / 1000;
      if (call.status === 'RINGING' && quiet > RING_SECONDS + 15) {
        if (await this.finish(call.id, 'RINGING', 'MISSED')) await this.tellMissed(call);
      } else if (call.status === 'ACTIVE' && quiet > LOST_AFTER_SECONDS) {
        await this.finish(call.id, 'ACTIVE', 'ENDED');
      }
    }
  }

  private static async ring(call: CallRow, callerRole: 'FOUNDER' | 'EXPLORER') {
    const { allowed } = await InAppNotificationService.isEmailAllowedForType(call.callee_id, 'HUDDLE_CALL');
    if (!allowed) return;
    await PushService.send(call.callee_id, {
      title: callerRole === 'FOUNDER' ? 'The founder is calling you' : 'Your Explorer is calling you',
      body: 'Tap to answer the video call.',
      link: `/huddles/${call.huddle_id}`,
      // A call that rings an hour late is no use.
      ttlSeconds: RING_SECONDS,
    });
  }

  private static async tellMissed(call: CallRow) {
    const email = await HuddleService.resolveUserEmail(call.callee_id);
    await InAppNotificationService.notify({
      userId: call.callee_id,
      senderUserId: call.caller_id,
      kind: 'HUDDLE_MISSED_CALL',
      title: 'You missed a video call',
      body: 'Open the Huddle to call back or send a message.',
      link: `/huddles/${call.huddle_id}`,
      // At most one an hour, even if they try several times.
      dedupKey: `missed_call_${call.huddle_id}_${new Date().toISOString().slice(0, 13)}`,
      emailInstead: async () =>
        email &&
        NotificationService.send({ userId: call.callee_id, type: 'HUDDLE_MISSED_CALL', recipientEmail: email, data: { huddleId: call.huddle_id } }),
    });
  }

  private static async tellNoteUnlocked(huddleId: string, userId: string) {
    const { huddle } = await HuddleService.getForParticipant(huddleId, userId);
    const { explorerEmail } = await HuddleService.resolveParticipantEmails(huddle);
    if (explorerEmail) await NotificationService.send({ type: 'NOTE_UNLOCKED', recipientEmail: explorerEmail, data: { huddleId } });
  }
}
