import { useState, useEffect, useRef, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { useSeo } from "@/components/SeoHead";
import apiClient from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search } from "lucide-react";
import { CardSkeletons, Chip, ChipRow, Notice, PageHero, Tag } from "@/components/feed/FeedParts";
import { AiAnswerCard, type AiAnswerData } from "@/components/search/AiAnswerCard";
import { SearchAnswer, type SearchAnswerData } from "@/components/search/SearchAnswer";
import { isStoreApp } from "@/lib/platform";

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

interface SearchResponse {
  query: string;
  /** Set when a typing mistake was fixed. */
  correctedQuery?: string | null;
  filters: { domain: string | null; type: "all" | "sparks" | "spotlights" };
  results: SearchResultItem[];
  answer?: SearchAnswerData | null;
  postSparkCta: string | null;
  postSparkUrl: string | null;
  /** A written answer can be asked for next. */
  aiNext?: boolean;
}

interface WrittenAnswer {
  answer: AiAnswerData | null;
  /** Matches by meaning that the words missed. */
  extra: SearchResultItem[];
}

interface DomainOption {
  id: string;
  name: string;
  slug: string;
}

const EXAMPLES = [
  "I want a CRM solution using AI",
  "Help small shops manage stock",
  "Cheaper delivery for small sellers",
  "How do I get feedback on a startup idea?",
];

export default function SearchPage() {
  const lastSearch = useRef(0);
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
  const [written, setWritten] = useState<WrittenAnswer | "loading" | null>(null);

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
    const id = ++lastSearch.current;
    setWritten(null);
    if (!trimmed) {
      setLoading(false);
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
      const res = await apiClient.get<SearchResponse>(`/api/public/search?${qs.toString()}`);
      if (id !== lastSearch.current) return;
      setData(res);
      // The results are already on screen. If this fails, they simply stay as they are.
      if (res.aiNext) {
        setWritten("loading");
        apiClient
          .get<WrittenAnswer>(`/api/public/search/answer?${qs.toString()}`)
          .catch(() => null)
          .then((w) => id === lastSearch.current && setWritten(w));
      }
    } catch (err) {
      if (id === lastSearch.current) setError((err as Error)?.message || "Search failed. Please try again.");
    } finally {
      if (id === lastSearch.current) setLoading(false);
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
  // The phone apps sell nothing, so they leave out guide answers about prices.
  const guide = data?.answer?.guide && !(data.answer.guide.price && isStoreApp()) ? data.answer.guide : null;
  const answer = data?.answer && (data.answer.picks.length > 0 || guide) ? { ...data.answer, guide } : null;
  const explained = new Set(answer?.picks.map((p) => p.id));
  const ai = written === "loading" ? null : written;
  const more = data ? [...data.results, ...(ai?.extra || [])].filter((r) => !explained.has(r.id)) : [];
  const postUrl = data?.postSparkUrl || `/onboarding/founder?q=${encodeURIComponent(data?.query || "")}`;

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-4 px-4 pb-16 sm:px-6">
        <PageHero
          card
          icon={Search}
          label="Search Neesh"
          title="Ask Neesh about"
          accent="any startup topic"
          text="Type a topic, a problem or an idea. Neesh looks through every Spark and Spotlight and explains what fits."
          className="md:mt-2"
        />

        <form role="search" onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Topic or problem"
              aria-label="Ask about a topic, a problem or an idea"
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

        {loading && <CardSkeletons label="Reading the Sparks and Spotlights" />}

        {!loading && error && (
          <Notice role="alert" title="Search did not work" text={error}>
            <Button onClick={() => executeSearch(queryInput, domainFilter, typeFilter)}>Try again</Button>
          </Notice>
        )}

        {!loading && !error && !searched && (
          <section className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-bold">Try one of these</h2>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {EXAMPLES.map((q) => (
                <Chip key={q} onClick={() => applyParams(q, domainFilter, typeFilter)} className="h-auto min-h-11 whitespace-normal py-2 text-left">
                  <Search className="h-4 w-4 shrink-0 text-icon" aria-hidden="true" />
                  {q}
                </Chip>
              ))}
            </div>
          </section>
        )}

        {!loading && !error && data && (
          <div className="space-y-4">
            {data.correctedQuery && (
              <p className="text-base text-muted-foreground">
                Showing answers for <strong className="font-bold text-foreground">{data.correctedQuery}</strong>
              </p>
            )}

            {(written === "loading" || ai?.answer) && <AiAnswerCard answer={ai?.answer || null} />}

            {answer && <SearchAnswer question={data.query} answer={answer} onAsk={(q) => applyParams(q, "", "all")} />}

            {more.length > 0 && (
              <section>
                <h2 className="mb-3 mt-8 text-xl font-extrabold tracking-tight">{answer ? "More on this topic" : "Results"}</h2>
                <ul className="space-y-3">
                  {more.map((item) => (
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

            {more.length === 0 && !answer ? (
              written !== "loading" && (
              <Notice title="Nobody has posted about this yet" text="Try other words, or post it as a Spark and see if people want it.">
                <Button asChild>
                  <Link to={postUrl}>{data.postSparkCta || "Post this as a Spark"}</Link>
                </Button>
              </Notice>
              )
            ) : (
              (data.results.length > 0 || more.length > 0) && (
                <p className="pt-2 text-center text-base text-muted-foreground">
                  Did not find what you need?{" "}
                  <Link to={postUrl} className="inline-flex min-h-11 items-center font-semibold text-link underline underline-offset-2">
                    Post it as a Spark
                  </Link>
                </p>
              )
            )}
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
}
