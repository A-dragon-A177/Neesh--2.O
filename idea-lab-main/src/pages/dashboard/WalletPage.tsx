import { isStoreApp } from '@/lib/platform';
import { ReceiptText, Wallet } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { Eyebrow, Notice, PageHero, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { Button } from '@/components/ui/button';
import apiClient from '@/lib/api';
import { cn } from '@/lib/utils';

interface LedgerRow {
  id: string;
  type: 'CREDIT' | 'DEBIT';
  reason: string;
  humanReason: string;
  amount_paise: number;
  amount_rupees: number;
  state: 'COMPLETED' | 'PENDING';
  created_at: string;
}

interface WalletData {
  balancePaise: number;
  balanceRupees: number;
  entries: LedgerRow[];
}

const rupees = (amount: number) =>
  `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const plain = (reason: string) => {
  const text = (reason || 'Payment').replace(/\s*—\s*/g, ', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const WalletPage: React.FC = () => {
  const [data, setData] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      setData(await apiClient.get<WalletData>('/api/wallet'));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Wallet | Neesh';
    load();
  }, [load]);

  const entries = data?.entries ?? [];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
        <PageHero icon={Wallet} label="Your money" title="Your" accent="Wallet" text="Your balance, and every payment in and out." />

        {loading ? (
          <div role="status" aria-label="Loading your wallet" className="space-y-4">
            <div className="h-36 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />
            <div className="h-64 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />
          </div>
        ) : failed ? (
          <div>
            <Notice role="alert" title="Your wallet did not load" text="Your money is not affected. Check your connection and try again.">
              <Button onClick={load}>Try again</Button>
            </Notice>
          </div>
        ) : (
          <>
            <section aria-label="Balance" className="hero-card rounded-3xl border border-border p-6 sm:p-8">
              <Eyebrow>Balance</Eyebrow>
              <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-5xl">{rupees(data?.balanceRupees || 0)}</p>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Withdrawals are not open yet. Your balance stays in your account until then.</p>
            </section>

            {entries.length === 0 ? (
              <div className="mt-4">
                <Notice title="No payments yet" text={isStoreApp() ? "Money you earn or get back shows here." : "Sprints you buy, Huddle fees you earn and money you get back show here."}>
                  {!isStoreApp() && (
                    <Button asChild variant="secondary">
                      <Link to="/pricing">See prices</Link>
                    </Button>
                  )}
                </Notice>
              </div>
            ) : (
              <section aria-labelledby="history" className="mt-8">
                <SectionTitle id="history" icon={ReceiptText}>History</SectionTitle>
                <ul className="mt-3 divide-y divide-border rounded-3xl border border-border bg-card shadow-sm px-5 sm:px-6">
                  {entries.map((entry) => {
                    const credit = entry.type === 'CREDIT';
                    return (
                      <li key={entry.id} className="flex items-center justify-between gap-4 py-4">
                        <div className="min-w-0">
                          <p className="text-base font-semibold leading-snug">{plain(entry.humanReason)}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                            {new Date(entry.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            {entry.state === 'PENDING' && <Tag tone="blue">Waiting</Tag>}
                          </div>
                        </div>
                        <p
                          className={cn(
                            'shrink-0 whitespace-nowrap rounded-lg px-2 py-0.5 text-base font-bold tabular-nums',
                            credit && 'bg-brand-soft',
                          )}
                        >
                          <span className="sr-only">{credit ? 'Money in' : 'Money out'} </span>
                          {credit ? '+' : '-'}
                          {rupees(entry.amount_rupees)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      <FooterSection />
    </div>
  );
};
export default WalletPage;
