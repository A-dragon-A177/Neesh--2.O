import React, { useState } from 'react';
import { HeartHandshake, Undo2 } from 'lucide-react';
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
  const [busy, setBusy] = useState<boolean>(false);

  if (!isHuddlesEnabled() || !canTap) return null;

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

  const handleTap = async () => {
    if (busy || helped) return;
    const prevCount = assistsCount;
    setBusy(true);
    setHelped(true);
    setAssistsCount(prevCount + 1);
    try {
      const res = await tapHelped(interactionId);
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

  return (
    <button
      type="button"
      onClick={handleTap}
      disabled={busy}
      title={`Give +1 ${HUDDLE_COPY.assist}`}
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm border border-[#85CED1] bg-[#85CED1]/15 hover:bg-[#85CED1]/30 text-slate-900 text-xs font-bold transition-colors disabled:opacity-50"
    >
      <HeartHandshake className="w-3.5 h-3.5 text-[#0E7C86]" />
      {HUDDLE_COPY.helped} ({assistsCount})
    </button>
  );
};
