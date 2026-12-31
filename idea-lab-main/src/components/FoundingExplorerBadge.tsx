import React from 'react';
import { Award } from 'lucide-react';
import { FOUNDING_EXPLORER_COMMISSION_FREE_DAYS } from '@/constants/pricing';

export interface FoundingExplorerBadgeProps {
  position?: number | string | null;
  commissionFreeUntil?: string | Date | null;
  className?: string;
}

export const FoundingExplorerBadge: React.FC<FoundingExplorerBadgeProps> = ({
  position,
  commissionFreeUntil,
  className = '',
}) => {
  const until = commissionFreeUntil ? new Date(commissionFreeUntil) : null;
  // Once the free days are over, only the badge itself stays.
  const freeText = !until
    ? `, no commission for ${FOUNDING_EXPLORER_COMMISSION_FREE_DAYS} days`
    : until.getTime() > Date.now()
      ? `, no commission until ${until.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
      : '';

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-lg border border-brand bg-brand-soft px-3 py-1.5 text-sm font-bold text-brand-foreground ${className}`}
      title="One of the first Explorers on Neesh"
    >
      <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
      Founding Explorer{position ? ` ${position}` : ''}{freeText}
    </span>
  );
};

export default FoundingExplorerBadge;
