import { Link } from "react-router-dom";
import { ArrowRight, Bookmark, Clock, MessageSquare, Share2, Star, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SPARK_STATES, type SparkState } from "@/constants/sparkStates";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/timeAgo";
import { ResponseProgress, Tag } from "./FeedParts";

export interface SparkItem {
  id: string;
  title: string;
  startup_name?: string;
  content: string;
  one_sentence_pitch?: string;
  domain: string;
  domain_slug?: string;
  domain_id?: string;
  spark_type?: string;
  state: SparkState | string;
  interaction_count: number;
  comment_count?: number;
  created_at: string;
}

const TYPE_LABEL: Record<string, string> = { idea: "Idea", problem: "Problem", discussion: "Discussion" };

const iconButton =
  "flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-icon transition-colors hover:border-link/40 hover:bg-tint";

interface SparkCardProps {
  spark: SparkItem;
  saved?: boolean;
  onSave?: () => void;
  onShare?: () => void;
}

export function SparkCard({ spark, saved, onSave, onShare }: SparkCardProps) {
  const count = spark.interaction_count || 0;
  const open = spark.state === SPARK_STATES.SPARK;
  const comments = spark.comment_count || 0;
  const to = `/spark/${spark.id}`;

  return (
    <article className="group relative flex flex-col rounded-3xl border border-border bg-card p-5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-link/40 hover:shadow-md sm:p-6">
      <div className="flex flex-wrap items-center gap-1.5">
        <Tag tone="blue">{spark.domain}</Tag>
        <Tag>{TYPE_LABEL[spark.spark_type || "idea"] || "Idea"}</Tag>
        <span className="ml-auto inline-flex items-center gap-1 text-[13px] text-muted-foreground">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {timeAgo(spark.created_at)}
        </span>
      </div>

      <h2 className="mt-4 break-words text-lg font-extrabold leading-snug tracking-tight text-foreground transition-colors group-hover:text-link">
        <Link to={to} className="rounded-lg after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">
          {spark.title}
        </Link>
      </h2>
      <p className="mb-4 mt-1.5 line-clamp-3 break-words text-[15px] leading-relaxed text-muted-foreground">
        {spark.one_sentence_pitch || spark.content}
      </p>

      <div className="mt-auto border-t border-border pt-4">
        {open ? (
          <ResponseProgress count={count} icon={TrendingUp} label={`${Math.min(count, 5)} of 5 responses`} />
        ) : (
          <Tag tone="lime" icon={Star}>
            {spark.state === SPARK_STATES.SPOTLIGHT ? "Now a Spotlight" : "Ready for a Spotlight"}
          </Tag>
        )}
      </div>

      <div className="relative z-10 mt-4 flex items-center gap-2">
        <Button asChild variant="dark">
          <Link to={open ? `${to}#respond` : to}>
            {open ? "Respond" : "Open"} <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        {comments > 0 && (
          <span className="ml-1 inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground">
            <MessageSquare className="h-4 w-4 text-icon" aria-hidden="true" />
            {comments}
            <span className="sr-only">{comments === 1 ? "comment" : "comments"}</span>
          </span>
        )}
        <div className="ml-auto flex gap-2">
          {onShare && (
            <button type="button" onClick={onShare} aria-label={`Share ${spark.title}`} className={iconButton}>
              <Share2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          )}
          {onSave && (
            <button
              type="button"
              onClick={onSave}
              aria-pressed={saved}
              aria-label={`${saved ? "Remove saved" : "Save"} ${spark.title}`}
              className={cn(iconButton, saved && "border-link/25 bg-tint")}
            >
              <Bookmark className={cn("h-[18px] w-[18px]", saved && "fill-current")} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
