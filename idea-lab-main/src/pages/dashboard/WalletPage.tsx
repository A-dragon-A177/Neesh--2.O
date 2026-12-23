import React, { useState, useEffect } from 'react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import {
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  Clock,
  ShieldCheck,
  X,
} from 'lucide-react';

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

export const WalletPage: React.FC = () => {
  const [data, setData] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);

  useEffect(() => {
    document.title = "Wallet & Ledger — Account Balance | Neesh";

    const fetchWallet = async () => {
      try {
        const res = await fetch('/api/wallet');
        if (res.ok) {
          const json = await res.json();
          setData(json);
        }
      } catch {
        setData({
          balancePaise: 0,
          balanceRupees: 0,
          entries: [],
        });
      } finally {
        setLoading(false);
      }
    };

    fetchWallet();
  }, []);

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full">
        {/* Header */}
        <div className="mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-wider mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> Immutable Double-Entry Ledger
          </div>
          <h1 className="text-3xl font-extrabold text-slate-950">Neesh Wallet</h1>
          <p className="text-sm text-slate-600 mt-1 font-medium">
            All credits, sprint purchases, escrow holds, and guarantee refunds are append-only recorded with cryptographic auditability.
          </p>
        </div>

        {/* Balance Card */}
        <div className="bg-white border border-[#85CED1] rounded-sm p-6 sm:p-8 mb-10 shadow-[0_10px_30px_rgba(133,206,209,0.18)] flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div className="w-14 h-14 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] flex items-center justify-center text-[#0E7C86]">
              <Wallet className="w-7 h-7" />
            </div>
            <div>
              <span className="text-xs uppercase tracking-wider text-slate-500 font-bold block mb-1">
                Available Account Balance
              </span>
              <span className="text-3xl sm:text-4xl font-black text-slate-950">
                ₹{loading ? '...' : (data?.balanceRupees || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowWithdrawModal(true)}
              className="px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm"
            >
              Withdraw
            </button>
          </div>
        </div>

        {/* Ledger Transaction History */}
        <div>
          <h2 className="text-xl font-extrabold text-slate-950 mb-4 flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#0E7C86]" /> Transaction History
          </h2>

          <div className="bg-white border border-slate-200 rounded-sm overflow-hidden shadow-sm">
            {loading ? (
              <div className="p-8 text-center text-slate-500 text-sm">Loading ledger history...</div>
            ) : data?.entries && data.entries.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 text-xs uppercase tracking-wider">
                      <th className="py-3.5 px-6 font-bold">Date</th>
                      <th className="py-3.5 px-6 font-bold">Description</th>
                      <th className="py-3.5 px-6 font-bold">Type</th>
                      <th className="py-3.5 px-6 font-bold">Status</th>
                      <th className="py-3.5 px-6 font-bold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.entries.map((entry) => {
                      const isCredit = entry.type === 'CREDIT';
                      const formattedDate = new Date(entry.created_at).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      });

                      return (
                        <tr key={entry.id} className="hover:bg-[#85CED1]/10 transition-colors">
                          <td className="py-4 px-6 text-slate-500 text-xs whitespace-nowrap">
                            {formattedDate}
                          </td>
                          <td className="py-4 px-6 font-bold text-slate-950">
                            {entry.humanReason}
                          </td>
                          <td className="py-4 px-6">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-sm text-xs font-bold ${
                              isCredit
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                            }`}>
                              {isCredit ? (
                                <>
                                  <ArrowDownLeft className="w-3 h-3" /> Credit
                                </>
                              ) : (
                                <>
                                  <ArrowUpRight className="w-3 h-3" /> Debit
                                </>
                              )}
                            </span>
                          </td>
                          <td className="py-4 px-6">
                            <span className="text-xs text-slate-600 font-medium">
                              {entry.state}
                            </span>
                          </td>
                          <td className={`py-4 px-6 text-right font-black whitespace-nowrap ${
                            isCredit ? 'text-emerald-700' : 'text-slate-800'
                          }`}>
                            {isCredit ? '+' : '-'}₹{entry.amount_rupees.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center">
                <Clock className="w-8 h-8 text-[#85CED1] mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700">No transactions recorded yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Transactions appear as you purchase Sprints, receive interaction fees, or claim guarantee refunds.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Withdraw Modal */}
        {showWithdrawModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm">
            <div className="bg-white border border-[#85CED1] rounded-sm max-w-md w-full p-6 shadow-2xl relative">
              <button
                type="button"
                onClick={() => setShowWithdrawModal(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-950"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="w-12 h-12 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] flex items-center justify-center mb-4">
                <Wallet className="w-6 h-6" />
              </div>

              <h3 className="text-lg font-extrabold text-slate-950 mb-2">Withdrawal Notice</h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-6">
                Withdrawals available in V20 — earnings are safe in your account.
              </p>

              <button
                type="button"
                onClick={() => setShowWithdrawModal(false)}
                className="w-full py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm shadow-sm"
              >
                Understood
              </button>
            </div>
          </div>
        )}
      </main>

      <FooterSection />
    </div>
  );
};
export default WalletPage;
