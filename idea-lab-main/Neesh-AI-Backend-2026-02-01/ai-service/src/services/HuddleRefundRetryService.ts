import { supabase } from '../config/supabase';
import { CashfreeService } from './CashfreeService';
import { HuddleActor } from './HuddleService';

export interface PendingRefundRow {
  id: string;
  huddle_id: string;
  actor: string;
  reason: string | null;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  attempts: number;
  last_error: string | null;
  next_retry_at: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export class HuddleRefundRetryService {
  public static async enqueueRefund(
    huddleId: string,
    actor: HuddleActor | string = 'SYSTEM',
    reason?: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const { data: existing } = await supabase
      .from('pending_refunds')
      .select('status')
      .eq('huddle_id', huddleId)
      .maybeSingle();

    if (existing?.status === 'SUCCEEDED') return;

    await supabase.from('pending_refunds').upsert(
      {
        huddle_id: huddleId,
        actor: String(actor || 'SYSTEM'),
        reason: reason || null,
        status: 'PENDING',
        next_retry_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'huddle_id' }
    );
  }

  public static async markSucceeded(huddleId: string, now: Date = new Date()): Promise<void> {
    const nowIso = now.toISOString();
    await supabase
      .from('pending_refunds')
      .update({
        status: 'SUCCEEDED',
        last_error: null,
        resolved_at: nowIso,
        updated_at: nowIso,
      })
      .eq('huddle_id', huddleId);
  }

  public static async recordFailure(
    huddleId: string,
    errorMessage: string,
    actor: HuddleActor | string = 'SYSTEM',
    reason?: string,
    now: Date = new Date()
  ): Promise<void> {
    const { data: existing } = await supabase
      .from('pending_refunds')
      .select('attempts')
      .eq('huddle_id', huddleId)
      .maybeSingle();

    const attempts = Number(existing?.attempts || 0) + 1;
    const backoffMinutes = Math.min(60, 5 * Math.pow(2, Math.min(attempts - 1, 4)));
    const nextRetry = new Date(now.getTime() + backoffMinutes * 60 * 1000).toISOString();
    const nowIso = now.toISOString();

    await supabase.from('pending_refunds').upsert(
      {
        huddle_id: huddleId,
        actor: String(actor || 'SYSTEM'),
        reason: reason || null,
        status: 'FAILED',
        attempts,
        last_error: String(errorMessage || 'Refund failed').slice(0, 500),
        next_retry_at: nextRetry,
        updated_at: nowIso,
      },
      { onConflict: 'huddle_id' }
    );

    try {
      await CashfreeService.logSecurityAudit({
        eventType: 'huddle_refund_retry_failed',
        reason: String(errorMessage || 'Refund failed').slice(0, 200),
        metadata: { huddle_id: huddleId, attempts, next_retry_at: nextRetry },
      });
    } catch {
      // Never throw on audit log error
    }
  }

  public static async runRetryJob(now: Date = new Date()): Promise<number> {
    const { HuddlePaymentService } = await import('./HuddlePaymentService');
    const nowIso = now.toISOString();
    const { data, error } = await supabase
      .from('pending_refunds')
      .select('*')
      .in('status', ['PENDING', 'FAILED'])
      .lte('next_retry_at', nowIso)
      .order('next_retry_at', { ascending: true })
      .limit(50);

    if (error || !data) {
      if (error) console.warn('[HuddleRefundRetryService] Failed to query pending_refunds:', error.message);
      return 0;
    }

    let succeeded = 0;
    for (const row of data as PendingRefundRow[]) {
      try {
        await HuddlePaymentService.refundSafely(
          row.huddle_id,
          (row.actor as HuddleActor) || 'SYSTEM',
          row.reason || 'PENDING_REFUND_RETRY'
        );
        succeeded++;
      } catch (err: any) {
        await HuddleRefundRetryService.recordFailure(
          row.huddle_id,
          err?.message || 'Retry failed',
          row.actor,
          row.reason || undefined,
          now
        );
      }
    }
    return succeeded;
  }

  public static async listRefundFailures(): Promise<PendingRefundRow[]> {
    const { data, error } = await supabase
      .from('pending_refunds')
      .select('*')
      .in('status', ['FAILED', 'PENDING'])
      .gt('attempts', 0)
      .order('updated_at', { ascending: false })
      .limit(100);

    if (error) {
      throw new Error(`Failed loading refund failures: ${error.message}`);
    }
    return (data || []) as PendingRefundRow[];
  }
}
