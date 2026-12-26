import { useEffect, useState } from "react";
import apiClient from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, MessageSquare, CheckCircle2, BookOpen } from "lucide-react";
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
      setError(err?.message || "Failed to load visitor questions.");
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
          ? "Reply sent and added to your knowledge base."
          : "Reply sent to the visitor."
      );
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Failed to send reply.");
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-10 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0E7C86] mx-auto" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 rounded-sm border border-rose-200 bg-rose-50 text-center space-y-2 text-xs">
        <p className="text-rose-900">{error}</p>
        <Button variant="outline" size="sm" onClick={load}>Try again</Button>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="p-8 rounded-sm border border-slate-200 bg-slate-50 text-center space-y-1.5 text-xs">
        <MessageSquare className="w-6 h-6 text-slate-400 mx-auto" />
        <p className="font-bold text-slate-800">No visitor questions yet</p>
        <p className="text-slate-500">
          When visitors click &ldquo;Send to founder&rdquo; on an unanswered chatbot question, it appears here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {questions.map((q) => (
        <div key={q.id} className="p-4 rounded-sm border border-slate-200 bg-white space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-slate-900">
              {q.visitor_name || "Spotlight Visitor"}
            </span>
            <div className="flex items-center gap-2">
              {q.added_to_kb && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                  <BookOpen className="w-3 h-3" /> In KB
                </span>
              )}
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                {q.status}
              </span>
            </div>
          </div>

          <p className="text-sm text-slate-800 font-medium">{q.question}</p>
          <p className="text-[11px] text-slate-400">
            Asked {new Date(q.created_at).toLocaleString()}
          </p>

          {q.answer ? (
            <div className="p-3 rounded-sm bg-[#85CED1]/10 border border-[#85CED1]/40 text-slate-800 space-y-1">
              <div className="flex items-center gap-1 text-[11px] font-bold text-[#0E7C86]">
                <CheckCircle2 className="w-3.5 h-3.5" /> Your reply
              </div>
              <p className="whitespace-pre-wrap">{q.answer}</p>
            </div>
          ) : (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <Textarea
                rows={3}
                value={drafts[q.id] || ""}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                placeholder="Write your reply to this visitor..."
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(addToKbMap[q.id])}
                    onChange={(e) => setAddToKbMap((prev) => ({ ...prev, [q.id]: e.target.checked }))}
                  />
                  Add to knowledge base
                </label>
                <Button
                  size="sm"
                  disabled={savingId === q.id}
                  onClick={() => handleReply(q.id)}
                >
                  {savingId === q.id ? "Sending..." : "Send Reply"}
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
