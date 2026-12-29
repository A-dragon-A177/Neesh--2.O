import { useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import apiClient from "@/lib/api";
import { PageHero } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

interface UserCase {
  id: string;
  type: string;
  step: number;
  status: string;
  evidence?: unknown;
  decision_note?: string | null;
  appeal_deadline?: string | null;
  appeal_text?: string | null;
  appeal_decision_note?: string | null;
  created_at: string;
}

function formatEvidencePlainText(evidence: unknown): string {
  if (!evidence) return "";
  if (typeof evidence === "string") return evidence.trim();
  if (Array.isArray(evidence)) {
    return evidence.map((item) => formatEvidencePlainText(item)).filter(Boolean).join("; ");
  }
  if (typeof evidence === "object") {
    const entries = Object.entries(evidence as Record<string, unknown>).filter(
      ([, v]) => v !== null && v !== undefined && v !== ""
    );
    if (entries.length === 0) return "";
    return entries
      .map(([k, v]) => {
        const label = k.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
        const val = typeof v === "object" ? formatEvidencePlainText(v) : String(v);
        return `${label}: ${val}`;
      })
      .join("\n");
  }
  return String(evidence);
}

export default function MyCasesPage() {
  const [cases, setCases] = useState<UserCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appealDrafts, setAppealDrafts] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadCases = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ cases: UserCase[] }>("/api/cases");
      setCases(Array.isArray(res?.cases) ? res.cases : []);
    } catch (err: any) {
      setError(err?.message || "Failed to load your cases.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = "My Safety Cases & Appeals | Neesh";
    loadCases();
  }, []);

  const handleAppeal = async (caseId: string) => {
    const appealText = (appealDrafts[caseId] || "").trim();
    if (appealText.length < 10) {
      toast.error("Please explain your appeal in at least 10 characters.");
      return;
    }
    setSubmittingId(caseId);
    try {
      await apiClient.post(`/api/cases/${caseId}/appeal`, { appealText });
      toast.success("Sent. A person will read it.");
      await loadCases();
    } catch (err: any) {
      toast.error(err?.message || "Could not submit appeal.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Navbar />
      <main className="flex-1 pt-6 pb-16 px-4 sm:px-6 max-w-3xl mx-auto w-full space-y-6">
        <PageHero
          icon={ShieldAlert}
          label="Safety"
          title="My Cases and"
          accent="Appeals"
          text="See decisions about your account, why they were made, and appeal within 14 days. This page stays open even if your account is paused."
        />

        {loading && (
          <div className="py-12 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-link mx-auto" />
          </div>
        )}

        {!loading && error && (
          <div className="p-6 rounded-2xl border border-destructive/30 bg-destructive/5 text-center space-y-3">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" onClick={loadCases}>Try again</Button>
          </div>
        )}

        {!loading && !error && cases.length === 0 && (
          <div className="p-8 rounded-2xl border border-border bg-muted/50 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-icon mx-auto" />
            <p className="font-bold text-foreground">No active or past cases</p>
            <p className="text-sm text-muted-foreground">There is nothing to sort out.</p>
          </div>
        )}

        <div className="space-y-4">
          {cases.map((c) => {
            const canAppeal =
              c.status === "APPLIED" &&
              (!c.appeal_deadline || new Date(c.appeal_deadline).getTime() > Date.now());
            const evidenceText = formatEvidencePlainText(c.evidence);
            return (
              <div key={c.id} className="p-5 sm:p-6 rounded-3xl border border-border bg-card space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-icon" />
                    <span className="font-extrabold text-sm text-foreground">
                      Case #{c.id.slice(0, 8)}, step {c.step} ({c.type})
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-sm font-bold bg-muted text-foreground">
                    {c.status}
                  </span>
                </div>

                {c.decision_note && (
                  <p className="text-sm text-foreground/80">
                    <strong>Decision note:</strong> {c.decision_note}
                  </p>
                )}

                {evidenceText && (
                  <div className="text-sm bg-muted/50 border border-border rounded-2xl p-3 text-foreground/80 whitespace-pre-wrap">
                    <strong>Evidence:</strong>{"\n"}
                    {evidenceText}
                  </div>
                )}

                <div className="text-sm text-muted-foreground flex flex-wrap gap-4">
                  <span>Opened: {new Date(c.created_at).toLocaleDateString()}</span>
                  {c.appeal_deadline && (
                    <span>Appeal deadline: {new Date(c.appeal_deadline).toLocaleDateString()}</span>
                  )}
                </div>

                {c.appeal_text && (
                  <p className="text-sm text-muted-foreground bg-muted/50 border border-border rounded-2xl p-2.5">
                    <strong>Your appeal:</strong> {c.appeal_text}
                  </p>
                )}

                {c.appeal_decision_note && (
                  <p className="text-sm font-semibold text-link">
                    Appeal decision: {c.appeal_decision_note}
                  </p>
                )}

                {canAppeal && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <Textarea
                      value={appealDrafts[c.id] || ""}
                      onChange={(e) => setAppealDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      placeholder="Explain why you are appealing this decision (min 10 characters)..."
                      rows={3}
                    />
                    <Button
                      size="sm"
                      disabled={submittingId === c.id}
                      onClick={() => handleAppeal(c.id)}
                    >
                      {submittingId === c.id ? "Submitting..." : "Submit 14-day Appeal"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
      <FooterSection />
    </div>
  );
}
