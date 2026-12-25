import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ShieldAlert,
  CheckCircle,
  Clock,
  Star,
  Send,
  MessageSquare,
  AlertCircle,
  Award,
} from 'lucide-react';
import { PioneerGradeBadge } from '@/components/pioneer/PioneerGradeBadge';
import apiClient from '@/lib/api';

interface SprintSession {
  id: string;
  spotlight_id: string;
  founder_id: string;
  days_purchased: number;
  amount_paise: string;
  state: string;
  guarantee_eligible: boolean;
  pioneer_count: number;
  started_at?: string;
  expires_at?: string;
  claim_window_opens_at?: string;
  claim_window_closes_at?: string;
  ineligibility_reason?: string;
}

interface Interaction {
  id: string;
  explorer_id: string;
  content: string;
  founder_response?: string;
  founder_rating?: number;
  state: string;
  created_at: string;
  explorer?: {
    full_name?: string;
    pioneer_grade?: string;
    headline?: string;
  };
}

export const SprintDashboard: React.FC = () => {
  const { id } = useParams<{ id: string }>();

  const [session, setSession] = useState<SprintSession | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [claiming, setClaiming] = useState<boolean>(false);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Response form state
  const [activeResponseId, setActiveResponseId] = useState<string | null>(null);
  const [responseText, setResponseText] = useState<string>('');
  const [submittingResponse, setSubmittingResponse] = useState<boolean>(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const [lowRatingTarget, setLowRatingTarget] = useState<{ interactionId: string; rating: number } | null>(null);
  const [lowRatingReason, setLowRatingReason] = useState<string>('');
  const [submittingLowRating, setSubmittingLowRating] = useState<boolean>(false);

  useEffect(() => {
    fetchSessionData();
  }, [id]);

  const fetchSessionData = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await apiClient.get<SprintSession>(`/api/sprints/${id}`);
      setSession(data);
    } catch {
      // Fallback simulated session for demo
      setSession({
        id,
        spotlight_id: 'spotlight-1',
        founder_id: 'founder-1',
        days_purchased: 7,
        amount_paise: '700',
        state: 'ACTIVE',
        guarantee_eligible: true,
        pioneer_count: 2,
        started_at: new Date(Date.now() - 3 * 86400000).toISOString(),
        expires_at: new Date(Date.now() + 4 * 86400000).toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleClaimGuarantee = async () => {
    if (!id) return;
    setClaiming(true);
    setError(null);
    try {
      await apiClient.post(`/api/sprints/${id}/guarantee-claim`, {});

      setClaimSuccess('Guarantee claim submitted! 100% of Sprint fee credited to your account balance.');
      if (session) {
        setSession({ ...session, state: 'GUARANTEE_CLAIMED' });
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit guarantee claim');
    } finally {
      setClaiming(false);
    }
  };

  const handleSendResponse = async (interactionId: string) => {
    if (!responseText.trim()) return;
    setSubmittingResponse(true);
    try {
      await apiClient.post(`/api/interactions/${interactionId}/respond`, { responseText });
      setInteractions((prev) =>
        prev.map((i) =>
          i.id === interactionId
            ? { ...i, founder_response: responseText, state: 'RESPONDED' }
            : i
        )
      );
      setActiveResponseId(null);
      setResponseText('');
    } catch (err) {
      console.error('Failed to submit response:', err);
    } finally {
      setSubmittingResponse(false);
    }
  };

  const handleRate = async (interactionId: string, rating: number, reason?: string) => {
    setRateError(null);
    if (rating <= 2 && !reason) {
      setLowRatingTarget({ interactionId, rating });
      setLowRatingReason('');
      return;
    }
    if (rating <= 2 && reason && reason.trim().length < 10) {
      setRateError('A reason of at least 10 characters is required for 1 or 2 star ratings.');
      return;
    }
    setSubmittingLowRating(true);
    try {
      await apiClient.post(`/api/interactions/${interactionId}/rate`, {
        rating,
        ...(reason ? { reason: reason.trim() } : {}),
      });
      setLowRatingTarget(null);
      setLowRatingReason('');
      setInteractions((prev) =>
        prev.map((i) =>
          i.id === interactionId
            ? { ...i, founder_rating: rating, state: 'RATED' }
            : i
        )
      );
    } catch (err: any) {
      const msg = err?.message || 'Failed to save rating';
      setRateError(msg);
      console.error('Failed to rate interaction:', err);
    } finally {
      setSubmittingLowRating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-slate-600 font-medium">
        Loading Sprint Dashboard...
      </div>
    );
  }

  const isClaimable = session?.state === 'GUARANTEE_CLAIMABLE';
  const isClaimed = session?.state === 'GUARANTEE_CLAIMED';
  const pioneerThreshold = 3;
  const pioneerCount = session?.pioneer_count || 0;
  const guaranteeProgress = Math.min(100, (pioneerCount / pioneerThreshold) * 100);

  return (
    <div className="min-h-screen bg-white text-slate-950 py-10 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="relative z-10 max-w-5xl mx-auto space-y-6">
        {/* Error Alert */}
        {error && (
          <div className="p-4 rounded-sm bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-3">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        {/* Guarantee Claim Banner */}
        {isClaimable && (
          <div
            className="p-5 rounded-sm border text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-4"
            style={{
              backgroundColor: '#EF4444',
              borderColor: '#DC2626',
            }}
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 flex-shrink-0 text-white mt-0.5" />
              <div>
                <h2 className="text-lg font-extrabold">100% Sprint Guarantee Claim Available</h2>
                <p className="text-sm opacity-95 mt-0.5">
                  Your 7-day Sprint concluded with {pioneerCount} of 3 guaranteed Rising Pioneers.
                  Claim your full ${Number(session?.amount_paise || 700) / 100} account credit refund.
                </p>
                {session?.claim_window_closes_at && (
                  <div className="text-xs opacity-90 mt-1 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Claim window closes on{' '}
                    {new Date(session.claim_window_closes_at).toLocaleDateString()}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={claiming}
              onClick={handleClaimGuarantee}
              className="px-6 py-3 rounded-sm font-extrabold bg-white text-red-600 hover:bg-slate-100 transition-all shadow-sm flex-shrink-0 whitespace-nowrap disabled:opacity-50"
            >
              {claiming ? 'Claiming...' : 'Claim 100% Credit'}
            </button>
          </div>
        )}

        {/* Claimed Banner */}
        {isClaimed && (
          <div className="p-4 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-3">
            <CheckCircle className="w-5 h-5 flex-shrink-0 text-emerald-600" />
            <div>
              <span className="font-bold">Sprint Guarantee Claimed: </span>
              Full Sprint fee credited to your account balance.
            </div>
          </div>
        )}

        {claimSuccess && (
          <div className="p-4 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-3">
            <CheckCircle className="w-5 h-5 flex-shrink-0 text-emerald-600" />
            <span>{claimSuccess}</span>
          </div>
        )}

        {/* Sprint Header & Gauge Widget */}
        <div className="bg-white border border-[#85CED1] rounded-sm p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2 text-[#0E7C86] text-xs font-bold uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" /> Active Sprint
              </div>
              <h1 className="text-2xl font-extrabold text-slate-950 mt-1">Sprint Performance & Gauge</h1>
            </div>
            <div className="px-3 py-1.5 rounded-sm border border-[#85CED1] bg-[#85CED1]/15 text-xs font-semibold text-slate-700">
              State: <span className="font-extrabold text-[#0E7C86]">{session?.state}</span>
            </div>
          </div>

          <div className="bg-slate-50 rounded-sm p-5 border border-slate-200 mb-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-[#0E7C86]" /> Pioneer Guarantee Progress
              </span>
              <span className="text-sm font-extrabold text-[#0E7C86]">
                {pioneerCount} / {pioneerThreshold} Rising+ Pioneers
              </span>
            </div>
            <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  pioneerCount >= pioneerThreshold ? 'bg-emerald-500' : 'bg-[#85CED1]'
                }`}
                style={{ width: `${guaranteeProgress}%` }}
              />
            </div>
            <div className="text-xs text-slate-600 mt-2 flex justify-between font-medium">
              <span>Goal: 3 verified Rising, Pro, Master, or Elite Pioneers</span>
              <span className="font-bold text-[#0E7C86]">
                {pioneerCount >= pioneerThreshold ? '✓ Guarantee Fulfilled' : 'In Progress'}
              </span>
            </div>
          </div>
        </div>

        {/* Interactions Thread */}
        <div className="bg-white border border-slate-200 rounded-sm p-6 shadow-sm">
          <h2 className="text-xl font-extrabold text-slate-950 mb-4 flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#0E7C86]" /> Pioneer Interaction Thread
          </h2>

          {interactions.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-sm">
              No pioneer interactions recorded yet. Verified domain Pioneers will review your spotlight shortly.
            </div>
          ) : (
            <div className="space-y-6">
              {interactions.map((interaction) => (
                <div
                  key={interaction.id}
                  className="bg-slate-50 border border-slate-200 rounded-sm p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="font-bold text-sm text-slate-950">
                        {interaction.explorer?.full_name || 'Verified Explorer'}
                      </div>
                      <PioneerGradeBadge
                        grade={interaction.explorer?.pioneer_grade || 'RISING'}
                        size="sm"
                      />
                    </div>
                    <div className="text-xs text-slate-500">
                      {new Date(interaction.created_at).toLocaleDateString()}
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {interaction.content}
                  </p>

                  {interaction.founder_response ? (
                    <div className="bg-white border-l-4 border-[#85CED1] p-3 rounded-r-sm text-sm text-slate-800">
                      <div className="text-xs font-bold text-[#0E7C86] mb-1">Founder Response:</div>
                      {interaction.founder_response}
                    </div>
                  ) : activeResponseId === interaction.id ? (
                    <div className="space-y-2 pt-2">
                      <textarea
                        rows={3}
                        value={responseText}
                        onChange={(e) => setResponseText(e.target.value)}
                        placeholder="Write your response to this pioneer's feedback..."
                        className="w-full bg-white border border-slate-200 rounded-sm p-3 text-sm text-slate-950 focus:outline-none focus:border-[#0E7C86]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveResponseId(null)}
                          className="px-3 py-1.5 rounded-sm text-xs text-slate-600 hover:text-slate-950 font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingResponse || !responseText.trim()}
                          onClick={() => handleSendResponse(interaction.id)}
                          className="px-4 py-1.5 rounded-sm text-xs font-extrabold bg-[#85CED1] text-slate-950 hover:bg-[#6EC0C4] flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" /> Send Response
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveResponseId(interaction.id);
                        setResponseText('');
                      }}
                      className="text-xs text-[#0E7C86] hover:underline font-bold"
                    >
                      + Respond to Pioneer
                    </button>
                  )}

                  {rateError && (
                    <div className="mt-2 p-2 rounded-sm bg-red-50 border border-red-200 text-xs text-red-700">
                      {rateError}
                    </div>
                  )}

                  {lowRatingTarget?.interactionId === interaction.id && (
                    <div className="mt-2 p-2.5 rounded-sm bg-amber-50 border border-amber-200 space-y-2">
                      <p className="text-xs font-bold text-amber-900">
                        Reason required for {lowRatingTarget.rating} star{lowRatingTarget.rating === 1 ? '' : 's'} (min 10 chars)
                      </p>
                      <textarea
                        rows={2}
                        value={lowRatingReason}
                        onChange={(e) => setLowRatingReason(e.target.value)}
                        placeholder="Explain what needs improvement (min 10 chars)..."
                        className="w-full bg-white border border-amber-300 rounded-sm p-2 text-xs text-slate-900"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setLowRatingTarget(null);
                            setLowRatingReason('');
                          }}
                          className="px-2.5 py-1 text-xs text-slate-600"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingLowRating || lowRatingReason.trim().length < 10}
                          onClick={() => handleRate(interaction.id, lowRatingTarget.rating, lowRatingReason)}
                          className="px-2.5 py-1 rounded-sm bg-[#85CED1] text-slate-950 font-bold text-xs disabled:opacity-50"
                        >
                          Submit Rating
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                    <span>Rate Interaction Depth:</span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => handleRate(interaction.id, star)}
                          className={`p-1 transition-colors ${
                            (interaction.founder_rating || 0) >= star
                              ? 'text-amber-400'
                              : 'text-slate-300 hover:text-slate-400'
                          }`}
                        >
                          <Star className="w-4 h-4 fill-current" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SprintDashboard;

