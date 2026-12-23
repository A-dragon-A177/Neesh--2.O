import React from 'react';
import { ExternalLink, Quote } from 'lucide-react';
import type { ExplorerCardShowcaseItem } from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';

interface ShowcaseNotesProps {
  notes: ExplorerCardShowcaseItem[];
  maxItems?: number;
}

export const ShowcaseNotes: React.FC<ShowcaseNotesProps> = ({
  notes,
  maxItems = 3,
}) => {
  const visibleNotes = notes.slice(0, maxItems);
  if (visibleNotes.length === 0) return null;

  return (
    <div className="space-y-3" data-testid="showcase-notes">
      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E7C86]">
        Consented {HUDDLE_COPY.closingNoteTitle}s ({visibleNotes.length})
      </div>
      <div className="space-y-2.5">
        {visibleNotes.map((note, idx) => (
          <div
            key={`${note.month}-${idx}`}
            className="rounded-sm border border-[#85CED1]/50 bg-slate-50/80 p-3.5 text-xs space-y-2"
          >
            <div className="flex items-start gap-2">
              <Quote className="w-3.5 h-3.5 text-[#0E7C86] mt-0.5 shrink-0" />
              <div className="space-y-1.5 flex-1">
                <div>
                  <span className="font-bold text-slate-900 block">What we found:</span>
                  <p className="text-slate-700 leading-relaxed">{note.found}</p>
                </div>
                <div>
                  <span className="font-bold text-slate-900 block">Next steps:</span>
                  <p className="text-slate-700 leading-relaxed">{note.nextSteps}</p>
                </div>
                {note.resource && (
                  <a
                    href={note.resource}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0E7C86] font-semibold hover:underline"
                  >
                    Resource <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-500 font-medium">
              <span>{note.attribution}</span>
              <span>{note.month}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
