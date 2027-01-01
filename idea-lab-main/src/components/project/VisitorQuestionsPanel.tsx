import { useEffect, useState } from "react";
import apiClient from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, CardSkeletons, ChoiceTick, Notice, Tag, choiceClass } from "@/components/feed/FeedParts";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/timeAgo";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export interface VisitorQuestionRow {
  id: string;
  project_id: string;
  visitor_name: string | null;
  question: string;
  answer: string | null;
  status: string;
  added_to_kb: boolean;
  created_at: string;
  answered_at: string | null;
}

export function VisitorQuestionsPanel({ projectId }: { projectId: string }) {
  const [questions, setQuestions] = useState<VisitorQuestionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [addToKbMap, setAddToKbMap] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ questions: VisitorQuestionRow[] }>(
        `/api/projects/${projectId}/visitor-questions`
      );
      setQuestions(Array.isArray(res?.questions) ? res.questions : []);
    } catch (err: any) {
      setError("Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) load();
  }, [projectId]);

  const handleReply = async (qId: string) => {
    const answer = (drafts[qId] || "").trim();
    if (answer.length < 2) {
      toast.error("Please enter a reply (at least 2 characters).");
      return;
    }
    setSavingId(qId);
    try {
      const res = await apiClient.post<{ addedToKb?: boolean }>(
        `/api/projects/${projectId}/visitor-questions/${qId}/reply`,
        {
          answer,
          addToKb: Boolean(addToKbMap[qId]),
        }
      );
      toast.success(
        res?.addedToKb
          ? "Reply sent. Your chatbot now knows this answer."
          : "Reply sent"
      );
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Could not send your reply.");
    } finally {
      setSavingId(null);
    }
  };

  if (loading) return <CardSkeletons label="Loading questions" />;

  if (error) {
    return (
      <Notice role="alert" title="Could not load questions" text={error}>
        <Button onClick={load}>Try again</Button>
      </Notice>
    );
  }

  if (questions.length === 0) {
    return <Notice title="No questions yet" text="When the chatbot cannot answer someone, they can send the question to you. It shows up here." />;
  }

  return (
    <ul className="max-w-3xl space-y-3">
      {questions.map((q) => (
        <li key={q.id} className="rounded-3xl border border-border bg-card shadow-sm p-5">
          <div className="flex items-start gap-3">
            <Avatar name={q.visitor_name || "Visitor"} />
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold">{q.visitor_name || "Visitor"}</p>
              <p className="text-[13px] text-muted-foreground">{timeAgo(q.created_at)}</p>
            </div>
            <Tag tone={q.answer ? "blue" : "lime"}>{q.answer ? "Answered" : "Needs a reply"}</Tag>
          </div>
          <p className="mt-3 break-words text-lg font-bold leading-snug tracking-tight">{q.question}</p>

          {q.answer ? (
            <div className="mt-3 rounded-2xl bg-tint p-4">
              <p className="text-[13px] font-semibold text-link">Your reply</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-base leading-relaxed">{q.answer}</p>
              {q.added_to_kb && <p className="mt-2 text-[13px] text-muted-foreground">Your chatbot now knows this answer.</p>}
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <label htmlFor={`reply-${q.id}`} className="sr-only">
                Your reply
              </label>
              <Textarea
                id={`reply-${q.id}`}
                rows={3}
                value={drafts[q.id] || ""}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                placeholder="Write your reply"
              />
              <label className={cn(choiceClass(Boolean(addToKbMap[q.id])), "flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-3")}>
                <span className="text-sm font-semibold">Teach this answer to my chatbot</span>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={Boolean(addToKbMap[q.id])}
                  onChange={(e) => setAddToKbMap((prev) => ({ ...prev, [q.id]: e.target.checked }))}
                />
                <ChoiceTick on={Boolean(addToKbMap[q.id])} />
              </label>
              <Button className="w-full sm:w-auto" disabled={savingId === q.id || !(drafts[q.id] || "").trim()} onClick={() => handleReply(q.id)}>
                {savingId === q.id && <Loader2 className="animate-spin" aria-hidden="true" />}
                {savingId === q.id ? "Sending" : "Send reply"}
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
