import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Compass, ExternalLink, Flame, Inbox, KeyRound, MessageSquare, TrendingUp, Wallet } from 'lucide-react';
import { FoundingExplorerBadge } from '@/components/FoundingExplorerBadge';
import { CardSkeletons, Notice, PageHero, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { HuddlesInboxPanel } from '@/components/huddles/HuddlesInboxPanel';
import { AccessChatPanel } from '@/components/leads/AccessChatPanel';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { panel } from '@/components/PublicPage';
import { Button } from '@/components/ui/button';
import apiClient from '@/lib/api';
import { isHuddlesEnabled } from '@/lib/featureFlags';

interface ActiveInteraction {
  id: string;
  state: string;
  sparkDomain: string;
  founderRating?: number | null;
  fee_paise: string;
}

interface PendingDirectRequest {
  id: string;
  fee_paise: string;
  expiresAt: string;
}

interface AcceptedAccessGrant {
  projectId: string;
  projectTitle: string;
  projectSlug: string | null;
  accessMessage: string | null;
  accessLink: string | null;
  accessDecidedAt: string | null;
}

interface GradeProgressSummary {
  currentGrade: string;
  nextGrade: string | null;
  nextGradeLabel: string | null;
  progressPercent: number;
  nextMissingLine: string;
  underReview: boolean;
  uncountedSignatures: number;
  metrics: {
    signatures: number;
    signaturesRequired: number;
    huddles: number;
    huddlesRequired: number;
    paidHuddles: number;
    paidHuddlesRequired: number;
    rating: number;
    ratingRequired: number | null;
    daysOnNeesh: number;
    daysRequired: number;
    streakDays: number;
    streakRequired: number;
    missesLeft: number;
  };
}

interface WarningBannerData {
  active: boolean;
  currentRating: number | null;
  requiredRating: number | null;
  reviewDate: string | null;
  recentFeedback: string[];
}

interface ExplorerDashboardData {
  isExplorer?: boolean;
  pioneerGrade: PioneerGrade | null;
  pioneerPoints: number;
  gradeProgressPercent: number;
  gradeProgress?: GradeProgressSummary | null;
  warningBanner?: WarningBannerData;
  activeInteractions: ActiveInteraction[];
  pendingDirectRequests: PendingDirectRequest[];
  acceptedAccessGrants?: AcceptedAccessGrant[];
  totalEarningsPaise: number;
  totalEarningsRupees?: number;
  commissionFreeUntil?: string | null;
  isFoundingExplorer: boolean;
}

export const ExplorerDashboard = () => {
  const [data, setData] = useState<ExplorerDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accessChats, setAccessChats] = useState<Array<{ id: string; projectTitle: string; counterpartyName: string; status: string }>>([]);
  const [openChatId, setOpenChatId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const [json, chatsRes] = await Promise.all([
        apiClient.get<ExplorerDashboardData>('/api/dashboard/explorer'),
        apiClient.get<{ chats: any[] }>('/api/access-chats').catch(() => ({ chats: [] })),
      ]);
      setData(json);
      setAccessChats(chatsRes?.chats || []);
    } catch (err: any) {
      setError(err?.message || 'We could not load your space. Please try again.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = "Explorer space | Neesh AI";
    fetchDashboard();
  }, []);

  const totalEarningsRupees = (data?.totalEarningsPaise || 0) / 100;

  const progress = data?.gradeProgress;
  const m = progress?.metrics;
  const needs = m
    ? [
        { label: 'Signatures', value: `${m.signatures} of ${m.signaturesRequired}` },
        { label: 'Huddles', value: `${m.huddles} of ${m.huddlesRequired}` },
        { label: 'Rating', value: `${m.rating > 0 ? m.rating.toFixed(1) : 'None yet'}${m.ratingRequired ? `, need ${m.ratingRequired.toFixed(1)}` : ''}` },
        { label: 'Days on Neesh', value: `${m.daysOnNeesh} of ${m.daysRequired}` },
        { label: 'Streak', value: `${m.streakDays} of ${m.streakRequired} days`, note: `${m.missesLeft} ${m.missesLeft === 1 ? 'miss' : 'misses'} left` },
      ]
    : [];

  const isRegisteredExplorer = data ? data.isExplorer !== false : true;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="mx-auto w-full max-w-6xl space-y-10 px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        <div className="space-y-4">
          <PageHero
            icon={Compass}
            label="Explorer space"
            title={isRegisteredExplorer ? 'Your Grade and' : 'Become an'}
            accent={isRegisteredExplorer ? 'Huddles' : 'Explorer'}
            text={
              isRegisteredExplorer
                ? 'See what you need for the next grade, and who is waiting for you.'
                : 'Comment, follow, and post freely anytime. Register as an Explorer to submit graded Signals, join Huddles, and earn.'
            }
            className="mb-6"
          >
            {isRegisteredExplorer ? (
              <Button asChild size="lg">
                <Link to="/sparks">
                  <Flame aria-hidden="true" /> Answer a Spark
                </Link>
              </Button>
            ) : (
              <Button asChild size="lg">
                <Link to="/onboarding/explorer">
                  <Compass aria-hidden="true" /> Register as an Explorer
                </Link>
              </Button>
            )}
          </PageHero>

          {!loading && error && (
            <Notice role="alert" title="Your space did not load" text={error}>
              <Button onClick={fetchDashboard}>Try again</Button>
            </Notice>
          )}

          {data?.warningBanner?.active && isRegisteredExplorer && (
            <section aria-label="Rating warning" className="rounded-3xl border border-warning bg-warning/10 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-lg font-extrabold">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> Your rating is too low for your grade
              </h2>
              <p className="mt-1 text-[15px]">
                You have <strong>{data.warningBanner.currentRating?.toFixed(1) ?? 'no rating'}</strong>, and you need <strong>{data.warningBanner.requiredRating?.toFixed(1) ?? 'more'}</strong>
                {data.warningBanner.reviewDate ? ` by ${data.warningBanner.reviewDate}` : ''}.
              </p>
              {data.warningBanner.recentFeedback.length > 0 && (
                <>
                  <p className="mt-3 text-sm font-bold">What founders said</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">
                    {data.warningBanner.recentFeedback.map((fb, idx) => (
                      <li key={idx}>{fb}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}

          {loading ? (
            <CardSkeletons count={1} label="Loading your grade" />
          ) : data && !isRegisteredExplorer ? (
            <section aria-labelledby="register-explorer-title" className={panel}>
              <Tag tone="blue">Not registered yet</Tag>
              <h2 id="register-explorer-title" className="mt-4 text-xl font-extrabold leading-snug tracking-tight sm:text-2xl">
                Complete your Explorer application to unlock Huddles and grading
              </h2>
              <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
                With your regular account you can already browse, comment, follow, express interest, post Sparks and Spotlights, and invite Explorers to Huddles. To submit graded Spark Signals, earn Signatures, move up grades, and host Huddles to earn money, register as an Explorer.
              </p>
              <ul className="mt-5 grid gap-2 text-[15px] sm:grid-cols-2">
                <li className="rounded-xl border border-border px-4 py-3"><strong>Starts at:</strong> New Explorer (NEW) instantly</li>
                <li className="rounded-xl border border-border px-4 py-3"><strong>Moving up:</strong> Manual admin review for next grades</li>
                <li className="rounded-xl border border-border px-4 py-3"><strong>Required:</strong> Domain, LinkedIn, name, username</li>
                <li className="rounded-xl border border-border px-4 py-3"><strong>Also required:</strong> Role, company, email &amp; detailed bio</li>
              </ul>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link to="/onboarding/explorer">
                    <Compass aria-hidden="true" /> Register as an Explorer <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/sparks">Keep browsing Sparks</Link>
                </Button>
              </div>
            </section>
          ) : (
            data && (
              <section aria-labelledby="grade-title" className={panel}>
                <div className="flex flex-wrap items-center gap-2">
                  <PioneerGradeBadge grade={data.pioneerGrade || 'NEW'} size="md" />
                  {progress?.underReview && <Tag tone="blue">Being checked</Tag>}
                  {data.isFoundingExplorer && <FoundingExplorerBadge commissionFreeUntil={data.commissionFreeUntil} />}
                </div>
                <h2 id="grade-title" className="mt-4 text-xl font-extrabold leading-snug tracking-tight sm:text-2xl">
                  {progress?.nextMissingLine || 'Answer a Spark to begin.'}
                </h2>
                <p className="mt-4 flex items-center justify-between gap-3 text-[15px]">
                  <span className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-icon" aria-hidden="true" />
                    {progress?.nextGradeLabel ? `On the way to ${progress.nextGradeLabel}` : 'Your progress'}
                  </span>
                  <strong className="text-link">{data.gradeProgressPercent ?? 0}%</strong>
                </p>
                <div aria-hidden="true" className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${data.gradeProgressPercent ?? 0}%` }} />
                </div>
                {needs.length > 0 && (
                  <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
                    {needs.map((n) => (
                      <div key={n.label} className="rounded-2xl border border-border p-4">
                        <dt className="text-sm text-muted-foreground">{n.label}</dt>
                        <dd className="mt-1 font-extrabold">{n.value}</dd>
                        {n.note && <dd className="text-sm text-muted-foreground">{n.note}</dd>}
                      </div>
                    ))}
                  </dl>
                )}
                {Boolean(progress?.uncountedSignatures) && (
                  <p className="mt-4 rounded-xl border border-link/25 bg-tint p-4 text-[15px]">
                    {progress?.uncountedSignatures} more {progress?.uncountedSignatures === 1 ? 'Signature counts' : 'Signatures count'} once we have checked the founder.
                  </p>
                )}
              </section>
            )
          )}

          {isRegisteredExplorer && (
            <Link to="/dashboard/wallet" className="flex min-h-16 items-center gap-4 rounded-3xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-link/40 sm:px-6">
              <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-link/25 bg-tint text-icon">
                <Wallet className="h-5 w-5" />
              </span>
              <span className="flex-1">
                <span className="block text-sm text-muted-foreground">Earned so far</span>
                <span className="block text-xl font-extrabold">{loading ? '...' : `₹${totalEarningsRupees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}</span>
              </span>
              <span className="flex items-center gap-1 text-[15px] font-bold text-link">
                Wallet <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </Link>
          )}
        </div>

        {isRegisteredExplorer && isHuddlesEnabled() && <HuddlesInboxPanel role="explorer" />}

        {isRegisteredExplorer && !isHuddlesEnabled() && data?.pendingDirectRequests && data.pendingDirectRequests.length > 0 && (
          <section aria-labelledby="requests-title">
            <SectionTitle icon={Inbox} id="requests-title" className="mb-4">
              Requests from founders
            </SectionTitle>
            <ul className="space-y-3">
              {data.pendingDirectRequests.map((req) => (
                <li key={req.id} className="rounded-3xl border border-border bg-card p-5 shadow-sm">
                  <p className="font-bold">A founder asked for your answer</p>
                  <p className="text-[15px] text-muted-foreground">
                    Fee ₹{Number(req.fee_paise) / 100}. Open until {new Date(req.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data?.acceptedAccessGrants && data.acceptedAccessGrants.length > 0 && (
          <section id="accepted-access-grants" aria-labelledby="access-title">
            <SectionTitle icon={KeyRound} id="access-title" className="mb-4">
              You got access
            </SectionTitle>
            <ul className="grid gap-4 md:grid-cols-2">
              {data.acceptedAccessGrants.map((grant) => (
                <li key={grant.projectId} className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
                  <Tag tone="lime">Approved</Tag>
                  <h3 className="mt-3 break-words text-lg font-extrabold leading-snug">
                    <Link to={`/p/${grant.projectSlug ? `${grant.projectSlug}-` : ''}${grant.projectId}`} className="hover:text-link hover:underline">
                      {grant.projectTitle}
                    </Link>
                  </h3>
                  {grant.accessMessage && <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{grant.accessMessage}</p>}
                  {grant.accessLink && (
                    <a
                      href={grant.accessLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-11 items-center gap-2 break-all text-[15px] font-bold text-link hover:underline"
                    >
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {grant.accessLink}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {accessChats.length > 0 && (
          <section aria-labelledby="chats-title">
            <SectionTitle icon={MessageSquare} id="chats-title" className="mb-4">
              Private chats
            </SectionTitle>
            <ul className="grid items-start gap-4 md:grid-cols-2">
              {accessChats.map((chat) => (
                <li key={chat.id} className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="break-words font-extrabold">{chat.projectTitle}</h3>
                      <p className="text-sm text-muted-foreground">
                        With {chat.counterpartyName}
                        {chat.status && chat.status !== 'OPEN' ? ', closed' : ''}
                      </p>
                    </div>
                    <Button variant="outline" aria-expanded={openChatId === chat.id} onClick={() => setOpenChatId((prev) => (prev === chat.id ? null : chat.id))}>
                      {openChatId === chat.id ? 'Close chat' : 'Open chat'}
                    </Button>
                  </div>
                  {openChatId === chat.id && <AccessChatPanel chatId={chat.id} />}
                </li>
              ))}
            </ul>
          </section>
        )}

        {isRegisteredExplorer && !loading && !error && (
          <section aria-labelledby="answers-title">
            <SectionTitle icon={Flame} id="answers-title" className="mb-4">
              My answers
            </SectionTitle>
            {data?.activeInteractions && data.activeInteractions.length > 0 ? (
              <ul className="divide-y divide-border rounded-3xl border border-border bg-card px-5 shadow-sm sm:px-6">
                {data.activeInteractions.map((int) => (
                  <li key={int.id} className="flex flex-wrap items-center gap-3 py-4">
                    {int.sparkDomain && <Tag tone="blue">{int.sparkDomain}</Tag>}
                    <span className="min-w-0 flex-1 text-[15px] font-semibold">{int.state === 'PENDING' ? 'Waiting for your answer' : 'Sent. The founder has not rated it yet.'}</span>
                    {Number(int.fee_paise) > 0 && <span className="text-[15px] font-bold">₹{Number(int.fee_paise) / 100}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <Notice title="Nothing waiting" text="Find a Spark in a field you know, and say what you think.">
                <Button asChild>
                  <Link to="/sparks">
                    <Flame aria-hidden="true" /> Answer a Spark
                  </Link>
                </Button>
              </Notice>
            )}
          </section>
        )}
      </main>
    </div>
  );
};

export default ExplorerDashboard;
