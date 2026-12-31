/**
 * Day 2 & Day 5 Founder Rating Reminder Job (Part 6 Item 33).
 * Reminds founders to rate Explorer responses and tap Helped (+1 Signature).
 * Deduplicated strictly via in_app_notifications (user_id, dedup_key).
 */

import { supabase } from '../config/supabase';
import { InAppNotificationService } from '../services/InAppNotificationService';
import { NotificationService } from '../services/NotificationService';

export interface FounderReminderResult {
  day2Sent: number;
  day5Sent: number;
  checked: number;
}

export async function runFounderRatingReminderJob(now: Date = new Date()): Promise<FounderReminderResult> {
  const result: FounderReminderResult = { day2Sent: 0, day5Sent: 0, checked: 0 };

  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const { data: unrated, error } = await supabase
    .from('interactions')
    .select('id, founder_id, spark_id, created_at')
    .is('founder_rating', null)
    .lte('created_at', twoDaysAgo)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error || !unrated || unrated.length === 0) {
    return result;
  }

  result.checked = unrated.length;

  for (const row of unrated) {
    if (!row.founder_id) continue;
    const ageDays = (now.getTime() - new Date(row.created_at).getTime()) / (24 * 60 * 60 * 1000);
    const bucket = ageDays >= 5 ? 5 : ageDays >= 2 ? 2 : null;
    if (!bucket) continue;

    const dedupKey = `founder_rating_day${bucket}_${row.id}`;
    const { data: already } = await supabase
      .from('in_app_notifications')
      .select('id')
      .eq('user_id', row.founder_id)
      .eq('dedup_key', dedupKey)
      .maybeSingle();

    if (already) continue;

    const title = bucket === 5
      ? 'Final reminder: rate your Explorer response'
      : 'Reminder: rate your Explorer response & tap Helped';
    const body = bucket === 5
      ? 'It has been 5 days since an Explorer reviewed your Spark. Please leave a quick rating and mark Helped if useful.'
      : 'An Explorer responded to your Spark 2 days ago. Take 10 seconds to rate it and tap Helped (+1 Signature) if it helped.';
    const link = row.spark_id ? `/spark/${row.spark_id}?manage=1` : '/dashboard/founder';

    await InAppNotificationService.notify({
      userId: row.founder_id,
      kind: `FOUNDER_RATING_REMINDER_DAY_${bucket}`,
      title,
      body,
      link,
      dedupKey,
    });

    try {
      const { data: uRow } = await supabase
        .from('users')
        .select('email')
        .eq('id', row.founder_id)
        .maybeSingle();
      if (uRow?.email) {
        await NotificationService.send({
          userId: row.founder_id,
          type: 'HELPED',
          recipientEmail: uRow.email,
          data: {
            subject: title,
            body,
            sparkId: row.spark_id,
            actionUrl: `${process.env.FRONTEND_URL || 'http://localhost:7000'}${link}`,
          },
        });
      }
    } catch {
      // non-fatal when email service unavailable
    }

    if (bucket === 5) result.day5Sent++;
    else result.day2Sent++;
  }

  return result;
}
