import { useState, useEffect, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { useSeo } from "@/components/SeoHead";
import apiClient from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Sparkles } from "lucide-react";
import { CardSkeletons, Chip, ChipRow, Eyebrow, Notice, PageHero, Tag } from "@/components/feed/FeedParts";
import ReactMarkdown from "react-markdown";
import { sanitizeSpotlightText } from "@/lib/sanitizeText";

interface SearchResultItem {
  id: string;
  entityType: "SPOTLIGHT" | "SPARK";
  title: string;
  domain: string;
  summary: string;
  whyMatched: string;
  url: string;
  score: number;
}

interface SearchCitation {
  index: number;
  title: string;
  url: string;
  entityType: "SPOTLIGHT" | "SPARK";
  excerpt: string;
}

interface SearchResponse {
  query: string;
  filters: { domain: string | null; type: "all" | "sparks" | "spotlights" };
  results: SearchResultItem[];
  aiAnswer: string | null;
  citations: SearchCitation[];
  weakMatch: boolean;
  weakMatchMessage: string | null;
  postSparkCta: string | null;
  postSparkUrl: string | null;
  aiUnavailable: boolean;
  dailyLimitReached: boolean;
  cached: boolean;
}

interface DomainOption {
  id: string;
  name: string;
  slug: string;
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const initialDomain = searchParams.get("domain") || "";
  const initialType = (searchParams.get("type") as "all" | "sparks" | "spotlights") || "all";

  const [queryInput, setQueryInput] = useState(initialQuery);
  const [domainFilter, setDomainFilter] = useState(initialDomain);
  const [typeFilter, setTypeFilter] = useState<"all" | "sparks" | "spotlights">(initialType);
  const [domains, setDomains] = useState<DomainOption[]>([]);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useSeo({
    title: initialQuery ? `${initialQuery}, search | Neesh AI` : "Search | Neesh AI",
    description: "Search startup ideas and startup pages on Neesh.",
    path: "/search",
    noindex: true,
  });

  useEffect(() => {
    apiClient
      .get<{ domains?: DomainOption[] }>("/api/domains", { skipAuth: true })
      .then((res) => {
        if (Array.isArray(res?.domains)) setDomains(res.domains);
      })
      .catch(() => {});
  }, []);

  const executeSearch = async (q: string, dom: string, tp: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set("q", trimmed);
      if (dom) qs.set("domain", dom);
      if (tp && tp !== "all") qs.set("type", tp);
      const res = await apiClient.get<SearchResponse>(`/api/public/search?${qs.toString()}`, { skipAuth: true });
      setData(res);
    } catch (err: any) {
      setError(err?.message || "Search failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const q = searchParams.get("q") || "";
    const dom = searchParams.get("domain") || "";
    const tp = searchParams.get("type") || "all";
    setQueryInput(q);
    setDomainFilter(dom);
    setTypeFilter(tp === "sparks" || tp === "spotlights" ? tp : "all");
    executeSearch(q, dom, tp);
  }, [searchParams]);

  const applyParams = (q: string, dom: string, tp: string) => {
    const next = new URLSearchParams();
    if (q.trim()) next.set("q", q.trim());
    if (dom) next.set("domain", dom);
    if (tp && tp !== "all") next.set("type", tp);
    setSearchParams(next);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    applyParams(queryInput, domainFilter, typeFilter);
  };

  const searched = Boolean(searchParams.get("q"));

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-4 px-4 pb-16 sm:px-6">
        <PageHero
          card
          icon={Search}
          label="Search Neesh"
          title="Find a"
          accent="Startup or Spark"
          text="Write what you are looking for in your own words."
          className="md:mt-2"
        />

