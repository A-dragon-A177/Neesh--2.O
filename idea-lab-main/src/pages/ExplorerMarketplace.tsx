import React, { lazy, Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { GRADE_LADDER_CONFIG } from '@/constants/gradeLadder';
import {
  BASIC_DOMAINS,
  ADVANCED_DOMAINS,
} from '@/lib/domains';
import { AI_CHARACTERS_ENABLED, isHuddlesEnabled } from '@/lib/featureFlags';
import { useSeo } from '@/components/SeoHead';
import apiClient from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { HuddleInviteModal } from '@/components/huddles/HuddleInviteModal';
import { HUDDLE_COPY } from '@/components/huddles/copy';
import { formatRupees } from '@/components/huddles/money';
import { toast } from 'sonner';
import { ArrowRight, Award, Filter, Loader2, Sparkles, Star, Users } from 'lucide-react';
import { Avatar, CardSkeletons, Chip, ChipRow, Eyebrow, Notice, PageHero, Stat, Tag } from '@/components/feed/FeedParts';
import { SearchBox } from '@/components/feed/DomainChips';
import { ExplorerProofChip } from '@/components/huddles/ExplorerProofChip';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const AiCharacterCards = AI_CHARACTERS_ENABLED ? lazy(() => import('@/components/aiCharacters/AiCharacterCards')) : null;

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

interface ActiveSparkPass {
  id: string;
  sparkId: string;
  sparkTitle: string;
  amountDollars: number;
  hoursGranted: number;
  invitesLimit: number;
  invitesUsed: number;
  invitesRemaining: number;
  expiresAt: string;
  invitedExplorerIds: string[];
}

const GRADE_OPTIONS: PioneerGrade[] = ['NEW', 'SCOUT', 'SEED', 'RISING', 'PRO'];

function formatFeeRange(minPaise: number, maxPaise: number): string {
  if (!minPaise && !maxPaise) return 'Free';
  const min = Math.round(minPaise / 100);
  const max = Math.round(maxPaise / 100);
  if (min === max) return `₹${min}`;
  return `₹${min} to ₹${max}`;
}

function formatRemaining(expiresAt: string, nowMs: number): string {
  const diff = new Date(expiresAt).getTime() - nowMs;
  if (diff <= 0) return 'Expired';
  const totalMinutes = Math.floor(diff / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `${days} days ${remHours} hours left`;
  }
  return `${hours} hours ${minutes} minutes left`;
}

export const ExplorerMarketplace: React.FC = () => {
  const { user } = useAuth();
  const [profiles, setProfiles] = useState<MarketplaceProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState('');
  const [selectedGrade, setSelectedGrade] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Explorer profile modal state
  const [selectedProfile, setSelectedProfile] = useState<MarketplaceProfile | null>(null);
  const [activePasses, setActivePasses] = useState<ActiveSparkPass[]>([]);
  const [passesLoading, setPassesLoading] = useState(false);
  const [selectedPassSparkId, setSelectedPassSparkId] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Huddle modal (only launched from inside profile modal when active pass is valid)
  const [huddleModalTarget, setHuddleModalTarget] = useState<{
    explorerId: string;
    sparkId: string;
  } | null>(null);

  const fetchProfiles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (selectedDomain) params.set('domain', selectedDomain);
      if (selectedGrade) params.set('grade', selectedGrade);
      if (isHuddlesEnabled() && freeOnly) params.set('freeOnly', 'true');

      const BASE_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
      const res = await fetch(`${BASE_URL}/api/public/explorers?${params}`);
      if (!res.ok) throw new Error('Failed to fetch Explorers');
      const data = await res.json();
      setProfiles(data.profiles || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load marketplace');
    } finally {
      setLoading(false);
    }
  }, [selectedDomain, selectedGrade, freeOnly]);

  const userId = user?.id;

  const fetchActivePasses = useCallback(async () => {
    if (!userId) {
      setActivePasses([]);
      return;
    }
    setPassesLoading(true);
    try {
      const data = await apiClient.get<{ passes?: ActiveSparkPass[] }>(
        '/api/founder/active-spark-passes'
      );
      const list = Array.isArray(data?.passes) ? data.passes : [];
      setActivePasses(list);
      setSelectedPassSparkId((prev) =>
        list.some((p) => p.sparkId === prev) ? prev : list[0]?.sparkId || ''
      );
    } catch {
      setActivePasses([]);
    } finally {
      setPassesLoading(false);
    }
  }, [userId]);

  useSeo({
    title: 'Find People Who Know Your Market | Neesh AI',
    description: 'Find people who know your field, see their work and invite them to give feedback on your startup idea.',
    path: '/explorers',
  });

  useEffect(() => {
    fetchProfiles();
  }, [fetchProfiles]);

  useEffect(() => {
    if (!selectedProfile) return;
    setInviteMessage('');
    setNowMs(Date.now());
    void fetchActivePasses();
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [selectedProfile, fetchActivePasses]);

  const validPasses = useMemo(
    () =>
      activePasses.filter(
        (p) => p.invitesRemaining > 0 && new Date(p.expiresAt).getTime() > nowMs
      ),
    [activePasses, nowMs]
  );

  const selectedPass = useMemo(
    () => validPasses.find((p) => p.sparkId === selectedPassSparkId) || validPasses[0] || null,
    [validPasses, selectedPassSparkId]
  );

  const canUseSelectedPass = Boolean(
    selectedPass &&
      selectedPass.invitesRemaining > 0 &&
      new Date(selectedPass.expiresAt).getTime() > nowMs
  );

  const alreadyInvitedToSelectedSpark = Boolean(
    selectedProfile &&
      selectedPass &&
      selectedPass.invitedExplorerIds.includes(selectedProfile.id)
  );

  const handleSendSparkInvite = async () => {
    if (!selectedProfile || !selectedPass || !canUseSelectedPass || alreadyInvitedToSelectedSpark) {
      return;
    }
    setSendingInvite(true);
    try {
      await apiClient.post(`/api/sparks/${selectedPass.sparkId}/invites`, {
        explorerId: selectedProfile.id,
        message: inviteMessage.trim() || undefined,
      });
      toast.success(
        `Invited ${selectedProfile.display_name} to "${selectedPass.sparkTitle}".`
      );
      setInviteMessage('');
      await fetchActivePasses();
    } catch (err: any) {
      toast.error(err?.message || 'Could not send Spark invite.');
      await fetchActivePasses();
    } finally {
      setSendingInvite(false);
    }
  };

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

  const filtered = !!selectedDomain || freeOnly || !!selectedGrade || !!searchQuery.trim();
  const clearFilters = () => {
    setSelectedDomain('');
    setSelectedGrade('');
    setFreeOnly(false);
    setSearchQuery('');
  };
  const priceLabel = (p: MarketplaceProfile) =>
    p.from_price_paise
      ? `From ${formatRupees(p.from_price_paise)}`
      : GRADE_LADDER_CONFIG[p.pioneer_grade as keyof typeof GRADE_LADDER_CONFIG]?.priceLabel ||
        formatFeeRange(p.fee_min_paise, p.fee_max_paise);
  const gradeChips = [{ key: '', label: 'All' }, ...GRADE_OPTIONS.map((g) => ({ key: g as string, label: GRADE_LADDER_CONFIG[g as keyof typeof GRADE_LADDER_CONFIG]?.label || g }))];

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-6 lg:px-8">
        <PageHero
          icon={Users}
          label="Explorer Marketplace"
          title="Find Your"
          accent="Domain Expert"
          text="People who know your market. Open a profile to see their work, then invite them to your Spark."
          className="md:pt-2"
        />

        <div className="mb-6 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row">
            <SearchBox label="Search Explorers" placeholder="Search by name, domain or skill" value={searchQuery} onChange={setSearchQuery} className="min-w-0 flex-1" />
            <div className="flex flex-wrap items-center gap-3">
              <Filter className="h-5 w-5 shrink-0 text-icon" aria-hidden="true" />
              <select
                id="explorer-domain"
                aria-label="Domain"
                value={selectedDomain}
                onChange={(e) => setSelectedDomain(e.target.value)}
                className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-base text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">All Domains</option>
                <optgroup label="Main domains">
                  {BASIC_DOMAINS.map((d) => (
                    <option key={d.slug} value={d.slug}>{d.name}</option>
                  ))}
                </optgroup>
                <optgroup label="Advanced domains">
                  {ADVANCED_DOMAINS.map((d) => (
                    <option key={d.slug} value={d.slug}>{d.name}</option>
                  ))}
                </optgroup>
              </select>
              {isHuddlesEnabled() && (
                <label
                  className={cn(
                    'flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-sm font-bold shadow-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                    freeOnly ? 'border-link bg-tint text-link' : 'border-border bg-card hover:border-link/40'
                  )}
                >
                  <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--link))]" />
                  {HUDDLE_COPY.freeHuddles}
                </label>
              )}
            </div>
          </div>
          <ChipRow label="Grade">
            {gradeChips.map((g) => (
              <Chip key={g.key} selected={selectedGrade === g.key} onClick={() => setSelectedGrade(g.key)}>
                {g.label}
              </Chip>
            ))}
          </ChipRow>
        </div>

        {AiCharacterCards && !selectedGrade && (
          <Suspense fallback={null}>
            <AiCharacterCards
              domainName={[...BASIC_DOMAINS, ...ADVANCED_DOMAINS].find((d) => d.slug === selectedDomain)?.name}
              query={searchQuery}
            />
          </Suspense>
        )}

        <div className="min-w-0">
            {loading ? (
              <CardSkeletons label="Loading Explorers" className="grid grid-cols-1 gap-4 space-y-0 sm:grid-cols-2 xl:grid-cols-3" />
            ) : errorMsg ? (
              <Notice role="alert" title="Could not load Explorers" text="Check your connection and try again.">
                <Button onClick={fetchProfiles}>Try again</Button>
              </Notice>
            ) : filteredProfiles.length === 0 ? (
              <Notice title="No Explorers found" text={filtered ? 'Nobody matches these filters.' : 'No Explorers have joined yet.'}>
                {filtered && (
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )}
              </Notice>
            ) : (
              <>
                <p className="mb-3 text-sm font-semibold text-muted-foreground" role="status">
                  {filteredProfiles.length} Explorer{filteredProfiles.length === 1 ? '' : 's'} available
                </p>
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredProfiles.map((profile) => (
                    <li
                      key={profile.id}
                      className="group relative flex flex-col rounded-3xl border border-border bg-card p-5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-link/40 hover:shadow-md"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h2 className="text-base font-extrabold leading-snug tracking-tight transition-colors group-hover:text-link">
                            <button
                              type="button"
                              onClick={() => setSelectedProfile(profile)}
                              className="!min-h-0 max-w-full break-words text-left after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                            >
                              {profile.display_name}
                            </button>
                          </h2>
                          <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>
                        </div>
                        <PioneerGradeBadge grade={profile.pioneer_grade} size="sm" />
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {profile.domain && <Tag tone="blue">{profile.domain.name}</Tag>}
                        {profile.is_founding_explorer && (
                          <Tag tone="lime" icon={Sparkles}>
                            Founding
                          </Tag>
                        )}
                      </div>

                      <p className="mt-3 line-clamp-2 flex-1 break-words text-sm leading-relaxed text-muted-foreground">
                        {profile.bio?.trim() || 'No bio added yet.'}
                      </p>

                      <div className="mt-3">
                        <ExplorerProofChip
                          role={{
                            title: profile.role_title || null,
                            company: profile.role_company || null,
                            status: profile.role_status || 'NONE',
                          }}
                          assistsCount={profile.assists_count || 0}
                          huddlesCount={profile.huddles_count || 0}
                          freeHuddles={Boolean(profile.free_huddles_enabled)}
                          compact
                        />
                      </div>

                      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-medium text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Award className="h-4 w-4 text-icon" aria-hidden="true" />
                          {profile.tenure_years} year{profile.tenure_years === 1 ? '' : 's'} in the field
                        </span>
                        {Number(profile.avg_rating) > 0 && (
                          <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                            <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                            <span className="sr-only">Rated</span>
                            {Number(profile.avg_rating).toFixed(1)}
                            <span className="sr-only">of 5</span>
                          </span>
                        )}
                      </p>

                      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4">
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">{isHuddlesEnabled() ? HUDDLE_COPY.huddles : 'Price'}</p>
                          <p className="text-sm font-extrabold">{priceLabel(profile)}</p>
                        </div>
                        <span
                          aria-hidden="true"
                          className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-bold text-background transition-colors group-hover:bg-foreground/85"
                        >
                          View Profile <ArrowRight className="h-4 w-4" />
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <section className="hero-card mt-8 flex flex-col items-start justify-between gap-5 rounded-3xl border border-border p-6 sm:flex-row sm:items-center sm:p-8">
              <div>
                <Eyebrow icon={Sparkles}>For experts</Eyebrow>
                <h2 className="mt-2 text-xl font-extrabold tracking-tight">
                  Do you know a <span className="text-link">market</span> well?
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">Join as an Explorer and help founders test their ideas.</p>
              </div>
              <Button asChild size="lg" className="w-full px-6 sm:w-auto">
                <Link to="/onboarding/explorer">
                  Become an Explorer <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </section>
        </div>
      </main>

      <Dialog open={Boolean(selectedProfile)} onOpenChange={(open) => !open && setSelectedProfile(null)}>
        {selectedProfile && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" aria-describedby={undefined}>
            <div className="flex items-start gap-4 pr-12">
              <Avatar name={selectedProfile.display_name} className="h-16 w-16 text-2xl" />
              <div className="min-w-0">
                <DialogTitle className="break-words text-xl font-bold leading-snug">{selectedProfile.display_name}</DialogTitle>
                <p className="mt-0.5 break-words text-sm text-muted-foreground">@{selectedProfile.username}</p>
                {selectedProfile.role_title && (
                  <p className="mt-1 text-sm font-medium">
                    {[selectedProfile.role_title, selectedProfile.role_company].filter(Boolean).join(', ')}
                    {selectedProfile.role_status === 'VERIFIED' && <span className="font-semibold text-link"> (verified)</span>}
                    {selectedProfile.role_status === 'SELF_REPORTED' && <span className="text-muted-foreground"> (not verified)</span>}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <PioneerGradeBadge grade={selectedProfile.pioneer_grade} size="sm" />
              {selectedProfile.domain && <Tag tone="blue">{selectedProfile.domain.name}</Tag>}
              {selectedProfile.is_founding_explorer && <Tag tone="solid">Founding Explorer</Tag>}
              {isHuddlesEnabled() && selectedProfile.free_huddles_enabled && <Tag tone="lime">{HUDDLE_COPY.freeHuddles}</Tag>}
            </div>

            <div>
              <h3 className="text-base font-bold">About</h3>
              <p className="mt-1 whitespace-pre-wrap break-words text-base leading-relaxed text-muted-foreground">
                {selectedProfile.bio?.trim() || 'No bio added yet.'}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat value={selectedProfile.tenure_years} label="Years in the field" />
              <Stat value={selectedProfile.assists_count ?? 0} label={HUDDLE_COPY.assists} />
              <Stat value={selectedProfile.huddles_count ?? 0} label={HUDDLE_COPY.huddles} />
              <Stat value={selectedProfile.avg_rating !== null ? Number(selectedProfile.avg_rating).toFixed(1) : 'None'} label="Rating of 5" />
            </dl>

            <p className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {selectedProfile.interaction_count} response{selectedProfile.interaction_count === 1 ? '' : 's'} to founders
              </span>
              <span className="font-bold text-link">{priceLabel(selectedProfile)}</span>
            </p>

            <section aria-label="Invite" className="rounded-3xl border-2 border-link/25 p-4 sm:p-5">
              {passesLoading ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  Checking your Invite Pass
                </p>
              ) : !canUseSelectedPass ? (
                <>
                  <h3 className="text-base font-bold">You need an Invite Pass</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    Huddle and Spark Invite are disabled here until you have an active pass. You can get one on your Spark once its
                    first 48 hours are over: $1 gives 24 hours and 10 invites.
                  </p>
                  <Link to="/dashboard/founder" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-link hover:underline">
                    Go to your Sparks
                  </Link>
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="invite-spark" className="mb-2 block text-sm font-semibold">
                      Invite to this Spark
                    </label>
                    <select
                      id="invite-spark"
                      value={selectedPass?.sparkId || ''}
                      onChange={(e) => setSelectedPassSparkId(e.target.value)}
                      className="h-12 w-full rounded-2xl border border-input bg-card px-4 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {validPasses.map((p) => (
                        <option key={p.id} value={p.sparkId}>
                          {p.sparkTitle}
                        </option>
                      ))}
                    </select>
                    {selectedPass && (
                      <p className="mt-2 text-[13px] text-muted-foreground">
                        {selectedPass.invitesRemaining} of {selectedPass.invitesLimit} invites left, {formatRemaining(selectedPass.expiresAt, nowMs)}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="invite-note" className="mb-2 block text-sm font-semibold">
                      Note (optional)
                    </label>
                    <Textarea id="invite-note" value={inviteMessage} onChange={(e) => setInviteMessage(e.target.value)} rows={2} maxLength={300} />
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button className="flex-1" disabled={sendingInvite || alreadyInvitedToSelectedSpark || !canUseSelectedPass} onClick={handleSendSparkInvite}>
                      {sendingInvite && <Loader2 className="animate-spin" aria-hidden="true" />}
                      {alreadyInvitedToSelectedSpark ? 'Already invited' : 'Invite to Spark'}
                    </Button>
                    {isHuddlesEnabled() && selectedPass && (
                      <Button
                        variant="secondary"
                        className="flex-1"
                        disabled={!canUseSelectedPass}
                        onClick={() => setHuddleModalTarget({ explorerId: selectedProfile.id, sparkId: selectedPass.sparkId })}
                      >
                        {HUDDLE_COPY.inviteToHuddle}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </section>

            <Button asChild variant="outline">
              <Link to={`/explorer/${selectedProfile.username}`}>View full profile</Link>
            </Button>
          </DialogContent>
        )}
      </Dialog>

      {isHuddlesEnabled() && huddleModalTarget && (
        <HuddleInviteModal
          open={Boolean(huddleModalTarget)}
          explorerId={huddleModalTarget.explorerId}
          sparkId={huddleModalTarget.sparkId}
          onClose={() => setHuddleModalTarget(null)}
        />
      )}

      <FooterSection />
    </div>
  );
};

export default ExplorerMarketplace;
