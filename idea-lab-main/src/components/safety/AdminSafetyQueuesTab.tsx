import { useEffect, useState } from "react";
import apiClient from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

interface SafetyQueues {
  abuseCases: any[];
  appeals: any[];
  complaints: any[];
  payoutReviews: any[];
  identityMatches: any[];
  refundFailures: any[];
  reports: any[];
}

export function AdminSafetyQueuesTab() {
  const [queues, setQueues] = useState<SafetyQueues | null>(null);
  const [loading, setLoading] = useState(true);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<SafetyQueues>("/api/admin/safety-queues");
      setQueues(data);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load safety queues");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const decideReport = async (id: string, status: "RESOLVED" | "DISMISSED") => {
    const reason = (reasons[id] || "").trim();
    if (reason.length < 5) {
      toast.error("Please enter a reason (5+ characters) first.");
      return;
    }
    if (!window.confirm(`Confirm marking report as ${status}?`)) return;
    setBusyId(id);
    try {
      await apiClient.post(`/api/admin/reports/${id}/decide`, { status, reason });
      toast.success(`Report ${status.toLowerCase()}.`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update report.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0E7C86] mx-auto" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Abuse Cases", count: queues?.abuseCases.length || 0 },
          { label: "Appeals", count: queues?.appeals.length || 0 },
          { label: "Complaints", count: queues?.complaints.length || 0 },
          { label: "Payout Reviews", count: queues?.payoutReviews.length || 0 },
          { label: "Identity Matches", count: queues?.identityMatches.length || 0 },
          { label: "Failed Refunds", count: queues?.refundFailures.length || 0 },
          { label: "User Reports", count: queues?.reports.length || 0 },
        ].map((q) => (
          <div key={q.label} className="p-3 rounded-sm border border-slate-200 bg-white">
            <div className="text-[11px] uppercase font-bold text-slate-500">{q.label}</div>
            <div className="text-xl font-black text-slate-950">{q.count}</div>
          </div>
        ))}
      </div>

      <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#0E7C86]" /> Content Reports Queue
          </h3>
          <Button variant="outline" size="sm" onClick={load}>Refresh</Button>
        </div>

        {(queues?.reports || []).length === 0 ? (
          <p className="text-xs text-slate-500">No reports in queue.</p>
        ) : (
          <div className="space-y-3">
            {(queues?.reports || []).map((r: any) => (
              <div key={r.id} className="p-3 rounded-sm border border-slate-200 bg-slate-50 space-y-2 text-xs">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold">{r.target_type} · {r.target_id}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 font-bold">{r.status}</span>
                </div>
                <p className="text-slate-700">{r.reason}</p>
                {r.status === "OPEN" && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={reasons[r.id] || ""}
                      onChange={(e) => setReasons((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      placeholder="Required decision reason..."
                      className="h-8 text-xs"
                    />
                    <Button size="sm" disabled={busyId === r.id} onClick={() => decideReport(r.id, "RESOLVED")}>
                      Resolve
                    </Button>
                    <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => decideReport(r.id, "DISMISSED")}>
                      Dismiss
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
