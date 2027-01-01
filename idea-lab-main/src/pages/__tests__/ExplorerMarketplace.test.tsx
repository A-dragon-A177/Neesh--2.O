import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/test-utils';
import ExplorerMarketplace from '../ExplorerMarketplace';

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockUser = { id: 'founder-1', email: 'founder@test.local' };

vi.mock('@/lib/api', () => ({
  default: {
    get: (...args: any[]) => mockApiGet(...args),
    post: (...args: any[]) => mockApiPost(...args),
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

vi.mock('@/lib/featureFlags', () => ({
  isHuddlesEnabled: () => true,
  isPaidHuddlesEnabled: () => false,
  AI_CHARACTERS_ENABLED: false,
}));

const sampleProfile = {
  id: 'exp-1',
  username: 'priya_saas',
  display_name: 'Priya Menon',
  pioneer_grade: 'SEED',
  pioneer_points: 120,
  interaction_count: 18,
  avg_rating: 4.6,
  bio: 'B2B SaaS growth advisor with 8 years scaling PLG products.',
  tenure_years: 8,
  fee_min_paise: 19900,
  fee_max_paise: 39900,
  is_founding_explorer: true,
  domain: { name: 'SaaS', slug: 'saas' },
  role_title: 'VP Growth',
  role_company: 'Acme Cloud',
  role_status: 'VERIFIED',
  assists_count: 14,
  huddles_count: 6,
  free_huddles_enabled: true,
  paid_huddles_enabled: false,
};

describe('ExplorerMarketplace profile modal & Spark-gated Huddle/Invite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ profiles: [sampleProfile] }),
    }) as any;
  });

  it('hides Huddle button on cards and locks Invite/Huddle inside modal when no active Spark pass exists', async () => {
    mockApiGet.mockResolvedValue({ passes: [] });

    render(<ExplorerMarketplace />);

    await waitFor(() => {
      expect(screen.getByText('Priya Menon')).toBeInTheDocument();
    });

    // No Huddle button directly on the card
    expect(screen.queryByRole('button', { name: /Invite to a Huddle/i })).not.toBeInTheDocument();
    expect(screen.getByText('View Profile')).toBeInTheDocument();

    // Clicking the card opens the full profile modal with About section
    fireEvent.click(screen.getByText('Priya Menon'));

    await waitFor(() => {
      expect(screen.getByText(/Huddle and Spark Invite are disabled here/i)).toBeInTheDocument();
    });

    expect(screen.getByText('About')).toBeInTheDocument();
    expect(screen.getAllByText(/B2B SaaS growth advisor/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: /View Full Profile/i })).toHaveAttribute(
      'href',
      '/explorer/priya_saas'
    );
    expect(screen.queryByRole('button', { name: /^Invite to Spark$/i })).not.toBeInTheDocument();
  });

  it('enables Invite to Spark & Huddle with active pass, and locks them when pass hits 10/10 or expires', async () => {
    const futureIso = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    mockApiGet.mockResolvedValueOnce({
      passes: [
        {
          id: 'pass-1',
          sparkId: 'spark-1',
          sparkTitle: 'My AI Spark',
          amountDollars: 1,
          hoursGranted: 24,
          invitesLimit: 10,
          invitesUsed: 9,
          invitesRemaining: 1,
          expiresAt: futureIso,
          invitedExplorerIds: [],
        },
      ],
    });

    render(<ExplorerMarketplace />);

    await waitFor(() => {
      expect(screen.getByText('Priya Menon')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Priya Menon'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Invite to Spark$/i })).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: /Invite to a Huddle/i })).toBeEnabled();

    // Simulate inviting the 10th Explorer -> server returns no active passes (exhausted)
    mockApiPost.mockResolvedValueOnce({ success: true });
    mockApiGet.mockResolvedValueOnce({ passes: [] });

    fireEvent.click(screen.getByRole('button', { name: /^Invite to Spark$/i }));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith('/api/sparks/spark-1/invites', {
        explorerId: 'exp-1',
        message: undefined,
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Huddle and Spark Invite are disabled here/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /^Invite to Spark$/i })).not.toBeInTheDocument();
  });
});
