import { supabase } from '../config/supabase';

export interface ChatbotCreditPack {
  id: string;
  name: string;
  dollars: number;
  credits: number;
  estimatedQuestions: number;
  pricePerQuestionUsd: number;
  savingsPercent: number;
  popular?: boolean;
}

export const CHATBOT_CREDIT_PACKS: readonly ChatbotCreditPack[] = [
  {
    id: 'starter',
    name: 'Starter',
    dollars: 2,
    credits: 200,
    estimatedQuestions: 200,
    pricePerQuestionUsd: 0.01,
    savingsPercent: 0,
  },
  {
    id: 'growth',
    name: 'Growth',
    dollars: 5,
    credits: 600,
    estimatedQuestions: 600,
    pricePerQuestionUsd: 0.0083,
    savingsPercent: 17,
    popular: true,
  },
  {
    id: 'scale',
    name: 'Scale',
    dollars: 10,
    credits: 1500,
    estimatedQuestions: 1500,
    pricePerQuestionUsd: 0.0067,
    savingsPercent: 33,
  },
  {
    id: 'pro',
    name: 'Pro',
    dollars: 25,
    credits: 4500,
    estimatedQuestions: 4500,
    pricePerQuestionUsd: 0.0056,
    savingsPercent: 44,
  },
];

export class ChatbotCreditsError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}

export class ChatbotCreditsService {
  public static async getChatbotReadiness(projectId: string): Promise<{
    enabled: boolean;
    hasCredits: boolean;
    creditsRemaining: number;
    creditsUsed: number;
    hasKnowledgeBase: boolean;
    documentCount: number;
  }> {
    const [{ data: balanceRow }, { count: docCount }] = await Promise.all([
      supabase
        .from('chatbot_credit_balances')
        .select('credits_remaining, credits_used')
        .eq('project_id', projectId)
        .maybeSingle(),
      supabase
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .neq('is_active', false),
    ]);

    const creditsRemaining = Number(balanceRow?.credits_remaining || 0);
    const creditsUsed = Number(balanceRow?.credits_used || 0);
    const documentCount = Number(docCount || 0);
    const hasCredits = creditsRemaining > 0;
    const hasKnowledgeBase = documentCount > 0;

    return {
      enabled: hasCredits && hasKnowledgeBase,
      hasCredits,
      creditsRemaining,
      creditsUsed,
      hasKnowledgeBase,
      documentCount,
    };
  }

  public static async consumeCredit(projectId: string): Promise<boolean> {
    const { data: existing } = await supabase
      .from('chatbot_credit_balances')
      .select('credits_remaining, credits_used')
      .eq('project_id', projectId)
      .maybeSingle();

    const currentRemaining = Number(existing?.credits_remaining || 0);
    if (currentRemaining <= 0) return false;

    const { error } = await supabase
      .from('chatbot_credit_balances')
      .update({
        credits_remaining: currentRemaining - 1,
        credits_used: Number(existing?.credits_used || 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq('project_id', projectId)
      .eq('credits_remaining', currentRemaining);

    return !error;
  }

  public static async getStatus(projectId: string) {
    const [readiness, { data: txRows }] = await Promise.all([
      this.getChatbotReadiness(projectId),
      supabase
        .from('chatbot_credit_ledger')
        .select('id, delta, amount_dollars, pack_id, reason, payment_ref, created_at')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    return {
      projectId,
      creditsRemaining: readiness.creditsRemaining,
      creditsUsed: readiness.creditsUsed,
      questionsRemaining: readiness.creditsRemaining,
      unlocked: readiness.hasCredits,
      hasKnowledgeBase: readiness.hasKnowledgeBase,
      documentCount: readiness.documentCount,
      chatbotEnabled: readiness.enabled,
      costPerQuestionCredits: 1,
      costBreakdown: [
        'Query embedding & semantic vector search across your Knowledge Base',
        'Context ranking & grounding check to prevent hallucinated answers',
        'LLM response generation tailored to each Explorer question',
      ],
      packs: CHATBOT_CREDIT_PACKS,
      recentTransactions: (txRows || []).map((t: any) => ({
        id: t.id,
        delta: Number(t.delta || 0),
        amountDollars: Number(t.amount_dollars || 0),
        packId: t.pack_id || null,
        reason: t.reason,
        createdAt: t.created_at,
      })),
    };
  }

  public static async purchasePack(projectId: string, userId: string | undefined, packId: string) {
    const pack = CHATBOT_CREDIT_PACKS.find((p) => p.id === String(packId || '').toLowerCase());
    if (!pack) {
      throw new ChatbotCreditsError(400, 'Invalid credit pack selected.');
    }

    const isLocalMockAllowed =
      process.env.CASHFREE_MOCK === 'true' && process.env.NODE_ENV !== 'production';

    if (!isLocalMockAllowed) {
      throw new ChatbotCreditsError(
        503,
        'Payment gateway is not configured for Chatbot Credits in this environment yet.'
      );
    }

    const { data: existing } = await supabase
      .from('chatbot_credit_balances')
      .select('credits_remaining, credits_used')
      .eq('project_id', projectId)
      .maybeSingle();

    const nextRemaining = Number(existing?.credits_remaining || 0) + pack.credits;
    const nextUsed = Number(existing?.credits_used || 0);

    const { error: upErr } = await supabase
      .from('chatbot_credit_balances')
      .upsert(
        {
          project_id: projectId,
          credits_remaining: nextRemaining,
          credits_used: nextUsed,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'project_id' }
      );

    if (upErr) {
      throw new ChatbotCreditsError(500, upErr.message || 'Failed to update credit balance');
    }

    const paymentRef = `MOCK_CHATBOT_CREDITS_${pack.id}_${Date.now()}`;
    await supabase.from('chatbot_credit_ledger').insert({
      project_id: projectId,
      user_id: userId || null,
      delta: pack.credits,
      amount_dollars: pack.dollars,
      pack_id: pack.id,
      reason: `PACK_PURCHASE_${pack.id.toUpperCase()}`,
      payment_ref: paymentRef,
    });

    const status = await this.getStatus(projectId);
    return {
      mockActivated: true,
      pack,
      status,
    };
  }
}
