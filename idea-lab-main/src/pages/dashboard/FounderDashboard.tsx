import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, Compass, Flame, Plus, Rocket, ShieldCheck, Star, UserRound, Wallet } from 'lucide-react';
import { CardSkeletons, Notice, PageHero, ResponseProgress, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { HuddlesInboxPanel } from '@/components/huddles/HuddlesInboxPanel';
import CreateProjectWizard from '@/components/project/CreateProjectWizard';
import { Button } from '@/components/ui/button';
import { useBlogs } from '@/hooks/useBlogs';
import { useProjects } from '@/hooks/useProjects';
import apiClient from '@/lib/api';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { isStoreApp } from '@/lib/platform';

interface SparkSummary {
  id: string;
  title: string;
  pitch: string;
  state: string;
  interactionCount: number;
  domain: string;
}

interface ActiveSprintSummary {
  id: string;
  state: string;
  daysPurchased: number;
  daysRemaining: number;
  pioneerInteractionCount: number;
  guaranteeEligible: boolean;
  claimWindowClosesAt?: string;
  ineligibilityReason?: string;
}

interface FounderDashboardData {
  sparks: SparkSummary[];
  activeSprints: ActiveSprintSummary[];
  accountBalance: number;
  accountBalancePaise?: string;
  pendingSprintCost: number;
}

const SPRINT_STATE: Record<string, string> = {
  ACTIVE: 'Running',
  PENDING: 'Starting',
  COMPLETED: 'Finished',
  GUARANTEE_CLAIMABLE: 'Claim open',
  GUARANTEE_CLAIMED: 'Claimed',
};

export const FounderDashboard = () => {
  const navigate = useNavigate();
  const { createProject, updateProject } = useProjects();
  const { upsertBlog } = useBlogs();
  const [data, setData] = useState<FounderDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isCreateSpotlightOpen, setIsCreateSpotlightOpen] = useState(false);

  useEffect(() => {
    document.title = "Founder space | Neesh AI";

    const fetchDashboard = async () => {
      try {
        const json = await apiClient.get<FounderDashboardData>('/api/dashboard/founder');
        setData(json);
      } catch {
        setData({
          sparks: [],
          activeSprints: [],
          accountBalance: 0,
          pendingSprintCost: 0,
        });
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, []);

  const claimableSprint = data?.activeSprints.find((s) => s.state === 'GUARANTEE_CLAIMABLE');

  const showSprints = !isStoreApp();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="mx-auto w-full max-w-6xl space-y-10 px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        <div>
          <PageHero icon={UserRound} label="Founder space" title="Your Sparks and" accent="Huddles" text="See who answered, who you are talking to, and what to do next.">
            <Button asChild size="lg">
              <Link to="/onboarding/founder">
                <Plus aria-hidden="true" /> Post a Spark
              </Link>
            </Button>
            <Button type="button" size="lg" variant="outline" onClick={() => setIsCreateSpotlightOpen(true)}>
              <Star className="text-icon" aria-hidden="true" /> Create Spotlight
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/explorers">
                <Compass className="text-icon" aria-hidden="true" /> Find Explorers
              </Link>
            </Button>
          </PageHero>

          {claimableSprint && showSprints && (
            <section aria-label="Sprint Guarantee" className="mb-4 flex flex-col gap-4 rounded-3xl border border-brand bg-brand-soft p-5 sm:flex-row sm:items-center sm:p-6">
              <ShieldCheck className="h-7 w-7 shrink-0" aria-hidden="true" />
              <div className="flex-1">
                <h2 className="text-lg font-extrabold">You can claim your Sprint price back</h2>
                <p className="text-[15px]">Fewer than 3 Rising or Pro Explorers took part. You get the full price as credit.</p>
              </div>
              <Button asChild variant="dark">
                <Link to={`/sprint/${claimableSprint.id}`}>See claim</Link>
              </Button>
            </section>
          )}

          <Link to="/dashboard/wallet" className="flex min-h-16 items-center gap-4 rounded-3xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-link/40 sm:px-6">
            <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-link/25 bg-tint text-icon">
              <Wallet className="h-5 w-5" />
            </span>
            <span className="flex-1">
              <span className="block text-sm text-muted-foreground">Your credit</span>
              <span className="block text-xl font-extrabold">{loading ? '...' : `₹${(data?.accountBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}</span>
            </span>
            <span className="flex items-center gap-1 text-[15px] font-bold text-link">
              Wallet <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>
        </div>

        <section aria-labelledby="my-sparks">
          <SectionTitle icon={Flame} id="my-sparks" className="mb-4">
            My Sparks
          </SectionTitle>
          {loading ? (
            <CardSkeletons count={2} label="Loading your Sparks" className="grid gap-4 space-y-0 md:grid-cols-2" />
          ) : data?.sparks && data.sparks.length > 0 ? (
            <ul className="grid gap-4 md:grid-cols-2">
              {data.sparks.map((spark) => {
                const ready = spark.state === 'SPOTLIGHT_ELIGIBLE';
                return (
                  <li key={spark.id} className="flex flex-col rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
                    <div className="flex flex-wrap gap-2">
                      {spark.domain && <Tag tone="blue">{spark.domain}</Tag>}
                      {ready && <Tag tone="lime">Ready for a Spotlight</Tag>}
                      {spark.state === 'SPOTLIGHT' && <Tag tone="lime">Has a Spotlight</Tag>}
                    </div>
                    <h3 className="mt-3 break-words text-lg font-extrabold leading-snug tracking-tight">{spark.title}</h3>
                    {spark.pitch && <p className="mt-1 line-clamp-2 text-[15px] leading-relaxed text-muted-foreground">{spark.pitch}</p>}
                    <div className="mt-auto flex items-end justify-between gap-4 pt-5">
                      <div className="min-w-0 flex-1">
                        <ResponseProgress count={spark.interactionCount} label={`${spark.interactionCount} of 5 responses`} />
                      </div>
                      <Button asChild variant="outline">
                        <Link to={`/spark/${spark.id}?manage=1`} aria-label={`Open ${spark.title}`}>
                          Open <ArrowRight className="text-icon" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Notice title="Post your first Spark" text="Write a few lines about your idea. People who know the field will answer.">
              <Button asChild>
                <Link to="/onboarding/founder">
                  <Plus aria-hidden="true" /> Post a Spark
                </Link>
              </Button>
            </Notice>
          )}
        </section>

        {isHuddlesEnabled() && <HuddlesInboxPanel role="founder" />}

        {showSprints && (
          <section aria-labelledby="my-sprints">
            <SectionTitle icon={Rocket} id="my-sprints" className="mb-4">
              Sprints
            </SectionTitle>
            {loading ? (
              <CardSkeletons count={1} label="Loading your Sprints" />
            ) : data?.activeSprints && data.activeSprints.length > 0 ? (
              <ul className="grid gap-4 md:grid-cols-2">
                {data.activeSprints.map((sprint) => {
                  const count = sprint.pioneerInteractionCount || 0;
                  return (
                    <li key={sprint.id} className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Tag tone={sprint.state === 'ACTIVE' ? 'lime' : 'blue'}>{SPRINT_STATE[sprint.state] || 'Sprint'}</Tag>
                        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                          <Clock className="h-4 w-4 text-icon" aria-hidden="true" />
                          {sprint.daysRemaining} of {sprint.daysPurchased} days left
                        </span>
                      </div>
                      <p className="mt-4 flex justify-between gap-3 text-[15px]">
                        <span>Rising or Pro Explorers</span>
                        <strong>{count} of 3</strong>
                      </p>
                      <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (count / 3) * 100)}%` }} />
                      </div>
                      <Button asChild variant="outline" className="mt-5">
                        <Link to={`/sprint/${sprint.id}`}>
                          Open <ArrowRight className="text-icon" aria-hidden="true" />
                        </Link>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="flex flex-col gap-4 rounded-3xl border border-dashed border-link/30 bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-xl">
                  <h3 className="text-lg font-extrabold">Want more Explorers to see it?</h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">
                    A Sprint is $1 a day. From 7 days, you get the full price back as credit if fewer than 3 Rising or Pro Explorers take part.
                  </p>
                </div>
                <Button asChild variant="outline">
                  <Link to="/pricing">
                    See prices <ArrowRight className="text-icon" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            )}
          </section>
        )}
      </main>

      {isCreateSpotlightOpen && (
        <CreateProjectWizard
          onClose={() => setIsCreateSpotlightOpen(false)}
          createProject={createProject}
          updateProject={updateProject}
          upsertBlog={upsertBlog}
          onProjectCreated={(createdProj) => {
            setIsCreateSpotlightOpen(false);
            navigate(`/project/${createdProj.id}?tab=blog`);
          }}
          canCreateProject={true}
        />
      )}
    </div>
  );
};

export default FounderDashboard;
