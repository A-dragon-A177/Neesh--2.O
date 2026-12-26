import { useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import apiClient from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

interface UserCase {
  id: string;
  type: string;
  step: number;
  status: string;
  evidence?: any;
  reason?: string | null;
  appeal_deadline_at?: string | null;
  appeal_reason?: string | null;
  appeal_decision?: string | null;
  created_at: string;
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
    const reason = (appealDrafts[caseId] || "").trim();
    if (reason.length < 10) {
      toast.error("Please explain your appeal in at least 10 characters.");
      return;
    }
    setSubmittingId(caseId);
    try {
      await apiClient.post(`/api/cases/${caseId}/appeal`, { reason });
      toast.success("Appeal submitted for admin review.");
      await loadCases();
    } catch (err: any) {
      toast.error(err?.message || "Could not submit appeal.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <Navbar />
      <main className="flex-1 pt-24 pb-16 px-4 sm:px-6 max-w-3xl mx-auto w-full space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-[#0E7C86]" /> My Cases &amp; Appeals
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review safety decisions, evidence, deadlines, and submit a 14-day appeal. Even suspended or banned accounts can access this page.
          </p>
        </div>

        {loading && (
          <div className="py-12 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#0E7C86] mx-auto" />
          </div>
        )}

        {!loading && error && (
          <div className="p-6 rounded-sm border border-rose-200 bg-rose-50 text-center space-y-3">
            <p className="text-sm text-rose-900">{error}</p>
            <Button variant="outline" size="sm" onClick={loadCases}>Try again</Button>
          </div>
        )}

        {!loading && !error && cases.length === 0 && (
          <div className="p-8 rounded-sm border border-slate-200 bg-slate-50 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
            <p className="font-bold text-slate-900">No active or past cases</p>
            <p className="text-xs text-slate-600">Your account is in good standing.</p>
          </div>
        )}

        <div className="space-y-4">
          {cases.map((c) => {
            const canAppeal =
              c.status === "APPLIED" &&
              (!c.appeal_deadline_at || new Date(c.appeal_deadline_at).getTime() > Date.now());
            return (
              <div key={c.id} className="p-5 rounded-sm border border-slate-200 bg-white space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span className="font-extrabold text-sm text-slate-950">
                      Case #{c.id.slice(0, 8)} · Step {c.step} ({c.type})
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-800">
                    {c.status}
                  </span>
                </div>

                {c.reason && (
                  <p className="text-sm text-slate-700">
                    <strong>Reason:</strong> {c.reason}
                  </p>
                )}

                {c.evidence && (
                  <div className="text-xs bg-slate-50 border border-slate-200 rounded-sm p-3 text-slate-700 whitespace-pre-wrap">
                    <strong>Evidence:</strong>{" "}
                    {typeof c.evidence === "string" ? c.evidence : JSON.stringify(c.evidence, null, 2)}
                  </div>
                )}

                <div className="text-xs text-slate-500 flex flex-wrap gap-4">
                  <span>Opened: {new Date(c.created_at).toLocaleDateString()}</span>
                  {c.appeal_deadline_at && (
                    <span>Appeal deadline: {new Date(c.appeal_deadline_at).toLocaleDateString()}</span>
                  )}
                </div>

                {c.appeal_decision && (
                  <p className="text-xs font-semibold text-[#0E7C86]">
                    Appeal decision: {c.appeal_decision}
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
