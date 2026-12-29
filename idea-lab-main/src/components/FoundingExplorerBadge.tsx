import React from 'react';
import { Award } from 'lucide-react';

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
  const formattedDate = commissionFreeUntil
    ? new Date(commissionFreeUntil).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '90 days';

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-lg border border-brand bg-brand-soft px-3 py-1.5 text-sm font-bold text-brand-foreground ${className}`}
      title="One of the first Explorers on Neesh"
    >
      <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
      Founding Explorer{position ? ` ${position}` : ''}, no commission {commissionFreeUntil ? `until ${formattedDate}` : `for ${formattedDate}`}
    </span>
  );
};

export default FoundingExplorerBadge;
