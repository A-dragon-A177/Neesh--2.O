import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Zap } from "lucide-react";
import { Notice, PageHero, ResponseProgress, SectionTitle, Tag } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { shortText, useSeo } from "@/components/SeoHead";
import apiClient from "@/lib/api";
import { slugify } from "@/lib/slugify";
import { isStoreApp } from "@/lib/platform";
import { useManageView } from "@/lib/sharedLink";

interface SpotlightData {
  projectId?: string | null;
  projectSlug?: string | null;
  projectStatus?: string | null;
  id: string;
  founder_id?: string;
  startup_name: string;
  one_sentence_pitch: string;
  domain: string;
  spotlightId?: string;
  activeSprint: { id: string; pioneerCount: number; targetPioneers: number; endsAt: string } | null;
}

const wrap = "mx-auto w-full max-w-3xl px-4 pb-16 pt-6 text-foreground sm:px-6";

const SpotlightPage = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const manage = useManageView();
  const [data, setData] = useState<SpotlightData | null>(null);
  const [loading, setLoading] = useState(true);

  useSeo(
    data
      ? {
          title: `${shortText([data.startup_name, data.one_sentence_pitch].filter(Boolean).join(": "), 70)} | Neesh AI`,
          description: shortText(data.one_sentence_pitch) || `See ${data.startup_name} on Neesh and ask the founder a question.`,
          // A published Spotlight has a full page at /p/. That one is the main address.
          path:
            data.projectId && String(data.projectStatus).toLowerCase() === "published"
              ? `/p/${slugify(data.projectSlug || data.startup_name)}-${data.projectId}`
              : `/spotlight/${id}`,
        }
      : null,
  );

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    apiClient
      .get<SpotlightData>(`/api/sparks/${id}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(load, [load]);

  if (loading) {
    return (
      <main className={wrap}>
        <div role="status" aria-label="Loading this Spotlight" className="h-64 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />
      </main>
    );
  }

  if (!data) {
    return (
      <main className={wrap}>
        <h1 className="sr-only">Spotlight</h1>
        <Notice role="alert" title="This Spotlight did not load" text="The link may be wrong, or the server did not answer.">
          <Button onClick={load}>Try again</Button>
          <Button asChild variant="secondary">
            <Link to="/spotlight">See all Spotlights</Link>
          </Button>
        </Notice>
      </main>
    );
  }

  const sprint = data.activeSprint;
  // The server only sells a Sprint to the owner, who opens this page from their own Spark. The phone app does not sell anything.
  const canBuy = Boolean(user && data.founder_id === user.id && manage && !sprint && !isStoreApp());

  return (
    <main className={wrap}>
      <PageHero icon={Zap} label="Spotlight" title={data.startup_name} text={data.one_sentence_pitch} card className="xl:flex-col xl:items-start">
        <div className="flex flex-wrap items-center gap-3">
          {data.domain && (
            <span className="basis-full">
              <Tag tone="blue">{data.domain}</Tag>
            </span>
          )}
          <Button asChild size="lg">
            <Link to={`/spark/${id}`}>Read and respond</Link>
          </Button>
          {canBuy && (
            <Button asChild size="lg" variant="outline">
              <Link to={`/sprint/${data.spotlightId || id}/checkout`}>Start a Sprint</Link>
            </Button>
          )}
        </div>
      </PageHero>

      {sprint && (
        <section aria-labelledby="sprint" className="mt-6 rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <SectionTitle id="sprint" icon={Zap}>Sprint running</SectionTitle>
          <div className="mt-4">
            <ResponseProgress count={sprint.pioneerCount ?? 0} target={sprint.targetPioneers || 3} label="Explorers have responded" />
          </div>
          {sprint.endsAt && (
            <p className="mt-3 text-sm text-muted-foreground">
              Ends on {new Date(sprint.endsAt).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}
            </p>
          )}
        </section>
      )}
    </main>
  );
};

export default SpotlightPage;
