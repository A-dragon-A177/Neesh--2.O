import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tag } from '@/components/feed/FeedParts';
import {
  acceptClosingNote,
  rejectClosingNote,
  submitClosingNote,
  type HuddleDTO,
} from '@/lib/huddlesApi';
import { useCalls } from '@/components/calls/callContext';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { ErrorLine, FieldLabel, formatIst, HuddleCard } from './parts';

interface ClosingNoteCardProps {
  huddle: HuddleDTO;
  callerRole: 'FOUNDER' | 'EXPLORER';
  noteUnlocked: boolean;
  onUpdated?: (huddle: HuddleDTO) => void;
}

function formatRemaining(iso?: string | null, nowMs?: number): string {
  if (!iso || !nowMs) return '';
  const diff = new Date(iso).getTime() - nowMs;
  if (diff <= 0) return 'a moment';
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  return `${h}h ${m}m`;
}

export const ClosingNoteCard: React.FC<ClosingNoteCardProps> = ({
  huddle,
  callerRole,
  noteUnlocked,
  onUpdated,
}) => {
  const { enabled: callsOn } = useCalls();
  const [found, setFound] = useState(huddle.note_found || '');
  const [nextSteps, setNextSteps] = useState(huddle.note_next_steps || '');
  const [resource, setResource] = useState(huddle.note_resource || '');
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  if (!isHuddlesEnabled()) return null;

  const canExplorerSubmit =
    callerRole === 'EXPLORER' &&
    noteUnlocked &&
    (huddle.state === 'OPEN' || huddle.state === 'CLOSED_AWAITING_NOTE');

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!found.trim() || !nextSteps.trim()) {
      setErrorMsg('Fill in both boxes first.');
      return;
    }
    setBusy(true);
    try {
      const res = await submitClosingNote(huddle.id, {
        found: found.trim(),
        nextSteps: nextSteps.trim(),
        resource: resource.trim() || null,
      });
      onUpdated?.(res.huddle);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : `Could not send the ${HUDDLE_COPY.closingNote}. Please try again.`);
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await acceptClosingNote(huddle.id);
      onUpdated?.(res.huddle);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not accept the note. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (rejectReason.trim().length < 20) {
      setErrorMsg('Write at least 20 letters so they know what is missing.');
      return;
    }
    setBusy(true);
    try {
      const res = await rejectClosingNote(huddle.id, rejectReason.trim());
      setRejectMode(false);
      onUpdated?.(res.huddle);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send this. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (huddle.note_submitted_at) {
    return (
      <HuddleCard
        title={HUDDLE_COPY.closingNoteTitle}
        aside={
          huddle.state === 'NOTE_SUBMITTED' &&
          huddle.note_auto_accept_at && <Tag tone="blue">Accepted on its own in {formatRemaining(huddle.note_auto_accept_at, nowMs)}</Tag>
        }
      >
        <dl className="space-y-3 text-base leading-relaxed">
          <div>
            <dt className="font-bold">What we found</dt>
            <dd className="whitespace-pre-wrap break-words text-muted-foreground">{huddle.note_found}</dd>
          </div>
          <div>
            <dt className="font-bold">What to do next</dt>
            <dd className="whitespace-pre-wrap break-words text-muted-foreground">{huddle.note_next_steps}</dd>
          </div>
          {huddle.note_resource && (
            <div>
              <dt className="font-bold">Useful link</dt>
              <dd>
                <a href={huddle.note_resource} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-link hover:underline">
                  {huddle.note_resource}
                </a>
              </dd>
            </div>
          )}
        </dl>

        {errorMsg && <ErrorLine>{errorMsg}</ErrorLine>}

        {callerRole === 'FOUNDER' && huddle.state === 'NOTE_SUBMITTED' && (
          <>
            <div className="grid gap-2 sm:flex">
              <Button disabled={busy} onClick={handleAccept}>
                Accept note
              </Button>
              <Button variant="secondary" disabled={busy} aria-expanded={rejectMode} onClick={() => setRejectMode((prev) => !prev)}>
                Something is wrong
              </Button>
            </div>

            {rejectMode && (
              <form onSubmit={handleReject} className="space-y-3 border-t border-border pt-4">
                <div>
                  <FieldLabel htmlFor="note-reject" count={`${rejectReason.trim().length}/500`}>
                    What is missing or wrong?
                  </FieldLabel>
                  <Textarea id="note-reject" rows={3} minLength={20} maxLength={500} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                  <p className="mt-2 text-[13px] text-muted-foreground">At least 20 letters. This opens a dispute.</p>
                </div>
                <Button type="submit" variant="destructive" disabled={busy}>
                  Open a dispute
                </Button>
              </form>
            )}
          </>
        )}
      </HuddleCard>
    );
  }

  if (canExplorerSubmit) {
    return (
      <HuddleCard title={`Write the ${HUDDLE_COPY.closingNote}`}>
        <form onSubmit={handleNoteSubmit} className="space-y-4">
          <p className="text-base text-muted-foreground">
            {huddle.state === 'OPEN'
              ? 'Sending it closes the chat. The Founder then has 48 hours to check it.'
              : huddle.note_deadline_at
                ? `Send it before ${formatIst(huddle.note_deadline_at)}.`
                : 'Send it as soon as you can.'}
          </p>
          <div>
            <FieldLabel htmlFor="note-found" count={`${found.length}/300`}>
              What we found
            </FieldLabel>
            <Textarea id="note-found" rows={3} maxLength={300} value={found} onChange={(e) => setFound(e.target.value)} />
          </div>
          <div>
            <FieldLabel htmlFor="note-next" count={`${nextSteps.length}/300`}>
              What to do next
            </FieldLabel>
            <Textarea id="note-next" rows={3} maxLength={300} value={nextSteps} onChange={(e) => setNextSteps(e.target.value)} />
          </div>
          <div>
            <FieldLabel htmlFor="note-link">Useful link (optional)</FieldLabel>
            <Input id="note-link" type="url" maxLength={200} value={resource} onChange={(e) => setResource(e.target.value)} placeholder="https://" />
          </div>
          {errorMsg && <ErrorLine>{errorMsg}</ErrorLine>}
          <Button type="submit" disabled={busy}>
            {busy ? 'Sending' : 'Send note'}
          </Button>
        </form>
      </HuddleCard>
    );
  }

  return (
    <p className="rounded-3xl border border-border bg-card shadow-sm p-5 text-base text-muted-foreground sm:p-6">
      <span className="font-bold text-foreground">The {HUDDLE_COPY.closingNote} comes last.</span> It opens once you have both sent 5 messages{callsOn ? ', or talked for 10 minutes on a video call' : ''}.
    </p>
  );
};
