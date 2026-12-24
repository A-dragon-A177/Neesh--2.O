import React, { useState } from 'react';
import { HeartHandshake, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { tapHelped, undoHelped } from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';

interface HelpedButtonProps {
  interactionId: string;
  canTap: boolean;
  initialHelped?: boolean;
  initialAssistsCount?: number;
  onUpdated?: (nextAssistsCount: number, helped: boolean) => void;
}

export const HelpedButton: React.FC<HelpedButtonProps> = ({
  interactionId,
  canTap,
  initialHelped = false,
  initialAssistsCount = 0,
  onUpdated,
}) => {
  const [helped, setHelped] = useState<boolean>(initialHelped);
  const [assistsCount, setAssistsCount] = useState<number>(initialAssistsCount);
  const [showNoteForm, setShowNoteForm] = useState<boolean>(false);
  const [changeNote, setChangeNote] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  if (!isHuddlesEnabled() || !canTap) return null;

  const trimmedNote = changeNote.replace(/[\r\n]+/g, ' ').trim();
  const isNoteValid = trimmedNote.length >= 10 && trimmedNote.length <= 200;

  const handleUndo = async () => {
    if (busy || !helped) return;
    const prevCount = assistsCount;
    setBusy(true);
    setHelped(false);
    setAssistsCount(Math.max(0, prevCount - 1));
    try {
      const res = await undoHelped(interactionId);
      setAssistsCount(res.assistsCount);
      onUpdated?.(res.assistsCount, false);
      toast.info(`${HUDDLE_COPY.helped} removed.`);
    } catch (err: unknown) {
      setHelped(true);
      setAssistsCount(prevCount);
      toast.error(err instanceof Error ? err.message : 'Undo window (10 minutes) has expired.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitTap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || helped) return;
    if (!isNoteValid) {
      toast.error('Please enter 10-200 characters for "What I will change".');
      return;
    }

    const prevCount = assistsCount;
    setBusy(true);
    setHelped(true);
    setAssistsCount(prevCount + 1);
    setShowNoteForm(false);
    try {
      const res = await tapHelped(interactionId, trimmedNote);
      setAssistsCount(res.assistsCount);
      onUpdated?.(res.assistsCount, true);
      toast.success(`Marked as ${HUDDLE_COPY.helped} (+1 ${HUDDLE_COPY.assist})`, {
        duration: 10000,
        action: {
          label: 'Undo',
          onClick: () => {
            void handleUndo();
          },
        },
      });
    } catch (err: unknown) {
      setHelped(false);
      setAssistsCount(prevCount);
      setShowNoteForm(true);
      toast.error(err instanceof Error ? err.message : `Could not mark ${HUDDLE_COPY.helped}`);
    } finally {
      setBusy(false);
    }
  };

  if (helped) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
          <HeartHandshake className="w-3.5 h-3.5" /> {HUDDLE_COPY.helped} ({assistsCount})
        </span>
        <button
          type="button"
          onClick={handleUndo}
          disabled={busy}
          title="Undo within 10 minutes"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 text-[11px] font-medium"
        >
          <Undo2 className="w-3 h-3" /> Undo
        </button>
      </div>
    );
  }

  if (showNoteForm) {
    return (
      <form onSubmit={handleSubmitTap} className="w-full sm:w-auto flex flex-col gap-1.5 p-2.5 rounded-sm border border-[#85CED1] bg-[#85CED1]/10">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold text-slate-800">
            What I will change <span className="text-slate-500 font-normal">(10–200 chars)</span>
          </label>
          <button
            type="button"
            onClick={() => setShowNoteForm(false)}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Cancel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex flex-col sm:flex-row gap-1.5">
          <input
            type="text"
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value.slice(0, 200))}
            placeholder="e.g., Clarify onboarding pricing on hero screen"
            className="min-w-[230px] px-2.5 py-1 rounded-sm border border-slate-300 bg-white text-xs text-slate-900"
            maxLength={200}
            autoFocus
          />
          <button
            type="submit"
            disabled={busy || !isNoteValid}
            className="px-3 py-1 rounded-sm bg-[#0E7C86] hover:bg-[#0b666e] text-white text-xs font-bold disabled:opacity-50"
          >
            Save {HUDDLE_COPY.helped}
          </button>
        </div>
        <span className={`text-[10px] ${isNoteValid ? 'text-emerald-700' : 'text-slate-500'}`}>
          {trimmedNote.length}/200 characters
        </span>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setShowNoteForm(true)}
      disabled={busy}
      title={`Give +1 ${HUDDLE_COPY.assist}`}
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm border border-[#85CED1] bg-[#85CED1]/15 hover:bg-[#85CED1]/30 text-slate-900 text-xs font-bold transition-colors disabled:opacity-50"
    >
      <HeartHandshake className="w-3.5 h-3.5 text-[#0E7C86]" />
      {HUDDLE_COPY.helped} ({assistsCount})
    </button>
  );
};
