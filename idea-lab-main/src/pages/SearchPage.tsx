import { useState, useEffect, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import apiClient from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Sparkles, ArrowRight, Loader2, AlertCircle, BookOpen, Flame } from "lucide-react";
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

  useEffect(() => {
    document.title = initialQuery ? `${initialQuery} — Search | Neesh` : "Search Startups & Sparks | Neesh";
  }, [initialQuery]);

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

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <Navbar />
      <main className="flex-1 pt-24 pb-16 px-4 sm:px-6 max-w-4xl mx-auto w-full space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950">Search Neesh</h1>
          <p className="text-sm text-slate-600">
            Find open Sparks and published Spotlights in plain English.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder='Try "tools that help small shops manage stock"'
              aria-label="Search startups and Sparks"
              className="pl-9 h-11 bg-white border-slate-300"
            />
          </div>
          <Button type="submit" className="h-11 px-6 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold">
            Search
          </Button>
        </form>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {(["all", "spotlights", "sparks"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => applyParams(queryInput, domainFilter, t)}
              className={`px-3 py-1.5 rounded-sm text-xs font-bold border transition-colors ${
                typeFilter === t
                  ? "bg-[#0E7C86] text-white border-[#0E7C86]"
                  : "bg-white text-slate-700 border-slate-200 hover:border-[#85CED1]"
              }`}
            >
              {t === "all" ? "All Results" : t === "spotlights" ? "Spotlights" : "Sparks"}
            </button>
          ))}

          <select
            aria-label="Filter by domain"
            value={domainFilter}
            onChange={(e) => applyParams(queryInput, e.target.value, typeFilter)}
            className="h-8 rounded-sm border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
          >
            <option value="">All Domains</option>
            {domains.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="py-12 text-center space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#0E7C86] mx-auto" />
            <p className="text-sm text-slate-600">Searching published Spotlights and open Sparks...</p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="p-6 rounded-sm border border-rose-200 bg-rose-50 text-center space-y-3">
            <AlertCircle className="w-6 h-6 text-rose-600 mx-auto" />
            <p className="text-sm font-medium text-rose-900">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => executeSearch(queryInput, domainFilter, typeFilter)}
            >
              Try again
            </Button>
          </div>
        )}

        {/* Empty prompt before searching */}
        {!loading && !error && !searchParams.get("q") && (
          <div className="p-8 rounded-sm border border-slate-200 bg-slate-50/60 text-center space-y-2">
            <Search className="w-7 h-7 text-[#0E7C86] mx-auto" />
            <p className="font-semibold text-slate-800 text-sm">
              Ask a problem or describe a market above
            </p>
            <p className="text-xs text-slate-500">
              Search covers public Spotlights, open Sparks, and opt-in Knowledge Bases.
            </p>
          </div>
        )}

        {/* Results & Cited AI Answer */}
        {!loading && !error && data && (
          <div className="space-y-6">
            {/* 1. Matching Startups First */}
            {data.results.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
                  Matching Startups ({data.results.length})
                </h2>
                <div className="space-y-3">
                  {data.results.map((item) => (
                    <Link
                      key={`${item.entityType}-${item.id}`}
                      to={item.url}
                      className="block p-4 sm:p-5 rounded-sm border border-slate-200 bg-white hover:border-[#85CED1] shadow-sm transition-all"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          {item.entityType === "SPOTLIGHT" ? (
                            <BookOpen className="w-4 h-4 text-[#0E7C86] shrink-0" />
                          ) : (
                            <Flame className="w-4 h-4 text-amber-600 shrink-0" />
                          )}
                          <h3 className="font-bold text-slate-950 text-base truncate">{item.title}</h3>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700">
                            {item.entityType === "SPOTLIGHT" ? "Spotlight" : "Open Spark"}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-sm bg-[#85CED1]/20 text-[#0E7C86]">
                            {item.domain}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs font-medium text-[#0E7C86] mb-1">{item.whyMatched}</p>
                      <p className="text-sm text-slate-600 line-clamp-2">{item.summary}</p>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* 2. Explained Cited AI Answer */}
            {data.aiAnswer && (
              <section className="p-5 rounded-sm border border-[#85CED1] bg-[#F4FAFB] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0E7C86]">
                    <Sparkles className="w-4 h-4" /> Explained Answer
                  </div>
                  {data.cached && (
                    <span className="text-[11px] text-slate-500 font-medium">Cached</span>
                  )}
                </div>
                <div className="prose prose-sm max-w-none text-slate-800 [&_a]:text-[#0E7C86] [&_a]:font-semibold [&_a]:underline">
                  <ReactMarkdown>{sanitizeSpotlightText(data.aiAnswer)}</ReactMarkdown>
                </div>
                {data.citations.length > 0 && (
                  <div className="pt-2 border-t border-[#85CED1]/40 flex flex-wrap gap-2">
                    {data.citations.map((c) => (
                      <Link
                        key={`${c.entityType}-${c.index}`}
                        to={c.url}
                        className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-sm bg-white border border-[#85CED1]/70 text-[#0E7C86] hover:bg-[#85CED1]/15"
                      >
                        [{c.index}] {c.title}
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            )}

            {data.aiUnavailable && data.results.length > 0 && (
              <div className="p-3 rounded-sm border border-amber-200 bg-amber-50 text-xs text-amber-900">
                Explained AI summary is temporarily unavailable — showing direct keyword & topic matches above.
              </div>
            )}

            {/* 3. Weak Match Fallback */}
            {data.weakMatch && (
              <div className="p-6 rounded-sm border border-dashed border-[#85CED1] bg-slate-50 text-center space-y-3">
                <p className="font-bold text-slate-900 text-base">
                  {data.weakMatchMessage || "No strong startup matches found yet."}
                </p>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Haven't seen anyone building this yet? Launch it as a Spark to test demand with verified Explorers.
                </p>
                <Link
                  to={data.postSparkUrl || `/onboarding/founder?q=${encodeURIComponent(data.query)}`}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  {data.postSparkCta || "Post this as a Spark"}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
}
