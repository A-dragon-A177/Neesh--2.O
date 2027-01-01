import { Lightbulb, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { SectionTitle } from "@/components/feed/FeedParts";
import { useSimilarBlogs } from "@/hooks/usePromotions";

/** Startups like this one. Shows nothing until there is something to show. */
const MoreLikeThis = ({ projectId }: { projectId: string | undefined }) => {
  const { similarBlogs, loading } = useSimilarBlogs(projectId);
  if (loading || similarBlogs.length === 0) return null;

  return (
    <section aria-labelledby="more-like-this" className="mb-8 mt-10">
      <SectionTitle id="more-like-this" icon={Sparkles}>More like this</SectionTitle>
      <ul className="scrollbar-hide mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4">
        {similarBlogs.map((s) => (
          <li key={s.projectId} className="w-[272px] shrink-0 snap-start">
            <Link
              to={`/p/${s.slug || s.projectId}-${s.projectId}`}
              className="block h-full overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md"
            >
              {s.coverImageUrl ? (
                <img src={s.coverImageUrl} alt="" loading="lazy" className="h-36 w-full object-cover" />
              ) : (
                <span aria-hidden="true" className="flex h-36 items-center justify-center bg-tint text-icon">
                  <Lightbulb className="h-8 w-8" />
                </span>
              )}
              <span className="block p-4">
                <span className="line-clamp-2 block font-bold">{s.title}</span>
                {s.oneLineSummary && <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{s.oneLineSummary}</span>}
                {s.authorName && <span className="mt-3 block text-[13px] text-muted-foreground">By {s.authorName}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default MoreLikeThis;
