import { supabase } from '../config/supabase';
import { GRADE_ANTI_CHEAT_RULES } from '../constants/gradeRules';

export type ActivityAction = 'REVIEW' | 'FOUNDER_REPLY' | 'HUDDLE_MESSAGE' | 'DAILY_QUESTION';

export interface HolidayPauseRecord {
  id: string;
  startDay: string; // YYYY-MM-DD
  endDay: string;   // YYYY-MM-DD
  weekdaysCount: number;
  year: number;
}

export interface StreakEvaluationResult {
  currentStreak: number;
  maxStreakInLast30Days: number;
  forgivenMissesLast30Days: number;
  brokenOnDay: string | null;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class StreakService {
  public static toIstDayKey(dateInput: Date | string = new Date()): string {
    const d = new Date(new Date(dateInput).getTime() + IST_OFFSET_MS);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  public static addDays(dayKey: string, deltaDays: number): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }

  public static isWeekday(dayKey: string): boolean {
    const [y, m, d] = dayKey.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return dow >= 1 && dow <= 5;
  }

  public static countWeekdaysInclusive(startDay: string, endDay: string): number {
    if (!DAY_REGEX.test(startDay) || !DAY_REGEX.test(endDay)) {
      throw new Error('Invalid date format. Expected YYYY-MM-DD');
    }
    if (endDay < startDay) {
      throw new Error('endDay must be on or after startDay');
    }
    let count = 0;
    let cur = startDay;
    while (cur <= endDay) {
      if (this.isWeekday(cur)) count += 1;
      cur = this.addDays(cur, 1);
      if (count > 366) break;
    }
    return count;
  }

  public static validateHolidayPause(params: {
    startDay: string;
    endDay: string;
    existingPausesInYear: number;
    now?: Date;
  }): { weekdaysCount: number; year: number } {
    const { startDay, endDay, existingPausesInYear, now = new Date() } = params;
    if (!DAY_REGEX.test(startDay) || !DAY_REGEX.test(endDay)) {
      throw new Error('Holiday pause dates must use YYYY-MM-DD');
    }
    const todayIst = this.toIstDayKey(now);
    if (startDay < todayIst) {
      throw new Error('Holiday pause must start today or later (India time)');
    }
    if (endDay < startDay) {
      throw new Error('Holiday pause endDay cannot be before startDay');
    }
    const year = Number(startDay.slice(0, 4));
    const endYear = Number(endDay.slice(0, 4));
    if (endYear !== year) {
      throw new Error('Holiday pause must stay within a single calendar year');
    }
    if (existingPausesInYear >= GRADE_ANTI_CHEAT_RULES.streakHolidayPausesPerYear) {
      throw new Error(
        `Maximum ${GRADE_ANTI_CHEAT_RULES.streakHolidayPausesPerYear} holiday pauses per year allowed`
      );
    }
    const weekdaysCount = this.countWeekdaysInclusive(startDay, endDay);
    if (weekdaysCount < 1) {
      throw new Error('Holiday pause must cover at least 1 weekday');
    }
    if (weekdaysCount > GRADE_ANTI_CHEAT_RULES.streakMaxHolidayWeekdaysEach) {
      throw new Error(
        `Each holiday pause can cover at most ${GRADE_ANTI_CHEAT_RULES.streakMaxHolidayWeekdaysEach} weekdays`
      );
    }
    return { weekdaysCount, year };
  }

  /**
   * Computes weekday streak, 4 forgiven misses per rolling 30 days, holiday pauses,
   * and 30-day promotion peak lookback. Breaking the streak never demotes.
   */
  public static evaluateStreak(params: {
    activityDays: string[];
    holidayPauses: HolidayPauseRecord[];
    evalDayKey: string;
    forgiveOpenEvalDay?: boolean;
  }): StreakEvaluationResult {
    const { activityDays, holidayPauses, evalDayKey, forgiveOpenEvalDay = false } = params;
    const normalizedDays = activityDays
      .map((d) => String(d).slice(0, 10))
      .filter((d) => DAY_REGEX.test(d) && d <= evalDayKey)
      .sort();

    if (normalizedDays.length === 0) {
      return {
        currentStreak: 0,
        maxStreakInLast30Days: 0,
        forgivenMissesLast30Days: 0,
        brokenOnDay: null,
      };
    }

    const actSet = new Set(normalizedDays);
    const lookbackStart = this.addDays(
      evalDayKey,
      -(GRADE_ANTI_CHEAT_RULES.streakLookbackDaysForPromotion - 1)
    );
    const firstDay = normalizedDays[0];

    const isPaused = (d: string): boolean =>
      holidayPauses.some((p) => d >= p.startDay && d <= p.endDay);

    let streak = 0;
    let maxStreakInLast30Days = 0;
    let brokenOnDay: string | null = null;
    let recentMisses: string[] = [];

    let cur = firstDay;
    while (cur <= evalDayKey) {
      if (this.isWeekday(cur) && !isPaused(cur)) {
        if (actSet.has(cur)) {
          streak += 1;
        } else if (!(forgiveOpenEvalDay && cur === evalDayKey) && streak > 0) {
          const windowStart = this.addDays(cur, -29);
          recentMisses = recentMisses.filter((m) => m >= windowStart);
          recentMisses.push(cur);
          if (recentMisses.length > GRADE_ANTI_CHEAT_RULES.streakForgivenMissesPer30Days) {
            streak = 0;
            brokenOnDay = cur;
            recentMisses = [];
          }
        }
      }

      if (cur >= lookbackStart && streak > maxStreakInLast30Days) {
        maxStreakInLast30Days = streak;
      }
      cur = this.addDays(cur, 1);
    }

    const evalWindowStart = this.addDays(evalDayKey, -29);
    const forgivenMissesLast30Days = recentMisses.filter((m) => m >= evalWindowStart).length;

    return {
      currentStreak: streak,
      maxStreakInLast30Days,
      forgivenMissesLast30Days,
      brokenOnDay,
    };
  }

  /**
   * Server-only activity day writer (1 row per Explorer per IST day).
   * Called strictly after REVIEW, FOUNDER_REPLY, HUDDLE_MESSAGE, or DAILY_QUESTION saves.
   */
  public static async recordServerAction(
    explorerId: string,
    action: ActivityAction,
    now: Date = new Date()
  ): Promise<void> {
    if (!explorerId) return;
    const dayKey = this.toIstDayKey(now);
    try {
      const table = (supabase as any).from?.('explorer_activity_days');
      if (!table || typeof table.upsert !== 'function') return;
      const { error } = await table.upsert(
        {
          explorer_id: explorerId,
          day: dayKey,
          action,
        },
        { onConflict: 'explorer_id,day', ignoreDuplicates: true }
      );
      if (error) {
        console.warn('[StreakService] recordServerAction error:', error.message);
      }
    } catch (err: any) {
      console.warn('[StreakService] recordServerAction non-fatal exception:', err?.message || err);
    }
  }

  public static async createHolidayPause(
    explorerId: string,
    startDay: string,
    endDay: string
  ): Promise<HolidayPauseRecord> {
    const provisionalYear = Number(String(startDay).slice(0, 4));
    const { data: existingRows, error: fetchErr } = await supabase
      .from('explorer_holiday_pauses')
      .select('id, start_day, end_day, weekdays_count, year')
      .eq('explorer_id', explorerId)
      .eq('year', provisionalYear);

    if (fetchErr) {
      throw new Error(`Failed loading holiday pauses: ${fetchErr.message}`);
    }

    const { weekdaysCount, year } = this.validateHolidayPause({
      startDay,
      endDay,
      existingPausesInYear: (existingRows || []).length,
    });

    for (const row of existingRows || []) {
      if (!(endDay < row.start_day || startDay > row.end_day)) {
        throw new Error('Holiday pause overlaps an existing holiday pause');
      }
    }

    const { data: inserted, error: insErr } = await supabase
      .from('explorer_holiday_pauses')
      .insert({
        explorer_id: explorerId,
        start_day: startDay,
        end_day: endDay,
        weekdays_count: weekdaysCount,
        year,
      })
      .select('id, start_day, end_day, weekdays_count, year')
      .single();

    if (insErr || !inserted) {
      throw new Error(`Failed saving holiday pause: ${insErr?.message || 'unknown error'}`);
    }

    return {
      id: inserted.id,
      startDay: inserted.start_day,
      endDay: inserted.end_day,
      weekdaysCount: inserted.weekdays_count,
      year: inserted.year,
    };
  }

  public static async getExplorerStreakSummary(explorerId: string, now: Date = new Date()) {
    const evalDayKey = this.toIstDayKey(now);
    const [actRes, pauseRes] = await Promise.all([
      supabase
        .from('explorer_activity_days')
        .select('day')
        .eq('explorer_id', explorerId)
        .order('day', { ascending: true }),
      supabase
        .from('explorer_holiday_pauses')
        .select('id, start_day, end_day, weekdays_count, year')
        .eq('explorer_id', explorerId)
        .order('start_day', { ascending: true }),
    ]);

    if (actRes.error) throw new Error(actRes.error.message);
    if (pauseRes.error) throw new Error(pauseRes.error.message);

    const pauses: HolidayPauseRecord[] = (pauseRes.data || []).map((r: any) => ({
      id: r.id,
      startDay: r.start_day,
      endDay: r.end_day,
      weekdaysCount: r.weekdays_count,
      year: r.year,
    }));

    return {
      ...this.evaluateStreak({
        activityDays: (actRes.data || []).map((r: any) => r.day),
        holidayPauses: pauses,
        evalDayKey,
        forgiveOpenEvalDay: true,
      }),
      pauses,
    };
  }
}
