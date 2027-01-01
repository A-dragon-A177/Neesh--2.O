import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageCircleQuestion } from "lucide-react";
import { toast } from "sonner";
import apiClient from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CardSkeletons, Chip, ChipRow, Notice, SectionTitle, Stat, Tag } from "@/components/feed/FeedParts";
import { timeAgo } from "@/lib/timeAgo";

interface AskedQuestion {
  id: string;
  question: string;
  answer: string | null;
  status: "ANSWERED" | "NOT_ANSWERED" | "BUSY";
  founderAnswer: string | null;
  timesAsked: number;
  lastAskedAt: string;
}

interface AskedQuestions {
  questions: AskedQuestion[];
  totalAsked: number;
  answered: number;
  notAnswered: number;
}

type Filter = "all" | "open" | "answered";

const PAGE = 10;
const isOpen = (q: AskedQuestion) => q.status !== "ANSWERED" && !q.founderAnswer;

/** Everything visitors asked the Spotlight chatbot, with its answers. Only the founder sees this. */
export function ChatbotQuestions({ projectId }: { projectId: string }) {
  const [data, setData] = useState<AskedQuestions | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(PAGE);
  const [writingId, setWritingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await apiClient.get<AskedQuestions>(`/api/projects/${projectId}/chatbot-questions`);
      setData({
        questions: Array.isArray(res?.questions) ? res.questions : [],
        totalAsked: res?.totalAsked || 0,
        answered: res?.answered || 0,
        notAnswered: res?.notAnswered || 0,
      });
    } catch {
      setFailed(true);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (id: string) => {
    setSaving(true);
    try {
      const res = await apiClient.post<{ ready: boolean }>(`/api/projects/${projectId}/chatbot-questions/${id}/answer`, { answer: draft.trim() });
      if (res?.ready) toast.success("Saved. Your chatbot now knows this answer.");
      else toast.warning("Saved, but your chatbot could not learn it yet. Open your documents and try again there.");
      setWritingId(null);
      setDraft("");
      await load();
    } catch (err) {
      toast.error((err as Error)?.message || "Could not save your answer.");
    } finally {
      setSaving(false);
    }
  };

  const pick = (next: Filter) => {
    setFilter(next);
    setShown(PAGE);
  };

  let body;
  if (failed) {
    body = (
      <Notice role="alert" title="Could not load the questions" text="Check your connection and try again.">
        <Button onClick={load}>Try again</Button>
      </Notice>
    );
  } else if (!data) {
    body = <CardSkeletons count={2} label="Loading chatbot questions" />;
  } else if (data.questions.length === 0) {
    body = <Notice title="No chatbot questions yet" text="When visitors ask your chatbot something, the question and its answer show up here." />;
  } else {
    const list = data.questions.filter((q) => filter === "all" || (filter === "open") === isOpen(q));
    body = (
      <div className="space-y-3">
        <dl className="grid grid-cols-3 gap-2">
          <Stat value={data.totalAsked} label="Times asked" className="bg-card" />
          <Stat value={data.answered} label="Answered" className="bg-card" />
          <Stat value={data.notAnswered} label="Not answered" className="bg-card" />
        </dl>
        <ChipRow label="Show">
          <Chip tone="blue" selected={filter === "all"} onClick={() => pick("all")}>All ({data.questions.length})</Chip>
          <Chip tone="blue" selected={filter === "open"} onClick={() => pick("open")}>Not answered ({data.notAnswered})</Chip>
          <Chip tone="blue" selected={filter === "answered"} onClick={() => pick("answered")}>Answered ({data.answered})</Chip>
        </ChipRow>

        {list.length === 0 && (
          <p className="rounded-3xl border border-border bg-card p-6 text-base text-muted-foreground shadow-sm">
            {filter === "open" ? "Every question has an answer." : "Nothing here yet."}
          </p>
        )}

        <ul className="grid gap-3 lg:grid-cols-2">
          {list.slice(0, shown).map((q) => {
            const open = isOpen(q);
            const reply = q.founderAnswer || q.answer;
            return (
              <li key={q.id} className="rounded-3xl border border-border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag tone={open ? "lime" : "blue"}>{open ? "Not answered" : "Answered"}</Tag>
                  {q.timesAsked > 1 && <Tag>Asked {q.timesAsked} times</Tag>}
                  <span className="text-[13px] text-muted-foreground">{timeAgo(q.lastAskedAt)}</span>
                </div>
                <p className="mt-3 break-words text-lg font-bold leading-snug tracking-tight">{q.question}</p>

                {reply && (
                  <div className="mt-3 rounded-2xl bg-tint p-4">
                    <p className="text-[13px] font-semibold text-link">{q.founderAnswer ? "Your answer" : "What your chatbot said"}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-base leading-relaxed">{reply}</p>
                  </div>
                )}

                {open && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {q.status === "BUSY" ? "The AI was busy, so the visitor got no full answer." : "Your page and documents do not cover this yet."}
                  </p>
                )}

                {open && writingId !== q.id && (
                  <Button
                    variant="secondary"
                    className="mt-3 w-full sm:w-auto"
                    onClick={() => {
                      setWritingId(q.id);
                      setDraft("");
                    }}
                  >
                    Teach my chatbot
                  </Button>
                )}

                {writingId === q.id && (
                  <div className="mt-3 space-y-3">
                    <label htmlFor={`teach-${q.id}`} className="text-sm font-semibold">
                      Your answer
                    </label>
                    <Textarea id={`teach-${q.id}`} rows={3} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write what your chatbot should say" />
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={saving || draft.trim().length < 2} onClick={() => save(q.id)}>
                        {saving && <Loader2 className="animate-spin" aria-hidden="true" />}
                        {saving ? "Saving" : "Save answer"}
                      </Button>
                      <Button variant="secondary" disabled={saving} onClick={() => setWritingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {list.length > shown && (
          <Button variant="secondary" className="w-full" onClick={() => setShown((n) => n + PAGE)}>
            Show more
          </Button>
        )}
      </div>
    );
  }

  return (
    <section aria-labelledby="chatbot-questions">
      <SectionTitle icon={MessageCircleQuestion} id="chatbot-questions" className="mb-3">
        What visitors asked <span className="text-link">your chatbot</span>
      </SectionTitle>
      {body}
    </section>
  );
}