        <form role="search" onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Describe a problem or a market"
              aria-label="Search startups and Sparks"
              className="h-12 pl-12 shadow-sm"
            />
          </div>
          <Button type="submit" size="lg">
            Search
          </Button>
        </form>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <ChipRow label="Show" className="min-w-0 flex-1">
            {(["all", "spotlights", "sparks"] as const).map((t) => (
              <Chip key={t} selected={typeFilter === t} onClick={() => applyParams(queryInput, domainFilter, t)}>
                {t === "all" ? "All" : t === "spotlights" ? "Spotlights" : "Sparks"}
              </Chip>
            ))}
          </ChipRow>
          <select
            aria-label="Domain"
            value={domainFilter}
            onChange={(e) => applyParams(queryInput, e.target.value, typeFilter)}
            className="h-11 rounded-xl border border-input bg-card px-4 text-base font-medium shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-56"
          >
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {loading && <CardSkeletons label="Searching" />}

        {!loading && error && (
          <Notice role="alert" title="Search did not work" text={error}>
            <Button onClick={() => executeSearch(queryInput, domainFilter, typeFilter)}>Try again</Button>
          </Notice>
        )}

        {!loading && !error && !searched && (
          <Notice title="Find a startup or a Spark" text="Write what you are looking for in your own words, like: tools that help small shops manage stock." />
        )}

        {!loading && !error && data && (
          <div className="space-y-4">
            {data.results.length > 0 && (
              <section>
                <h2 className="mb-3 text-xl font-extrabold tracking-tight">
                  Results <span className="text-link">{data.results.length}</span>
                </h2>
                {data.aiUnavailable && (
                  <p className="mb-3 text-sm text-muted-foreground">The explained answer is not available right now. These are the direct matches.</p>
                )}
                <ul className="space-y-3">
                  {data.results.map((item) => (
                    <li key={`${item.entityType}-${item.id}`}>
                      <Link to={item.url} className="block rounded-3xl border border-border bg-card p-5 transition-shadow hover:shadow-md">
                        <div className="flex flex-wrap gap-1.5">
                          <Tag tone={item.entityType === "SPOTLIGHT" ? "solid" : "blue"}>{item.entityType === "SPOTLIGHT" ? "Spotlight" : "Spark"}</Tag>
                          {item.domain && <Tag>{item.domain}</Tag>}
                        </div>
                        <h3 className="mt-3 break-words text-lg font-bold leading-snug tracking-tight">{item.title}</h3>
                        <p className="mt-1 line-clamp-2 break-words text-base text-muted-foreground">{item.summary}</p>
                        {item.whyMatched && <p className="mt-2 text-sm font-medium text-link">{item.whyMatched}</p>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {data.aiAnswer && (
              <section className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
                <Eyebrow icon={Sparkles} boxed>AI answer</Eyebrow>
                <h2 className="mt-3 text-xl font-extrabold tracking-tight">Explained Answer</h2>
                <div className="prose prose-sm mt-2 max-w-none text-base text-foreground [&_a]:font-semibold [&_a]:text-link [&_a]:underline">
                  <ReactMarkdown>{sanitizeSpotlightText(data.aiAnswer)}</ReactMarkdown>
                </div>
                <p className="mt-3 text-[13px] text-muted-foreground">Written by AI from these pages. It can be wrong.</p>
                {data.citations.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {data.citations.map((c) => (
                      <Link
                        key={`${c.entityType}-${c.index}`}
                        to={c.url}
                        className="inline-flex min-h-11 items-center rounded-lg border border-link/25 bg-tint px-4 py-2 text-sm font-semibold text-link hover:bg-tint/70"
                      >
                        {c.index}. {c.title}
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            )}

            {(data.weakMatch || data.results.length === 0) && (
              <Notice title={data.weakMatchMessage || "Nothing close to this yet"} text="Post it as a Spark and see if people want it.">
                <Button asChild>
                  <Link to={data.postSparkUrl || `/onboarding/founder?q=${encodeURIComponent(data.query)}`}>{data.postSparkCta || "Post a Spark"}</Link>
                </Button>
              </Notice>
            )}
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
}
