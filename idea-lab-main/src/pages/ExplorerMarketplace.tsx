import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import {
  BASIC_DOMAINS,
  ADVANCED_DOMAINS,
} from '@/lib/domains';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { ExplorerProofChip } from '@/components/huddles/ExplorerProofChip';
import { HuddleInviteModal } from '@/components/huddles/HuddleInviteModal';
import { HUDDLE_COPY } from '@/components/huddles/copy';
import { formatRupees } from '@/components/huddles/money';
import {
  Search,
  Star,
  Users,
  ArrowRight,
  Filter,
  Sparkles,
  AlertCircle,
  Loader2,
  MessageSquarePlus,
  Award,
  ChevronDown,
} from 'lucide-react';

interface MarketplaceProfile {
  id: string;
  username: string;
  display_name: string;
  pioneer_grade: PioneerGrade;
  pioneer_points: number;
  interaction_count: number;
  avg_rating: number | null;
  bio: string | null;
  tenure_years: number;
  fee_min_paise: number;
  fee_max_paise: number;
  is_founding_explorer: boolean;
  domain: { name: string; slug: string } | null;
  role_title?: string | null;
  role_company?: string | null;
  role_status?: 'VERIFIED' | 'SELF_REPORTED' | 'NONE';
  assists_count?: number;
  huddles_count?: number;
  paid_huddles_enabled?: boolean;
  free_huddles_enabled?: boolean;
  fixed_price_only?: boolean;
  from_price_paise?: number | null;
}

const GRADE_OPTIONS: PioneerGrade[] = ['SEED', 'RISING', 'PRO', 'MASTER', 'ELITE'];

function formatFeeRange(minPaise: number, maxPaise: number): string {
  if (!minPaise && !maxPaise) return 'Free';
  const min = Math.round(minPaise / 100);
  const max = Math.round(maxPaise / 100);
  if (min === max) return `₹${min}`;
  return `₹${min} – ₹${max}`;
}

