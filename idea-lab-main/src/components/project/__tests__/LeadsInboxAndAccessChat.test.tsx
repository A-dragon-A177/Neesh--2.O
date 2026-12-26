import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@/test/test-utils';
import ValidatedBuyersList from '../ValidatedBuyersList';
import type { ValidatedBuyer } from '@/hooks/useValidatedBuyers';

describe('ValidatedBuyersList Part 3 controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buyers: ValidatedBuyer[] = [
    {
      id: 'm1',
      name: 'Requested Buyer',
      email: 'req@example.com',
      occupation: 'CTO',
      validationTier: 'GOLD',
      engagementScore: 80,
      hasExplicitIntent: true,
      lastInteractionAt: '2026-12-26T00:00:00Z',
      accessStatus: 'REQUESTED',
    },
    {
      id: 'm2',
      name: 'Accepted Buyer',
      email: 'acc@example.com',
      occupation: 'Founder',
      validationTier: 'SILVER',
      engagementScore: 60,
      hasExplicitIntent: true,
      lastInteractionAt: '2026-12-26T00:00:00Z',
      accessStatus: 'ACCEPTED',
      accessChatId: 'chat-123',
    },
    {
      id: 'm3',
      name: 'Declined Buyer',
      email: 'dec@example.com',
      occupation: 'PM',
      validationTier: 'BRONZE',
      engagementScore: 30,
      hasExplicitIntent: true,
      lastInteractionAt: '2026-12-26T00:00:00Z',
      accessStatus: 'DECLINED',
    },
  ];

  it('filters leads by New / Accepted / Declined and exposes CSV export & Private Chat', () => {
    const onExportCsv = vi.fn().mockResolvedValue(undefined);
    render(
      <ValidatedBuyersList
        buyers={buyers}
        onExportCsv={onExportCsv}
        onSaveLeadNote={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByText('Requested Buyer')).toBeInTheDocument();
    expect(screen.getByText('Accepted Buyer')).toBeInTheDocument();
    expect(screen.getByText('Declined Buyer')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Accepted' }));
    expect(screen.queryByText('Requested Buyer')).not.toBeInTheDocument();
    expect(screen.getByText('Accepted Buyer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Private Chat/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Declined' }));
    expect(screen.getByText('Declined Buyer')).toBeInTheDocument();
    expect(screen.queryByText('Accepted Buyer')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    expect(screen.getByText('Requested Buyer')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(onExportCsv).toHaveBeenCalledTimes(1);
  });
});
