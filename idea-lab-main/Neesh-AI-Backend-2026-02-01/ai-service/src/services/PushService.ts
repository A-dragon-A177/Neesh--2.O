import jwt from 'jsonwebtoken';
import { supabase } from '../config/supabase';

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const MAX_DEVICES = 10;

/**
 * Sends phone notifications through Firebase Cloud Messaging.
 * Does nothing until FIREBASE_SERVICE_ACCOUNT holds the service account JSON.
 */
export class PushService {
  private static accessToken: { value: string; expiresAt: number } | null = null;

  private static account(): ServiceAccount | null {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed.project_id && parsed.client_email && parsed.private_key ? parsed : null;
    } catch {
      console.warn('[PushService] FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
      return null;
    }
  }

  public static async saveDevice(userId: string, token: string, platform: string): Promise<void> {
    // The token is the key, so a phone that changes hands moves to the new person.
    const { error } = await supabase
      .from('push_devices')
      .upsert({ token, user_id: userId, platform, updated_at: new Date().toISOString() }, { onConflict: 'token' });
    if (error) throw new Error(error.message);
  }

  public static async removeDevice(userId: string, token: string): Promise<void> {
    const { error } = await supabase.from('push_devices').delete().eq('token', token).eq('user_id', userId);
    if (error) throw new Error(error.message);
  }

  private static async getAccessToken(account: ServiceAccount): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60_000) return this.accessToken.value;
    const assertion = jwt.sign({ scope: 'https://www.googleapis.com/auth/firebase.messaging' }, account.private_key, {
      algorithm: 'RS256',
      issuer: account.client_email,
      audience: 'https://oauth2.googleapis.com/token',
      expiresIn: '1h',
    });
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Google sign-in answered ${res.status}`);
    const data: any = await res.json();
    this.accessToken = { value: data.access_token, expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 };
    return data.access_token;
  }

  /** True when this person uses the phone app with notifications on. */
  public static async hasPhone(userId: string): Promise<boolean> {
    if (!this.account()) return false;
    const { data } = await supabase.from('push_devices').select('token').eq('user_id', userId).limit(1);
    return Boolean(data?.length);
  }

  /** Answers true when Firebase accepted the message for at least one of the person's phones. */
  public static async send(userId: string, message: { title: string; body: string; link?: string | null; ttlSeconds?: number }): Promise<boolean> {
    const account = this.account();
    if (!account) return false;
    try {
      const { data: devices } = await supabase
        .from('push_devices')
        .select('token')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(MAX_DEVICES);
      if (!devices?.length) return false;

      const accessToken = await this.getAccessToken(account);
      const results = await Promise.allSettled(
        devices.map(async ({ token }) => {
          const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: {
                token,
                notification: { title: message.title.slice(0, 160), body: message.body.slice(0, 500) },
                data: message.link ? { link: message.link } : {},
                // Arrives at once, even when the phone is asleep.
                android: { priority: 'high', ...(message.ttlSeconds ? { ttl: `${message.ttlSeconds}s` } : {}) },
              },
            }),
            signal: AbortSignal.timeout(10_000),
          });
          // 404 means the app was removed from that phone.
          if (res.status === 404) await supabase.from('push_devices').delete().eq('token', token);
          else if (!res.ok) console.warn(`[PushService] Firebase answered ${res.status}`);
          return res.ok;
        })
      );
      return results.some((r) => r.status === 'fulfilled' && r.value);
    } catch (err: any) {
      console.warn('[PushService] send failed:', err?.message || err);
      return false;
    }
  }
}
