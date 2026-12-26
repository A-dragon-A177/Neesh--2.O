import { supabase } from '../config/supabase';
import { StreakService } from './StreakService';
import { SPARK_FEED_STATES } from '../constants/sparkStates';

export interface DailyQuestionRow {
  id: string;
  day: string;
  sparkId: string;
  prompt: string;
  startupName?: string;
}

export interface DailyQuestionAnswerRow {
  id: string;
  questionId: string;
  explorerId: string;
  day: string;
  answerText: string;
  createdAt: string;
}

export interface DailyQuestionStoreAdapter {
  getQuestionForDay(dayKey: string): Promise<DailyQuestionRow | null>;
  hasAnsweredForDay(explorerId: string, dayKey: string): Promise<boolean>;
  insertAnswer(params: {
    questionId: string;
    explorerId: string;
    day: string;
    answerText: string;
  }): Promise<DailyQuestionAnswerRow>;
  recordActivityDay(explorerId: string, dayKey: string, action: 'DAILY_QUESTION'): Promise<void>;
}

const defaultStore: DailyQuestionStoreAdapter = {
  async getQuestionForDay(dayKey: string): Promise<DailyQuestionRow | null> {
    const { data: existing, error } = await supabase
      .from('daily_questions')
      .select('id, day, spark_id, prompt, sparks(startup_name)')
      .eq('day', dayKey)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed loading daily question: ${error.message}`);
    }
    if (existing) {
      return {
        id: existing.id,
        day: existing.day,
        sparkId: existing.spark_id,
        prompt: existing.prompt,
        startupName: (existing.sparks as any)?.startup_name || undefined,
      };
    }

    // Auto-select one existing Spark deterministically for today's question if none scheduled yet
    const { data: sparkRow, error: spErr } = await supabase
      .from('sparks')
      .select('id, startup_name, biggest_unknown')
      .in('state', [...SPARK_FEED_STATES])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (spErr || !sparkRow) {
      return null;
    }

    const prompt = sparkRow.biggest_unknown
      ? `For ${sparkRow.startup_name}: what would you test first about "${String(sparkRow.biggest_unknown).slice(0, 140)}"?`
      : `For ${sparkRow.startup_name}: what is the riskiest assumption the founder should test this week?`;

    const { data: created, error: insErr } = await supabase
      .from('daily_questions')
      .upsert(
        {
          day: dayKey,
          spark_id: sparkRow.id,
          prompt,
        },
        { onConflict: 'day', ignoreDuplicates: true }
      )
      .select('id, day, spark_id, prompt')
      .maybeSingle();

    if (insErr) {
      const { data: retry } = await supabase
        .from('daily_questions')
        .select('id, day, spark_id, prompt')
        .eq('day', dayKey)
        .maybeSingle();
      if (!retry) throw new Error(insErr.message);
      return {
        id: retry.id,
        day: retry.day,
        sparkId: retry.spark_id,
        prompt: retry.prompt,
        startupName: sparkRow.startup_name,
      };
    }

    if (!created) {
      const { data: retry } = await supabase
        .from('daily_questions')
        .select('id, day, spark_id, prompt')
        .eq('day', dayKey)
        .maybeSingle();
      if (!retry) return null;
      return {
        id: retry.id,
        day: retry.day,
        sparkId: retry.spark_id,
        prompt: retry.prompt,
        startupName: sparkRow.startup_name,
      };
    }

    return {
      id: created.id,
      day: created.day,
      sparkId: created.spark_id,
      prompt: created.prompt,
      startupName: sparkRow.startup_name,
    };
  },

  async hasAnsweredForDay(explorerId: string, dayKey: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('daily_question_answers')
      .select('id')
      .eq('explorer_id', explorerId)
      .eq('day', dayKey)
      .maybeSingle();
    if (error) throw new Error(`Failed checking daily question answer: ${error.message}`);
    return Boolean(data);
  },

  async insertAnswer(params): Promise<DailyQuestionAnswerRow> {
    const { data, error } = await supabase
      .from('daily_question_answers')
      .insert({
        question_id: params.questionId,
        explorer_id: params.explorerId,
        day: params.day,
        answer_text: params.answerText,
      })
      .select('id, question_id, explorer_id, day, answer_text, created_at')
      .single();

    if (error || !data) {
      if (error?.code === '23505') {
        throw new Error('Daily question already answered today');
      }
      throw new Error(`Failed saving daily question answer: ${error?.message || 'unknown error'}`);
    }

    return {
      id: data.id,
      questionId: data.question_id,
      explorerId: data.explorer_id,
      day: data.day,
      answerText: data.answer_text,
      createdAt: data.created_at,
    };
  },

  async recordActivityDay(explorerId: string, dayKey: string, action: 'DAILY_QUESTION') {
    await StreakService.recordServerAction(explorerId, action, new Date(`${dayKey}T12:00:00+05:30`));
  },
};

export class DailyQuestionService {
  private static store: DailyQuestionStoreAdapter = defaultStore;

  public static setStoreAdapter(adapter: DailyQuestionStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultStore;
  }

  /**
   * GET /api/explorer/daily-question
   * Does NOT record an activity day (opening the app never counts).
   */
  public static async getTodayQuestion(
    explorerId: string,
    now: Date = new Date()
  ): Promise<{ question: DailyQuestionRow | null; answeredToday: boolean }> {
    const dayKey = StreakService.toIstDayKey(now);
    const [question, answeredToday] = await Promise.all([
      this.store.getQuestionForDay(dayKey),
      this.store.hasAnsweredForDay(explorerId, dayKey),
    ]);
    return { question, answeredToday };
  }

  /**
   * POST /api/explorer/daily-question/answer
   * Requires >= 20 characters, max 1 answer per day, records DAILY_QUESTION activity day,
   * never creates an interaction review or Signature.
   */
  public static async submitAnswer(
    explorerId: string,
    questionId: string,
    answerText: string,
    now: Date = new Date()
  ): Promise<DailyQuestionAnswerRow> {
    const dayKey = StreakService.toIstDayKey(now);
    const trimmed = (answerText || '').trim();
    if (trimmed.length < 20) {
      throw new Error('Daily question answer must be at least 20 characters');
    }

    const question = await this.store.getQuestionForDay(dayKey);
    if (!question || (questionId && question.id !== questionId)) {
      throw new Error('Today daily question not found');
    }

    const already = await this.store.hasAnsweredForDay(explorerId, dayKey);
    if (already) {
      throw new Error('You have already answered the daily question today');
    }

    const saved = await this.store.insertAnswer({
      questionId: question.id,
      explorerId,
      day: dayKey,
      answerText: trimmed,
    });

    await this.store.recordActivityDay(explorerId, dayKey, 'DAILY_QUESTION');
    return saved;
  }
}
