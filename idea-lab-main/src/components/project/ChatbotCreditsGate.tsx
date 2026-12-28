import React, { useCallback, useEffect, useState } from 'react';
import {
  Lock,
  Sparkles,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Zap,
  Database,
  Bot,
  MessageSquare,
} from 'lucide-react';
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
  const [purchasingPack, setPurchasingPack] = useState<string | null>(null);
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
      setErrorMsg(err?.message || 'Failed to load Chatbot Credits.');
    } finally {
      setLoading(false);
    }
  }, [projectId, onStatusChange]);

  useEffect(() => {
    if (projectId) loadCredits();
  }, [projectId, loadCredits]);

  const handleBuyPack = async (pack: ChatbotCreditPack) => {
    setPurchasingPack(pack.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiClient.post<{ status: ChatbotCreditsStatus; mockActivated?: boolean }>(
        `/api/projects/${projectId}/chatbot-credits/purchase`,
        { packId: pack.id }
      );
      setStatus(res.status);
      onStatusChange?.(res.status);
      setSuccessMsg(
        `${pack.credits.toLocaleString()} Chatbot Credits added (~${pack.estimatedQuestions.toLocaleString()} Explorer Q&As)${res.mockActivated ? ' (local sandbox).' : '.'}`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to purchase credit pack.');
    } finally {
      setPurchasingPack(null);
    }
  };

  if (loading) {
    return (
      <div className="p-6 rounded-sm border border-[#85CED1]/70 bg-white flex items-center gap-2 text-xs text-slate-500 mb-6">
        <Loader2 className="w-4 h-4 animate-spin text-[#0E7C86]" /> Loading Chatbot Credits...
      </div>
    );
  }

  const unlocked = Boolean(status?.unlocked);

  return (
    <div className={`rounded-sm border p-5 sm:p-6 mb-6 space-y-5 ${
      unlocked
        ? 'border-emerald-200 bg-emerald-50/40'
        : 'border-[#0E7C86] bg-gradient-to-br from-white via-[#F6FBFC] to-[#85CED1]/15 shadow-sm'
    }`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-sm flex items-center justify-center shrink-0 ${
            unlocked ? 'bg-emerald-100 text-emerald-700' : 'bg-[#85CED1]/30 text-[#0E7C86]'
          }`}>
            {unlocked ? <Zap className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-extrabold text-slate-950">
                {unlocked ? 'RAG Chatbot Unlocked' : 'Unlock RAG Chatbot with Credits'}
              </h3>
              <span className={`px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider ${
                unlocked ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {unlocked ? 'Active' : 'Subscription Locked'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 max-w-xl leading-relaxed">
              Your Knowledge Base &amp; Chatbot use real RAG (embeddings + vector search + AI LLM APIs). Buy pay-as-you-go <strong>Chatbot Credits</strong> like Higgsfield — <strong>1 credit = 1 Explorer question answered</strong>.
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-sm px-4 py-3 text-center shrink-0 min-w-[150px]">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            Credits Remaining
          </div>
          <div className="text-2xl font-black text-slate-950">
            {(status?.creditsRemaining ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] font-semibold text-[#0E7C86]">
            ~{(status?.questionsRemaining ?? 0).toLocaleString()} Q&amp;As left
          </div>
        </div>
      </div>

      {/* Cost Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
        <div className="p-3 rounded-sm bg-white border border-slate-200 flex items-start gap-2">
          <Database className="w-4 h-4 text-[#0E7C86] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-slate-900">Embeddings &amp; Retrieval</div>
            <div className="text-slate-500">Searches your uploaded KB documents for every Explorer question.</div>
          </div>
        </div>
        <div className="p-3 rounded-sm bg-white border border-slate-200 flex items-start gap-2">
          <Bot className="w-4 h-4 text-[#0E7C86] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-slate-900">Grounded LLM Answer</div>
            <div className="text-slate-500">Generates accurate answers strictly from your startup content.</div>
          </div>
        </div>
        <div className="p-3 rounded-sm bg-white border border-slate-200 flex items-start gap-2">
          <MessageSquare className="w-4 h-4 text-[#0E7C86] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-slate-900">1 Credit = 1 Q&amp;A</div>
            <div className="text-slate-500">Credits never expire and work across all Explorer visits.</div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
        </div>
      )}

      {/* Credit Packs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(status?.packs || []).map((pack) => (
          <div
            key={pack.id}
            className={`rounded-sm border p-4 bg-white flex flex-col justify-between gap-3 ${
              pack.popular ? 'border-[#0E7C86] ring-2 ring-[#85CED1]/60 shadow-sm' : 'border-slate-200'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  {pack.name}
                </span>
                {pack.popular && (
                  <span className="px-1.5 py-0.5 rounded-sm bg-[#0E7C86] text-white text-[9px] font-extrabold uppercase">
                    Popular
                  </span>
                )}
                {!pack.popular && pack.savingsPercent > 0 && (
                  <span className="px-1.5 py-0.5 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-extrabold">
                    Save {pack.savingsPercent}%
                  </span>
                )}
              </div>
              <div className="text-3xl font-black text-slate-950">${pack.dollars}</div>
              <div className="text-sm font-extrabold text-[#0E7C86] mt-1">
                {pack.credits.toLocaleString()} Credits
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Up to <strong>{pack.estimatedQuestions.toLocaleString()}</strong> Explorer Q&amp;As
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                ${pack.pricePerQuestionUsd.toFixed(4)} / question
              </div>
            </div>

            <button
              type="button"
              disabled={purchasingPack === pack.id}
              onClick={() => handleBuyPack(pack)}
              className={`w-full py-2 px-3 rounded-sm text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
                pack.popular
                  ? 'bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950'
                  : 'bg-slate-950 hover:bg-slate-800 text-white'
              } disabled:opacity-50`}
            >
              {purchasingPack === pack.id ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Processing...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" /> Buy {pack.credits.toLocaleString()} Credits
                </>
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ChatbotCreditsGate;
