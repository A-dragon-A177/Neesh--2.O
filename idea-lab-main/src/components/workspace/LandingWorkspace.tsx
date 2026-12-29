import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Clapperboard, Compass, Database, Flame, LayoutDashboard, Loader2, Pencil, Plus, Star, UserRound, Users } from 'lucide-react';
import { useState } from 'react';
import { SectionTitle, Tag } from '@/components/feed/FeedParts';
import CreateProjectWizard from '@/components/project/CreateProjectWizard';
import { Button } from '@/components/ui/button';
import { useBlogs } from '@/hooks/useBlogs';
import { useProjects } from '@/hooks/useProjects';

const PLACES = [
  { to: '/dashboard/founder', icon: UserRound, title: 'Founder space', text: 'Your Sparks, invites and Huddles' },
  { to: '/dashboard/explorer', icon: Compass, title: 'Explorer space', text: 'Your answers, grade and Huddles' },
  { to: '/sparks', icon: Flame, title: 'Sparks', text: 'Read and answer new ideas' },
  { to: '/spotlight', icon: Star, title: 'Spotlights', text: 'Browse or create startup Spotlights' },
  { to: '/pitch', icon: Clapperboard, title: 'Pitches', text: 'Watch short pitch videos' },
];

const TOOLS = [
  { tab: 'blog', icon: Pencil, label: 'Spotlight page' },
  { tab: 'elevator-pitch', icon: Clapperboard, label: 'Pitch video' },
  { tab: 'audience', icon: Users, label: 'Audience' },
  { tab: 'knowledge', icon: Database, label: 'Documents' },
  { tab: 'chatbot', icon: Bot, label: 'Chatbot' },
];

/** Home page, signed in: your startups with a button to each tool, and the main places. */
export const LandingWorkspace = () => {
  const navigate = useNavigate();
  const { projects, loading, error, createProject, updateProject } = useProjects();
  const { upsertBlog } = useBlogs();
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  return (
    <section id="workspace" aria-labelledby="workspace-title" className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <SectionTitle icon={LayoutDashboard} id="workspace-title">
          Your startups
        </SectionTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => setIsCreateOpen(true)}>
            <Plus aria-hidden="true" /> Create Spotlight
          </Button>
          <Button asChild variant="outline">
            <Link to="/dashboard">
              See all <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-[15px] font-semibold text-destructive">
          {error}
        </p>
      )}

      {loading ? (
        <p role="status" className="flex min-h-32 items-center justify-center gap-2 rounded-3xl border border-border bg-card text-base text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading your startups
        </p>
      ) : projects.length > 0 ? (
        <ul className="grid gap-4 lg:grid-cols-2">
          {projects.slice(0, 4).map((p) => (
            <li key={p.id} className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 break-words text-lg font-extrabold leading-snug tracking-tight">
                  <Link to={`/project/${p.id}`} className="hover:text-link hover:underline">
                    {p.title}
                  </Link>
                </h3>
                <Tag tone={p.status?.toLowerCase() === 'published' ? 'lime' : 'grey'}>{p.status?.toLowerCase() === 'published' ? 'Live' : 'Draft'}</Tag>
              </div>
              {p.one_line_summary && <p className="mt-1 line-clamp-2 text-[15px] leading-relaxed text-muted-foreground">{p.one_line_summary}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {TOOLS.map((t) => (
                  <Link
                    key={t.tab}
                    to={`/project/${p.id}?tab=${t.tab}`}
                    aria-label={`${t.label}, ${p.title}`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm font-bold transition-colors hover:border-link/40 hover:bg-tint"
                  >
                    <t.icon className="h-4 w-4 text-icon" aria-hidden="true" /> {t.label}
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col gap-4 rounded-3xl border border-dashed border-link/30 bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-extrabold">No startup yet</h3>
            <p className="mt-1 text-[15px] text-muted-foreground">Post a Spark. When 5 Explorers have answered, your Spotlight opens here.</p>
          </div>
          <Button asChild>
            <Link to="/onboarding/founder">
              <Plus aria-hidden="true" /> Post a Spark
            </Link>
          </Button>
        </div>
      )}

      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {PLACES.map((c) => (
          <li key={c.to}>
            <Link to={c.to} className="flex h-full items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-link/40">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-link/25 bg-tint text-icon">
                <c.icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-bold">{c.title}</span>
                <span className="block text-sm leading-relaxed text-muted-foreground">{c.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {isCreateOpen && (
        <CreateProjectWizard
          onClose={() => setIsCreateOpen(false)}
          createProject={createProject}
          updateProject={updateProject}
          upsertBlog={upsertBlog}
          onProjectCreated={(createdProj) => {
            setIsCreateOpen(false);
            navigate(`/project/${createdProj.id}?tab=blog`);
          }}
          canCreateProject={true}
        />
      )}
    </section>
  );
};

export default LandingWorkspace;
