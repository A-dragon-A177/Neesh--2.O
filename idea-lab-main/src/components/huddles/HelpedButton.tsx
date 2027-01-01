import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
      <div className="inline-flex items-center gap-2">
        <span className="inline-flex h-11 items-center rounded-full bg-brand-soft px-5 text-sm font-semibold text-brand-foreground">
          {HUDDLE_COPY.helped} ({assistsCount})
        </span>
        <Button type="button" variant="ghost" onClick={handleUndo} disabled={busy} title="Undo within 10 minutes">
          Undo
        </Button>
      </div>
    );
  }

  if (showNoteForm) {
    return (
      <form onSubmit={handleSubmitTap} className="w-full rounded-2xl bg-muted p-4">
        <label className="block text-sm font-semibold">
          What will you change?
          <Input
            type="text"
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value.slice(0, 200))}
            placeholder="For example, show the price on the first screen"
            className="mt-2 bg-card font-normal"
            maxLength={200}
            autoFocus
          />
        </label>
        <p className="mt-2 text-[13px] text-muted-foreground">{trimmedNote.length} of 200 letters, at least 10</p>
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setShowNoteForm(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !isNoteValid}>
            Save
          </Button>
        </div>
      </form>
    );
  }

  return (
    <Button type="button" variant="secondary" onClick={() => setShowNoteForm(true)} disabled={busy} title={`Give +1 ${HUDDLE_COPY.assist}`}>
      {HUDDLE_COPY.helped} ({assistsCount})
    </Button>
  );
};
