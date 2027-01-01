import { Bot, Eye, Link2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/feed/FeedParts";
import { timeAgo } from "@/lib/timeAgo";

type ValidationStage = "early" | "gathering" | "detecting" | "refining" | "validated";

interface IdeaPulseCardProps {
  title: string;
  summary?: string;
  status: string;
  validationStage: ValidationStage;
  lastInteractionAt?: Date;
  onShare?: () => void;
  onViewBlog?: () => void;
  onTestChatbot?: () => void;
  onLinkProject?: () => void;
}

const STAGE_LABEL: Record<ValidationStage, string> = {
  early: "Early stage",
  gathering: "Getting feedback",
  detecting: "Finding gaps",
  refining: "Refining the idea",
  validated: "Well tested",
};

const IdeaPulseCard = ({
  title,
  summary,
  status,
  validationStage,
  lastInteractionAt,
  onShare,
  onViewBlog,
  onTestChatbot,
  onLinkProject,
}: IdeaPulseCardProps) => (
  <section className="hero-card rounded-3xl border border-border p-5 sm:p-8">
    <div className="flex flex-wrap gap-1.5">
      <Tag tone="solid">{status.toLowerCase() === "published" ? "Live" : status.charAt(0).toUpperCase() + status.slice(1).toLowerCase()}</Tag>
      <Tag tone="blue">{STAGE_LABEL[validationStage]}</Tag>
    </div>
    <h1 className="mt-3 break-words text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{title}</h1>
    {summary && <p className="mt-2 max-w-3xl break-words text-base leading-relaxed text-muted-foreground">{summary}</p>}
    <p className="mt-2 text-[13px] text-muted-foreground">
      {lastInteractionAt ? `Last activity ${timeAgo(lastInteractionAt.toISOString())}` : "No activity yet"}
    </p>
    <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      <Button variant="secondary" onClick={onShare}>
        <Share2 aria-hidden="true" />
        Share
      </Button>
      <Button variant="secondary" onClick={onViewBlog}>
        <Eye aria-hidden="true" />
        View page
      </Button>
      <Button variant="secondary" onClick={onTestChatbot}>
        <Bot aria-hidden="true" />
        Test chatbot
      </Button>
      <Button variant="secondary" onClick={onLinkProject}>
        <Link2 aria-hidden="true" />
        Link a project
      </Button>
    </div>
  </section>
);

export default IdeaPulseCard;
