import React from 'react';
import type { ExplorerCardShowcaseItem } from '@/lib/huddlesApi';

interface ShowcaseNotesProps {
  notes: ExplorerCardShowcaseItem[];
  maxItems?: number;
}

export const ShowcaseNotes: React.FC<ShowcaseNotesProps> = ({ notes, maxItems = 3 }) => {
  const visibleNotes = notes.slice(0, maxItems);
  if (visibleNotes.length === 0) return null;

  return (
    <div data-testid="showcase-notes">
      <h4 className="text-base font-bold">Notes from past Huddles</h4>
      <ul className="mt-2 space-y-2">
        {visibleNotes.map((note, idx) => (
          <li key={`${note.month}-${idx}`} className="space-y-2 rounded-2xl bg-muted p-4 text-sm leading-relaxed">
            <div>
              <p className="font-semibold">What we found</p>
              <p className="break-words text-muted-foreground">{note.found}</p>
            </div>
            <div>
              <p className="font-semibold">Next steps</p>
              <p className="break-words text-muted-foreground">{note.nextSteps}</p>
            </div>
            {note.resource && (
              <a href={note.resource} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-link hover:underline">
                Open the link they shared
              </a>
            )}
            <p className="text-[13px] text-muted-foreground">
              {note.attribution}, {note.month}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
};
