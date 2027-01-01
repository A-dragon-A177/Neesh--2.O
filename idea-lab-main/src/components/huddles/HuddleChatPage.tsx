import { Handshake, Video } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { CardSkeletons, Notice, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { ChatBubble, ChatInput, ChatRoom } from '@/components/chat/ChatParts';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useCalls } from '@/components/calls/callContext';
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
import { huddleStateLabel } from './parts';

function formatTimer(iso?: string | null, nowMs?: number): string {
  if (!iso || !nowMs) return '';
  const diff = new Date(iso).getTime() - nowMs;
  if (diff <= 0) return 'Closed';
  const sec = Math.floor(diff / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}h ${m}m left` : `${m}m ${s}s left`;
}

export const HuddleChatPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const calls = useCalls();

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
      setErrorMsg(err instanceof Error ? err.message : 'Check your connection and try again.');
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

  // A long enough call opens the closing note, like 5 messages do.
  useEffect(() => {
    if (id && calls.countedHuddle === id) void loadAll();
  }, [id, calls.countedHuddle, loadAll]);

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
      setErrorMsg(err instanceof Error ? err.message : 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const showRoom =
    huddle && ['OPEN', 'CLOSED_AWAITING_NOTE', 'NOTE_SUBMITTED', 'DISPUTED', 'COMPLETED'].includes(huddle.state);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 pb-16 pt-6">
        {loading ? (
          <CardSkeletons label={`Loading ${HUDDLE_COPY.huddle}`} />
        ) : !huddle ? (
          <Notice role="alert" title={`Could not open this ${HUDDLE_COPY.huddle}`} text={errorMsg || 'It may have been removed.'}>
            <Button
              onClick={() => {
                setLoading(true);
                setErrorMsg(null);
                void loadAll();
              }}
            >
              Try again
            </Button>
          </Notice>
        ) : (
          <>
            <header className="hero-card rounded-3xl border border-border p-5 sm:p-6">
              <div className="flex flex-wrap gap-1.5">
                <Tag tone="solid">{huddleStateLabel(huddle.state)}</Tag>
                {huddle.agreed_duration_minutes && <Tag>{formatDurationLabel(huddle.agreed_duration_minutes)}</Tag>}
                {(huddle.is_free || huddle.agreed_price_paise) && (
                  <Tag>{huddle.is_free ? 'Free' : formatRupees(huddle.agreed_price_paise)}</Tag>
                )}
                {huddle.state === 'OPEN' && huddle.closes_at && <Tag tone="blue">{formatTimer(huddle.closes_at, nowMs)}</Tag>}
              </div>
              <h1 className="mt-3 break-words text-2xl font-extrabold leading-snug tracking-tight">{huddle.message}</h1>
            </header>

            {huddle.state === 'NEGOTIATING' && (
              <HuddleOfferThread huddle={huddle} offers={offers} callerRole={role} onUpdated={() => loadAll()} />
            )}

            {huddle.state === 'AGREED' && role === 'FOUNDER' && !huddle.is_free && (
              <div className="flex flex-col gap-4 rounded-3xl border border-border bg-card shadow-sm p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div>
                  <SectionTitle icon={Handshake}>You both agreed</SectionTitle>
                  <p className="mt-1 text-base text-muted-foreground">Pay to book your slot.</p>
                </div>
                <Button asChild>
                  <Link to={`/huddles/${huddle.id}/pay`}>Pay now</Link>
                </Button>
              </div>
            )}

            {isChatOpen && calls.enabled && (
              <section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div>
                  <SectionTitle icon={Video}>Talk face to face</SectionTitle>
                  <p className="mt-1 text-base text-muted-foreground">Free video call with the {otherLabel}. Nothing is recorded.</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button disabled={calls.busy} onClick={() => calls.call(huddle.id, otherLabel)}>
                    Start video call
                  </Button>
                  <ReportButton
                    targetType="PROFILE"
                    targetId={role === 'FOUNDER' ? huddle.explorer_id : huddle.founder_id}
                    blockUserId={role === 'EXPLORER' ? huddle.founder_id : undefined}
                  />
                </div>
              </section>
            )}

            {showRoom && (
              <ChatRoom
                title="Chat"
                aside={
                  <span aria-label="Message counters" role="group" className="text-sm text-muted-foreground">
                    You <span className="font-bold text-link">{myCount}/5</span>, {otherLabel}{' '}
                    <span className="font-bold text-link">{otherCount}/5</span>
                  </span>
                }
                empty={messages.length === 0 ? calls.enabled ? 'Say hello. Send 5 messages each, or talk for 10 minutes on a video call.' : 'Say hello. You both need to send 5 messages.' : undefined}
                count={messages.length}
                error={errorMsg}
                footer={
                  isChatOpen ? (
                    <ChatInput value={body} onChange={setBody} onSubmit={handleSend} sending={sending} />
                  ) : (
                    <p className="text-center text-sm text-muted-foreground">This chat is closed. You can still read it.</p>
                  )
                }
              >
                {messages.map((m) => {
                  const isMine = m.sender_id === user?.id;
                  return (
                    <ChatBubble
                      key={m.id}
                      mine={isMine}
                      name={isMine ? 'You' : otherLabel}
                      time={new Date(m.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}
                      note={m.counted ? undefined : 'Too short to count'}
                      action={!isMine && <ReportButton targetType="CHAT" targetId={m.id} blockUserId={m.sender_id} />}
                    >
                      {m.body}
                    </ChatBubble>
                  );
                })}
              </ChatRoom>
            )}

            <ClosingNoteCard huddle={huddle} callerRole={role} noteUnlocked={noteUnlocked} onUpdated={(updated) => setHuddle(updated)} />

            <HuddleWrapUp huddle={huddle} callerRole={role} onUpdated={(updated) => setHuddle(updated)} />
          </>
        )}
      </main>
    </div>
  );
};

export default HuddleChatPage;
