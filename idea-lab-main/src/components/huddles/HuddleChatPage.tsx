import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, Clock, CreditCard, Loader2, Send } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ReportButton } from '@/components/safety/ReportButton';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import {
  getHuddleDetails,
  listHuddleMessages,
  sendHuddleMessage,
  type HuddleDTO,
  type HuddleMessageDTO,
  type HuddleOfferDTO,
} from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';
import { formatDurationLabel, formatRupees } from './money';
import { HuddleOfferThread } from './HuddleOfferThread';
import { ClosingNoteCard } from './ClosingNoteCard';
import { HuddleWrapUp } from './HuddleWrapUp';

function formatTimer(iso?: string | null, nowMs?: number): string {
  if (!iso || !nowMs) return '—';
  const diff = new Date(iso).getTime() - nowMs;
  if (diff <= 0) return 'Closed';
  const sec = Math.floor(diff / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${m}m ${s}s`;
}

export const HuddleChatPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [huddle, setHuddle] = useState<HuddleDTO | null>(null);
  const [role, setRole] = useState<'FOUNDER' | 'EXPLORER'>('FOUNDER');
  const [offers, setOffers] = useState<HuddleOfferDTO[]>([]);
  const [messages, setMessages] = useState<HuddleMessageDTO[]>([]);
  const [founderCount, setFounderCount] = useState(0);
  const [explorerCount, setExplorerCount] = useState(0);
  const [noteUnlocked, setNoteUnlocked] = useState(false);

  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const loadAll = useCallback(async () => {
    if (!id) return;
    try {
      const [details, msgs] = await Promise.all([
        getHuddleDetails(id),
        listHuddleMessages(id),
      ]);
      setHuddle(details.huddle);
      setRole(details.role);
      setOffers(details.offers);
      setMessages(msgs.messages);
      setFounderCount(msgs.founderMsgCount);
      setExplorerCount(msgs.explorerMsgCount);
      setNoteUnlocked(msgs.noteUnlocked);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : `Unable to load ${HUDDLE_COPY.huddle}`);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isHuddlesEnabled()) return;
    void loadAll();
  }, [loadAll]);

  // Realtime message list subscription — counters always refetched from API, never counted client-side
  useEffect(() => {
    if (!id || !isHuddlesEnabled()) return;
    const channel = supabase
      .channel(`huddle-messages-${id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'huddle_messages',
          filter: `huddle_id=eq.${id}`,
        },
        () => {
          listHuddleMessages(id)
            .then((res) => {
              setMessages(res.messages);
              setFounderCount(res.founderMsgCount);
              setExplorerCount(res.explorerMsgCount);
              setNoteUnlocked(res.noteUnlocked);
            })
            .catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  if (!isHuddlesEnabled()) return null;

  const isChatOpen =
    huddle?.state === 'OPEN' &&
    (!huddle.closes_at || new Date(huddle.closes_at).getTime() > nowMs);

  const myCount = role === 'FOUNDER' ? founderCount : explorerCount;
  const otherCount = role === 'FOUNDER' ? explorerCount : founderCount;
  const otherLabel = role === 'FOUNDER' ? 'Explorer' : 'Founder';

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !body.trim()) return;
    setErrorMsg(null);
    setSending(true);
    try {
      const res = await sendHuddleMessage(id, body);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setFounderCount(res.founderMsgCount);
      setExplorerCount(res.explorerMsgCount);
      setNoteUnlocked(res.noteUnlocked);
      setBody('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <Navbar />
      <main className="flex-1 pt-28 pb-20 px-4 max-w-4xl mx-auto w-full space-y-6">
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-[#0E7C86]" />
          </div>
        ) : !huddle ? (
          <div className="p-6 rounded-sm border border-red-200 bg-red-50 text-red-700 text-sm">
            {errorMsg || `${HUDDLE_COPY.huddle} not found.`}
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="bg-white border border-[#85CED1] rounded-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-[#0E7C86]">
                  <span>{HUDDLE_COPY.huddle}</span>
                  <span>·</span>
                  <span>{huddle.state}</span>
                  {huddle.agreed_duration_minutes && (
                    <>
                      <span>·</span>
                      <span>{formatDurationLabel(huddle.agreed_duration_minutes)}</span>
                    </>
                  )}
                  <span>·</span>
                  <span>
                    {huddle.is_free ? 'Free' : formatRupees(huddle.agreed_price_paise)}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-950 mt-1">{huddle.message}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {huddle.state === 'OPEN' && huddle.closes_at && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                    <Clock className="w-3.5 h-3.5" />
                    {formatTimer(huddle.closes_at, nowMs)}
                  </span>
                )}
                <span
                  aria-label="Message counters"
                  className="px-3 py-1 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] text-xs font-extrabold"
                >
                  You {myCount}/5 · {otherLabel} {otherCount}/5
                </span>
              </div>
            </div>

            {huddle.state === 'NEGOTIATING' && (
              <HuddleOfferThread
                huddle={huddle}
                offers={offers}
                callerRole={role}
                onUpdated={() => loadAll()}
              />
            )}

            {huddle.state === 'AGREED' && role === 'FOUNDER' && !huddle.is_free && (
              <div className="p-5 rounded-sm bg-amber-50 border border-amber-300 flex items-center justify-between gap-4">
                <div className="text-xs text-amber-900">
                  <strong>Terms agreed!</strong> Complete payment to confirm your slot.
                </div>
                <Link
                  to={`/huddles/${huddle.id}/pay`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
                >
                  <CreditCard className="w-3.5 h-3.5" /> Pay Now →
                </Link>
              </div>
            )}

            {/* Chat room */}
            {(huddle.state === 'OPEN' ||
              huddle.state === 'CLOSED_AWAITING_NOTE' ||
              huddle.state === 'NOTE_SUBMITTED' ||
              huddle.state === 'DISPUTED' ||
              huddle.state === 'COMPLETED') && (
              <div className="bg-white border border-slate-200 rounded-sm p-5 space-y-4">
                <div className="max-h-96 overflow-y-auto space-y-3 pr-1">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8">
                      No messages yet. Send at least 5 meaningful messages (2+ characters each) from both sides.
                    </p>
                  ) : (
                    messages.map((m) => {
                      const isMine = m.sender_id === user?.id;
                      return (
                        <div
                          key={m.id}
                          className={`p-3 rounded-sm text-xs max-w-[85%] ${
                            isMine
                              ? 'ml-auto bg-[#85CED1]/20 border border-[#85CED1]'
                              : 'mr-auto bg-slate-50 border border-slate-200'
                          }`}
                        >
                          <p className="text-slate-900 leading-relaxed whitespace-pre-wrap">{m.body}</p>
                          <div className="mt-1 flex items-center justify-between gap-3 text-[10px] text-slate-500">
                            <span>{new Date(m.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
                            <div className="flex items-center gap-2">
                              {!m.counted && <span className="italic">not counted (&lt;2 chars)</span>}
                              {!isMine && <ReportButton targetType="CHAT" targetId={m.id} blockUserId={m.sender_id} />}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {errorMsg && (
                  <div className="p-2.5 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" /> <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSend} className="flex gap-2 pt-3 border-t border-slate-200">
                  <input
                    type="text"
                    maxLength={2000}
                    disabled={!isChatOpen || sending}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={
                      isChatOpen
                        ? 'Type your message (2+ chars count toward completion)...'
                        : 'Chat is read-only'
                    }
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-sm px-3.5 py-2.5 text-xs disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={!isChatOpen || sending || !body.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" /> Send
                  </button>
                </form>
              </div>
            )}

            <ClosingNoteCard
              huddle={huddle}
              callerRole={role}
              noteUnlocked={noteUnlocked}
              onUpdated={(updated) => setHuddle(updated)}
            />

            <HuddleWrapUp
              huddle={huddle}
              callerRole={role}
              onUpdated={(updated) => setHuddle(updated)}
            />
          </>
        )}
      </main>
      <FooterSection />
    </div>
  );
};

export default HuddleChatPage;
