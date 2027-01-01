import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HuddleOfferSheet } from '../HuddleOfferSheet';
import type { ExplorerHuddleCardDTO } from '@/lib/huddlesApi';

function makeCard(overrides: Partial<ExplorerHuddleCardDTO> = {}): ExplorerHuddleCardDTO {
  return {
    displayName: 'Priya Sharma',
    role: { title: 'Senior PM', company: 'Freshworks', status: 'VERIFIED' },
    assists: 14,
    huddles: 5,
    domainHuddles: { domainId: 'dom-1', domainName: 'B2B SaaS', count: 4 },
    latestReview: null,
    fromPricePaise: 29900,
    prices: [
      { durationMinutes: 30, usualPricePaise: 49900, floorPaise: 29900 },
      { durationMinutes: 60, usualPricePaise: 99900, floorPaise: 49900 },
    ],
    freeHuddles: true,
    fixedPriceOnly: false,
    paidHuddles: true,
    showcase: [],
    ...overrides,
  };
}

describe('HuddleOfferSheet (S3)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_PAID_HUDDLES_ENABLED', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.stubEnv('VITE_HUDDLES_ENABLED', 'true');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('blocks offers below the Explorer floor for the selected length', () => {
    render(
      <HuddleOfferSheet
        explorerId="exp-1"
        sparkId="spk-1"
        card={makeCard()}
      />
    );

    fireEvent.click(screen.getByTestId('propose-own-button'));
    const priceInput = screen.getByLabelText(/Your Offer Price/i);
    fireEvent.change(priceInput, { target: { value: '200' } }); // ₹200 < ₹299 floor

    expect(screen.getByText(/Minimum ₹299 for this length/i)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/cannot be below ₹299/i);
    expect(screen.getByRole('button', { name: /Send Offer/i })).toBeDisabled();
  });

  it('hides the custom "Propose my own" option when fixedPriceOnly is true', () => {
    render(
      <HuddleOfferSheet
        explorerId="exp-1"
        sparkId="spk-1"
        card={makeCard({ fixedPriceOnly: true })}
      />
    );

    expect(screen.queryByTestId('propose-own-button')).not.toBeInTheDocument();
    expect(screen.getByText(/Fixed price only/i)).toBeInTheDocument();
  });

  it('hides the Free Huddle option when freeHuddles is false', () => {
    render(
      <HuddleOfferSheet
        explorerId="exp-1"
        sparkId="spk-1"
        card={makeCard({ freeHuddles: false })}
      />
    );

    expect(screen.queryByTestId('free-huddle-option')).not.toBeInTheDocument();
  });

  it('computes the exact live total including 3% fee and 18% GST for ₹499', () => {
    render(
      <HuddleOfferSheet
        explorerId="exp-1"
        sparkId="spk-1"
        card={makeCard()}
      />
    );

    expect(screen.getByTestId('offer-live-total')).toHaveTextContent('₹516.66');
  });
});
