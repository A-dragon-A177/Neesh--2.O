import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, FileCheck2, Lock, XCircle } from 'lucide-react';
import {
  acceptClosingNote,
  rejectClosingNote,
  submitClosingNote,
  type HuddleDTO,
} from '@/lib/huddlesApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';

interface ClosingNoteCardProps {
  huddle: HuddleDTO;
  callerRole: 'FOUNDER' | 'EXPLORER';
  noteUnlocked: boolean;
  onUpdated?: (huddle: HuddleDTO) => void;
}

function formatRemaining(iso?: string | null, nowMs?: number): string {
  if (!iso || !nowMs) return '—';
  const diff = new Date(iso).getTime() - nowMs;
  if (diff <= 0) return 'Due now';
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
      setErrorMsg('Both "What we found" and "What to do next" are required.');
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
      setErrorMsg(err instanceof Error ? err.message : `Failed to submit ${HUDDLE_COPY.closingNote}`);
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
      setErrorMsg(err instanceof Error ? err.message : 'Failed to accept note');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (rejectReason.trim().length < 20) {
      setErrorMsg('Rejection reason must be at least 20 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await rejectClosingNote(huddle.id, rejectReason.trim());
      setRejectMode(false);
      onUpdated?.(res.huddle);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reject note');
    } finally {
      setBusy(false);
    }
  };

  // Already submitted (NOTE_SUBMITTED, DISPUTED, COMPLETED)
  if (huddle.note_submitted_at) {
    return (
      <div className="bg-white border border-[#85CED1] rounded-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-950">
            <FileCheck2 className="w-4 h-4 text-[#0E7C86]" />
            {HUDDLE_COPY.closingNoteTitle}
          </div>
          {huddle.state === 'NOTE_SUBMITTED' && huddle.note_auto_accept_at && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
              <Clock className="w-3.5 h-3.5" />
              Auto-accepts in {formatRemaining(huddle.note_auto_accept_at, nowMs)}
            </span>
          )}
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <span className="font-bold text-slate-900 block mb-0.5">What we found</span>
            <p className="text-slate-700 leading-relaxed">{huddle.note_found}</p>
          </div>
          <div>
            <span className="font-bold text-slate-900 block mb-0.5">What to do next</span>
            <p className="text-slate-700 leading-relaxed">{huddle.note_next_steps}</p>
          </div>
          {huddle.note_resource && (
            <div>
              <span className="font-bold text-slate-900 block mb-0.5">Extra resource</span>
              <a
                href={huddle.note_resource}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0E7C86] font-semibold hover:underline"
              >
                {huddle.note_resource}
              </a>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* S7: Founder review actions */}
        {callerRole === 'FOUNDER' && huddle.state === 'NOTE_SUBMITTED' && (
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleAccept}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Accept {HUDDLE_COPY.closingNoteTitle}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejectMode((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-slate-700 text-xs font-bold disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" /> Reject (Dispute)
              </button>
            </div>

            {rejectMode && (
              <form onSubmit={handleReject} className="space-y-2.5 p-3.5 rounded-sm bg-red-50/50 border border-red-200">
                <label className="block text-xs font-bold text-red-900">
                  Reason for rejection (20–500 characters)
                </label>
                <textarea
                  rows={3}
                  minLength={20}
                  maxLength={500}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Explain what was missing from the closing note..."
                  className="w-full bg-white border border-red-200 rounded-sm p-2.5 text-xs text-slate-900"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{rejectReason.trim().length}/500</span>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-1.5 rounded-sm bg-red-600 text-white font-bold text-xs disabled:opacity-50"
                  >
                    Submit Dispute
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    );
  }

  // Explorer Note Form when unlocked
  if (canExplorerSubmit) {
    return (
      <form onSubmit={handleNoteSubmit} className="bg-white border border-[#85CED1] rounded-sm p-5 space-y-4">
        <div className="border-b border-slate-200 pb-3">
          <h3 className="text-sm font-extrabold text-slate-950">
            Write {HUDDLE_COPY.closingNoteTitle}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {huddle.state === 'OPEN'
              ? 'Submitting now will close the chat and start the founder 48-hour review window.'
              : `Submit before ${huddle.note_deadline_at ? new Date(huddle.note_deadline_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'deadline'}.`}
          </p>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            What we found ({found.length}/300)
          </label>
          <textarea
            rows={2}
            maxLength={300}
            value={found}
            onChange={(e) => setFound(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-sm p-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            What to do next ({nextSteps.length}/300)
          </label>
          <textarea
            rows={2}
            maxLength={300}
            value={nextSteps}
            onChange={(e) => setNextSteps(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-sm p-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            One extra resource URL (optional, {resource.length}/200)
          </label>
          <input
            type="url"
            maxLength={200}
            value={resource}
            onChange={(e) => setResource(e.target.value)}
            placeholder="https://..."
            className="w-full bg-slate-50 border border-slate-200 rounded-sm px-3 py-2 text-xs"
          />
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold disabled:opacity-50"
        >
          {busy ? 'Submitting...' : `Submit ${HUDDLE_COPY.closingNoteTitle}`}
        </button>
      </form>
    );
  }

  // Locked state
  return (
    <div className="p-4 rounded-sm bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-600 flex items-center gap-3">
      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
      <span>
        <strong>{HUDDLE_COPY.closingNoteTitle} locked:</strong> unlocks once both sides send 5 counted
        messages (or at chat close if the Explorer has 5+).
      </span>
    </div>
  );
};
