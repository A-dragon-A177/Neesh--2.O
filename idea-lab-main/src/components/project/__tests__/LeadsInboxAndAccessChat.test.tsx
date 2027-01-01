import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/test-utils';
import AudienceHub from '../AudienceHub';

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      viewers: [
        {
          id: 'v1',
          name: 'Asha Viewer',
          username: 'asha_exp',
          grade: 'SCOUT',
          domainName: 'SaaS',
          bio: 'Product lead exploring B2B tools',
          assistsCount: 4,
          huddlesCount: 1,
          avgRating: 4.5,
          hasInteracted: false,
          hasExplicitIntent: false,
          shortlisted: false,
          lastSeenAt: '2026-12-26T00:00:00Z',
        },
      ],
      interacted: [
        {
          id: 'i1',
          name: 'Rohan Investor',
          username: 'rohan_inv',
          grade: 'RISING',
          domainName: 'FinTech',
          hasInteracted: true,
          hasExplicitIntent: true,
          interestTagLabel: 'Pilot Users',
          shortlisted: false,
          lastSeenAt: '2026-12-26T00:00:00Z',
        },
        {
          id: 'i2',
          name: 'Neha Builder',
          username: 'neha_dev',
          grade: 'SEED',
          domainName: 'SaaS',
          hasInteracted: true,
          hasExplicitIntent: true,
          interestTagLabel: 'Investment',
          shortlisted: true,
          lastSeenAt: '2026-12-26T00:00:00Z',
        },
      ],
      shortlisted: [
        {
          id: 'i2',
          name: 'Neha Builder',
          username: 'neha_dev',
          grade: 'SEED',
          domainName: 'SaaS',
          hasInteracted: true,
          hasExplicitIntent: true,
          interestTagLabel: 'Investment',
          shortlisted: true,
          lastSeenAt: '2026-12-26T00:00:00Z',
        },
      ],
      tags: [
        { label: 'Pilot Users', count: 1 },
        { label: 'Investment', count: 1 },
      ],
    }),
    post: vi.fn().mockResolvedValue({ ok: true }),
  },
}));

describe('AudienceHub unified tabs (Gold/Silver/Bronze removed)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders all 7 tabs, filters interacted by tag, opens quick profile modal, and omits Gold/Silver/Bronze', async () => {
    render(<AudienceHub projectId="proj-1" />);

    await waitFor(() => {
      expect(screen.getByText('Asha Viewer')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Viewers/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Interacted/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Shortlist/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Feedback & Responses/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Chatbot Q&A/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Notifications/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Insights/i })).toBeInTheDocument();

    expect(screen.queryByText(/gold|silver|bronze/i)).not.toBeInTheDocument();

    // Switch to Interacted and filter by Pilot Users
    fireEvent.click(screen.getByRole('button', { name: /Interacted/i }));
    expect(screen.getByText('Rohan Investor')).toBeInTheDocument();
    expect(screen.getByText('Neha Builder')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pilot Users \(1\)/i }));
    expect(screen.getByText('Rohan Investor')).toBeInTheDocument();
    expect(screen.queryByText('Neha Builder')).not.toBeInTheDocument();

    // Click Explorer row to open quick profile modal
    fireEvent.click(screen.getByText('Rohan Investor'));
    expect(screen.getByRole('link', { name: /Full Profile/i })).toHaveAttribute(
      'href',
      '/explorer/rohan_inv'
    );

    // Switch to Shortlist
    fireEvent.click(screen.getByRole('button', { name: /Close profile/i }));
    fireEvent.click(screen.getByRole('button', { name: /Shortlist/i }));
    expect(screen.getByText('Neha Builder')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Interact \/ Huddle/i })).toHaveAttribute(
      'href',
      '/explorer/neha_dev'
    );
  });
});