export const ExplorerMarketplace: React.FC = () => {
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState<MarketplaceProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState('');
  const [selectedGrade, setSelectedGrade] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [inviteExplorerId, setInviteExplorerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAdvancedDomains, setShowAdvancedDomains] = useState(false);

  const fetchProfiles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (selectedDomain) params.set('domain', selectedDomain);
      if (selectedGrade) params.set('grade', selectedGrade);
      if (isHuddlesEnabled() && freeOnly) params.set('freeOnly', 'true');

      const BASE_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8082';
      const res = await fetch(`${BASE_URL}/api/explorer/marketplace?${params}`);
      if (!res.ok) throw new Error('Failed to fetch Pioneers');
      const data = await res.json();
      setProfiles(data.profiles || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load marketplace');
    } finally {
      setLoading(false);
    }
  }, [selectedDomain, selectedGrade, freeOnly]);

  useEffect(() => {
    document.title = 'Pioneer Marketplace — Find Domain Experts | Neesh';
    fetchProfiles();
  }, [fetchProfiles]);

  const filteredProfiles = profiles.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.display_name.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      p.domain?.name.toLowerCase().includes(q) ||
      (p.bio || '').toLowerCase().includes(q)
    );
  });

  const handleSendRequest = async (explorerId: string) => {
    navigate(`/explorer/${profiles.find(p => p.id === explorerId)?.username || explorerId}`);
  };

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

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full">
        {/* Header */}
        <div className="mb-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-widest mb-3">
            <Users className="w-3.5 h-3.5" /> Pioneer Marketplace
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-950 mb-3">
            Find Your <span className="text-[#0E7C86]">Domain Expert</span>
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed font-medium">
            Browse verified domain Pioneers — professionals with proven track records who get paid to validate your ideas, review your strategy, and give you direct, honest feedback.
          </p>
        </div>

        {/* Filters Bar */}
        <div className="flex flex-col sm:flex-row gap-3 mb-8">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, domain, or expertise..."
              className="w-full bg-white border border-slate-200 rounded-sm pl-10 pr-4 py-2.5 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#0E7C86] flex-shrink-0" />
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="bg-white border border-slate-200 rounded-sm px-3 py-2.5 text-sm text-slate-800 font-medium focus:outline-none focus:border-[#0E7C86] transition-colors"
            >
              <option value="">All Domains</option>
              <optgroup label="Basic Domains">
                {BASIC_DOMAINS.map((d) => (
                  <option key={d.slug} value={d.slug}>{d.name}</option>
                ))}
              </optgroup>
              {showAdvancedDomains && (
                <optgroup label="Advanced Domains">
                  {ADVANCED_DOMAINS.map((d) => (
                    <option key={d.slug} value={d.slug}>{d.name}</option>
                  ))}
                </optgroup>
              )}
            </select>

            <button
              type="button"
              onClick={() => setShowAdvancedDomains((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-3 py-2.5 rounded-sm border text-xs font-bold whitespace-nowrap transition-colors ${
                showAdvancedDomains
                  ? 'bg-[#85CED1]/20 border-[#85CED1] text-[#0E7C86]'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-[#85CED1]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0E7C86]" />
              Advanced
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvancedDomains ? 'rotate-180' : ''}`} />
            </button>

            <select
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(e.target.value)}
              className="bg-white border border-slate-200 rounded-sm px-3 py-2.5 text-sm text-slate-800 font-medium focus:outline-none focus:border-[#0E7C86] transition-colors"
            >
              <option value="">All Grades</option>
              {GRADE_OPTIONS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>

            {isHuddlesEnabled() && (
              <label className="inline-flex items-center gap-2 px-3 py-2.5 rounded-sm border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={freeOnly}
                  onChange={(e) => setFreeOnly(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#0E7C86]"
                />
                {HUDDLE_COPY.freeHuddles}
              </label>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="mb-6 p-4 rounded-sm bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-8 h-8 text-[#0E7C86] animate-spin" />
              <p className="text-sm text-slate-500">Loading Pioneers...</p>
            </div>
          </div>
        ) : filteredProfiles.length === 0 ? (
          <div className="text-center py-20 bg-slate-50 border border-dashed border-[#85CED1] rounded-sm p-8">
            <div className="w-14 h-14 rounded-sm bg-white border border-[#85CED1]/60 flex items-center justify-center mx-auto mb-4">
              <Users className="w-7 h-7 text-[#0E7C86]" />
            </div>
            <h3 className="text-base font-bold text-slate-950 mb-2">No Pioneers found</h3>
            <p className="text-sm text-slate-600">
              {searchQuery || selectedDomain || selectedGrade
                ? 'Try adjusting your filters.'
                : 'Be the first Pioneer in this domain!'}
            </p>
            {!searchQuery && !selectedDomain && !selectedGrade && (
              <Link
                to="/onboarding/explorer"
                className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all"
              >
                Become a Pioneer <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        ) : (
          <>
            <p className="text-xs text-slate-500 font-semibold mb-4">
              {filteredProfiles.length} Pioneer{filteredProfiles.length !== 1 ? 's' : ''} available
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProfiles.map((profile) => (
                <div
                  key={profile.id}
                  className="bg-white border border-slate-200 hover:border-[#85CED1] rounded-sm p-5 flex flex-col shadow-sm hover:shadow-[0_8px_24px_rgba(133,206,209,0.2)] transition-all group"
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0 mr-3">
                      <Link
                        to={`/explorer/${profile.username}`}
                        className="text-sm font-extrabold text-slate-950 hover:text-[#0E7C86] transition-colors truncate block"
                      >
                        {profile.display_name}
                      </Link>
                      <span className="text-xs text-slate-500">@{profile.username}</span>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                      <PioneerGradeBadge grade={profile.pioneer_grade} size="sm" />
                      {profile.is_founding_explorer && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <Sparkles className="w-2.5 h-2.5" /> Founding
                        </span>
                      )}
                    </div>
                  </div>

                  {profile.domain && (
                    <span className="inline-flex items-center w-fit px-2 py-0.5 rounded-sm text-[10px] font-bold bg-[#85CED1]/20 text-[#0E7C86] border border-[#85CED1] mb-3">
                      {profile.domain.name}
                    </span>
                  )}

                  {profile.bio && (
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 mb-4 flex-1">
                      {profile.bio}
                    </p>
                  )}

                  {isHuddlesEnabled() && (
                    <div className="mb-3">
                      <ExplorerProofChip
                        role={{
                          title: profile.role_title || null,
                          company: profile.role_company || null,
                          status: profile.role_status || 'NONE',
                        }}
                        assistsCount={profile.assists_count || 0}
                        huddlesCount={profile.huddles_count || 0}
                        fromPricePaise={profile.from_price_paise}
                        freeHuddles={Boolean(profile.free_huddles_enabled)}
                        fixedPriceOnly={Boolean(profile.fixed_price_only)}
                      />
                    </div>
                  )}

                  <div className="flex items-center gap-4 text-xs text-slate-500 mb-4 font-medium">
                    <span className="flex items-center gap-1">
                      <Award className="w-3 h-3 text-[#0E7C86]" />
                      {profile.tenure_years}y exp
                    </span>
                    {profile.interaction_count > 0 && (
                      <span className="flex items-center gap-1">
                        <MessageSquarePlus className="w-3 h-3 text-[#0E7C86]" />
                        {profile.interaction_count} interactions
                      </span>
                    )}
                    {profile.avg_rating !== null && (
                      <span className="flex items-center gap-1 text-amber-600 font-bold">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {profile.avg_rating.toFixed(1)}
                      </span>
                    )}
                  </div>

                  {isHuddlesEnabled() ? (
                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <div>
                        <span className="text-[10px] text-slate-500 block">{HUDDLE_COPY.huddles}</span>
                        <span className="text-sm font-extrabold text-slate-950">
                          {profile.from_price_paise
                            ? `from ${formatRupees(profile.from_price_paise)}`
                            : profile.free_huddles_enabled
                            ? 'Free available'
                            : 'View profile'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInviteExplorerId(profile.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-slate-950 hover:bg-slate-800 text-white font-extrabold text-xs transition-all shadow-sm"
                      >
                        {HUDDLE_COPY.inviteToHuddle} <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <div>
                        <span className="text-[10px] text-slate-500 block">Fee Range</span>
                        <span className="text-sm font-extrabold text-slate-950">
                          {formatFeeRange(profile.fee_min_paise, profile.fee_max_paise)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSendRequest(profile.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-xs transition-all shadow-sm"
                      >
                        Request <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* CTA: not yet a Pioneer */}
        <div className="mt-16 p-6 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-950 mb-1">Are you a domain expert?</h3>
            <p className="text-xs text-slate-600 font-medium">Join as a Pioneer and get paid for your domain knowledge.</p>
          </div>
          <Link
            to="/onboarding/explorer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm whitespace-nowrap"
          >
            Become a Pioneer <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </main>

      {isHuddlesEnabled() && inviteExplorerId && (
        <HuddleInviteModal
          open={Boolean(inviteExplorerId)}
          explorerId={inviteExplorerId}
          onClose={() => setInviteExplorerId(null)}
        />
      )}

      <FooterSection />
    </div>
  );
};

export default ExplorerMarketplace;
