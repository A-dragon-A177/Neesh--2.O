import { supabase } from '../config/supabase';
import { HuddleService, type HuddleState } from './HuddleService';
import { InAppNotificationService } from './InAppNotificationService';

/** What people read when a Huddle moves on. Invites and new terms are sent by HuddleOfferService. */
const WORDS: Partial<Record<HuddleState, [title: string, body: string]>> = {
  AGREED: ['Your Huddle is agreed', 'The founder pays next to confirm it.'],
  SCHEDULED: ['Your Huddle is booked', 'Open it to see the start time.'],
  OPEN: ['Your Huddle is open', 'You can start chatting now.'],
  CLOSED_AWAITING_NOTE: ['Your Huddle chat has ended', 'The Explorer writes the closing note next.'],
  NOTE_SUBMITTED: ['The closing note is ready', 'Open the Huddle to read it.'],
  DISPUTED: ['A Huddle needs a check', 'The closing note was not accepted. We are looking at it.'],
  DECLINED: ['Huddle invite declined', 'The terms were not accepted this time.'],
  EXPIRED: ['Huddle invite expired', 'Nobody replied in time.'],
  CANCELLED: ['Your Huddle was cancelled', 'Open it to see what happened.'],
  COMPLETED: ['Your Huddle is complete', 'Open it to leave a review.'],
  REFUNDED: ['Your Huddle was refunded', 'Open it to see the details.'],
  NOT_COMPLETED: ['Your Huddle was not completed', 'Open it to see what happened.'],
};

/** Shows one alert per step in the bell and on the phone, but not to the person who took the step. */
export const registerHuddleNotices = () =>
  HuddleService.registerTransitionHook(async ({ huddle, toState, actor }) => {
    const words = WORDS[toState];
    // A free Huddle goes straight from agreed to booked or open, so one alert is enough.
    if (!words || (toState === 'AGREED' && huddle.is_free)) return;
    const { data } = await supabase.from('explorer_profiles').select('user_id').eq('id', huddle.explorer_id).maybeSingle();
    const people = [
      { role: 'FOUNDER', userId: huddle.founder_id },
      { role: 'EXPLORER', userId: data?.user_id },
    ];
    for (const { role, userId } of people) {
      if (!userId || role === actor) continue;
      await InAppNotificationService.notify({
        userId: String(userId),
        kind: `HUDDLE_${toState}`,
        title: words[0],
        body: words[1],
        link: `/huddles/${huddle.id}`,
        dedupKey: `huddle_${huddle.id}_${toState}_${userId}`,
      });
    }
  });
