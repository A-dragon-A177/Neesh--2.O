import React from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Stat, Tag } from '@/components/feed/FeedParts';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { timeAgo } from '@/lib/timeAgo';

export interface AudienceExplorerEntry {
  id: string;
  name: string;
  email?: string | null;
  occupation?: string | null;
  userId?: string | null;
  explorerId?: string | null;
  username?: string | null;
  grade?: PioneerGrade | string | null;
  bio?: string | null;
  domainName?: string | null;
  roleTitle?: string | null;
  roleCompany?: string | null;
  roleStatus?: string | null;
  assistsCount?: number;
  huddlesCount?: number;
  interactionCount?: number;
  avgRating?: number | null;
  hasInteracted?: boolean;
  hasExplicitIntent?: boolean;
  interestTagLabel?: string | null;
  interestOtherText?: string | null;
  interestedAt?: string | null;
  feedbackText?: string | null;
  feedbackSubmittedAt?: string | null;
  totalQuestions?: number;
  totalFeedback?: number;
  shortlisted?: boolean;
  accessStatus?: string | null;
  lastSeenAt?: string | null;
}

const ACCESS_LABEL: Record<string, string> = {
  REQUESTED: 'Asked for access',
  PENDING: 'Asked for access',
  ACCEPTED: 'Has access',
  DECLINED: 'Access declined',
  REJECTED: 'Access declined',
};

interface ProfileProps {
  entry: AudienceExplorerEntry;
  onToggleShortlist?: (entry: AudienceExplorerEntry) => void;
  togglingShortlist?: boolean;
  /** Wraps the name, so a dialog can use it as its title. */
  title?: (name: string) => React.ReactNode;
}

/** One person's profile and what they did on this Spotlight. */
export function ExplorerQuickProfile({ entry, onToggleShortlist, togglingShortlist = false, title }: ProfileProps) {
  const questions = entry.totalQuestions || 0;
  const feedback = entry.totalFeedback || 0;
  const access = entry.accessStatus && entry.accessStatus !== 'NONE' ? ACCESS_LABEL[entry.accessStatus.toUpperCase()] || null : null;
  const did = entry.hasExplicitIntent || entry.interestTagLabel || questions > 0 || feedback > 0 || access;

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4 pr-12">
        <Avatar name={entry.name} className="h-16 w-16 text-2xl" />
        <div className="min-w-0">
          {title ? title(entry.name) : <h2 className="break-words text-xl font-extrabold leading-snug tracking-tight">{entry.name}</h2>}
          <p className="mt-0.5 break-words text-sm text-muted-foreground">
            {entry.username ? `@${entry.username}` : entry.occupation || 'Visitor'}
          </p>
          {entry.roleTitle && (
            <p className="mt-1 text-sm font-medium">{[entry.roleTitle, entry.roleCompany].filter(Boolean).join(', ')}</p>
          )}
        </div>
      </div>

      {(entry.grade || entry.domainName) && (
        <div className="flex flex-wrap gap-1.5">
          {entry.grade && <PioneerGradeBadge grade={entry.grade as PioneerGrade} size="sm" />}
          {entry.domainName && <Tag tone="blue">{entry.domainName}</Tag>}
        </div>
      )}

      <div>
        <h3 className="text-base font-bold">About</h3>
        <p className="mt-1 break-words text-base leading-relaxed text-muted-foreground">
          {entry.bio && entry.bio.trim() ? entry.bio : 'No bio added yet.'}
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <Stat value={entry.assistsCount ?? 0} label="Signatures" />
        <Stat value={entry.huddlesCount ?? 0} label="Huddles" />
        <Stat value={entry.avgRating ? Number(entry.avgRating).toFixed(1) : 'None'} label="Rating of 5" />
      </dl>

      <div>
        <h3 className="text-base font-bold">On your Spotlight</h3>
        {did ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {entry.hasExplicitIntent && <Tag tone="lime">Interested</Tag>}
            {entry.interestTagLabel && <Tag tone="blue">{entry.interestTagLabel}</Tag>}
            {questions > 0 && <Tag>{questions === 1 ? '1 question' : `${questions} questions`}</Tag>}
            {feedback > 0 && <Tag>{feedback === 1 ? '1 feedback' : `${feedback} feedbacks`}</Tag>}
            {access && <Tag>{access}</Tag>}
          </div>
        ) : (
          <p className="mt-1 text-base text-muted-foreground">Looked at the page.</p>
        )}
        {entry.feedbackText && <p className="mt-3 whitespace-pre-wrap break-words rounded-2xl bg-muted p-4 text-sm leading-relaxed">{entry.feedbackText}</p>}
        {entry.interestOtherText && <p className="mt-3 break-words rounded-2xl bg-muted p-4 text-sm leading-relaxed">{entry.interestOtherText}</p>}
        {entry.lastSeenAt && <p className="mt-2 text-[13px] text-muted-foreground">Last seen {timeAgo(entry.lastSeenAt)}</p>}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        {entry.username && (
          <Button asChild className="flex-1">
            <Link to={`/explorer/${entry.username}`}>Full profile</Link>
          </Button>
        )}
        {onToggleShortlist && (
          <Button variant="secondary" className="flex-1" disabled={togglingShortlist} onClick={() => onToggleShortlist(entry)}>
            {entry.shortlisted ? 'Remove from Shortlist' : 'Save to Shortlist'}
          </Button>
        )}
      </div>
    </div>
  );
}

interface ExplorerQuickProfileModalProps extends Omit<ProfileProps, 'entry' | 'title'> {
  entry: AudienceExplorerEntry | null;
  onClose: () => void;
}

export const ExplorerQuickProfileModal: React.FC<ExplorerQuickProfileModalProps> = ({ entry, onClose, ...rest }) => {
  if (!entry) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel="Close profile" aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto">
        <ExplorerQuickProfile
          entry={entry}
          {...rest}
          title={(name) => <DialogTitle className="break-words text-xl font-bold leading-snug">{name}</DialogTitle>}
        />
      </DialogContent>
    </Dialog>
  );
};

export default ExplorerQuickProfileModal;
