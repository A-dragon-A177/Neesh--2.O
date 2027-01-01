import { isStoreApp } from '@/lib/platform';
import React, { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { Stat } from '@/components/feed/FeedParts';
import { PriceLine, PriceOptions, moneyError, usd } from '@/components/money/MoneyParts';
import { Button } from '@/components/ui/button';
import apiClient from '@/lib/api';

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

export interface ChatbotCreditsStatus {
  projectId: string;
  creditsRemaining: number;
  creditsUsed: number;
  questionsRemaining: number;
  unlocked: boolean;
  hasKnowledgeBase?: boolean;
  documentCount?: number;
  chatbotEnabled?: boolean;
  costPerQuestionCredits: number;
  costBreakdown: string[];
  packs: ChatbotCreditPack[];
}

export const ChatbotCreditsGate: React.FC<{
  projectId: string;
  onStatusChange?: (status: ChatbotCreditsStatus) => void;
}> = ({ projectId, onStatusChange }) => {
  const [status, setStatus] = useState<ChatbotCreditsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const [showPacks, setShowPacks] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadCredits = useCallback(async () => {
    try {
      setErrorMsg(null);
      const res = await apiClient.get<ChatbotCreditsStatus>(
        `/api/projects/${projectId}/chatbot-credits`
      );
      setStatus(res);
      onStatusChange?.(res);
    } catch (err: any) {
      setErrorMsg(moneyError(err, 'Your credits did not load. Try again.'));
    } finally {
      setLoading(false);
    }
  }, [projectId, onStatusChange]);

  useEffect(() => {
    if (projectId) loadCredits();
  }, [projectId, loadCredits]);

  const handleBuyPack = async (pack: ChatbotCreditPack) => {
    setPurchasing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiClient.post<{ status: ChatbotCreditsStatus; mockActivated?: boolean }>(
        `/api/projects/${projectId}/chatbot-credits/purchase`,
        { packId: pack.id }
      );
      setStatus(res.status);
      onStatusChange?.(res.status);
      setShowPacks(false);
      setSuccessMsg(
        `${pack.credits.toLocaleString()} credits added${res.mockActivated ? ' (test payment, no money taken).' : '.'}`
      );
    } catch (err: any) {
      setErrorMsg(moneyError(err, 'The pack was not added. Try again.'));
    } finally {
      setPurchasing(false);
    }
  };

  if (loading) {
    return <div role="status" aria-label="Loading your credits" className="h-48 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />;
  }

  if (!status) {
    return (
      <section className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
        <h2 className="text-lg font-extrabold tracking-tight">Chatbot credits</h2>
        <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{errorMsg}</p>
        <Button variant="secondary" onClick={loadCredits} className="mt-4">
          Try again
        </Button>
      </section>
    );
  }

  const unlocked = Boolean(status.unlocked);
  // The store apps do not sell credits. Credits bought on the website still work there.
  const packs = isStoreApp() ? [] : status.packs || [];
  const pack = packs.find((p) => p.dollars === chosen) || packs.find((p) => p.popular) || packs[0];

  return (
    <section
      aria-labelledby="credits-title"
      className={unlocked ? 'rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6' : 'hero-card rounded-3xl border border-link/40 p-5 sm:p-6'}
    >
      <div className="flex items-start gap-4">
        {!unlocked && (
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-link/25 bg-tint text-icon">
            <Lock className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0">
          <h2 id="credits-title" className="text-lg font-extrabold tracking-tight">{unlocked ? 'Chatbot credits' : isStoreApp() ? 'Your chatbot is not on' : 'Buy credits to teach your chatbot'}</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {!unlocked && isStoreApp()
              ? 'This startup has no chatbot credits, so its chatbot cannot answer yet.'
              : '1 credit answers 1 question from an Explorer. Answers come only from what you upload here.'}
          </p>
        </div>
      </div>

      {unlocked && (
        <dl className="mt-4 grid grid-cols-2 gap-2">
          <Stat value={(status.creditsRemaining ?? 0).toLocaleString()} label="Credits left" />
          <Stat value={(status.creditsUsed ?? 0).toLocaleString()} label="Credits used" />
        </dl>
      )}

      {errorMsg && (
        <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {errorMsg}
        </p>
      )}
      {successMsg && (
        <p role="status" className="mt-4 rounded-2xl border border-brand bg-brand-soft/40 px-4 py-3 text-sm font-semibold">
          {successMsg}
        </p>
      )}

      {unlocked && !showPacks && packs.length > 0 && (
        <Button variant="secondary" onClick={() => setShowPacks(true)} className="mt-4 bg-tint text-link hover:bg-tint/70">
          Add credits
        </Button>
      )}

      {(!unlocked || showPacks) && pack && (
        <div className="mt-5 space-y-4">
          <PriceOptions
            label="Choose a pack"
            className="grid-cols-2 sm:grid-cols-4"
            value={pack.dollars}
            onChange={setChosen}
            options={packs.map((p) => ({ value: p.dollars, title: usd(p.dollars), note: `${p.credits.toLocaleString()} credits` }))}
          />
          <PriceLine price={usd(pack.dollars)}>
            {pack.estimatedQuestions.toLocaleString()} answers
            {pack.savingsPercent > 0 && (
              <>
                <br />
                {pack.savingsPercent}% less for each answer
              </>
            )}
          </PriceLine>
          <Button size="lg" disabled={purchasing} onClick={() => handleBuyPack(pack)} className="w-full">
            {purchasing ? 'Starting' : `Get ${pack.credits.toLocaleString()} credits for ${usd(pack.dollars)}`}
          </Button>
        </div>
      )}
    </section>
  );
};

export default ChatbotCreditsGate;
