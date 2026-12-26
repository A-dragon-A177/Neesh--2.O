import { useEffect, useState } from "react";
import { getAdminSafetyQueues, postAdminSafetyAction } from "@/lib/adminApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, ShieldAlert, RotateCcw } from "lucide-react";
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
      const data = await getAdminSafetyQueues<SafetyQueues>();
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

  const runAction = async (key: string, label: string, url: string, body: Record<string, any>) => {
    const reason = (reasons[key] || "").trim();
    if (reason.length < 5) {
      toast.error("Please enter a reason (5+ characters) first.");
      return;
    }
    if (!window.confirm(`Confirm: ${label}?`)) return;
    setBusyId(key);
    try {
      await postAdminSafetyAction(url, { ...body, reason, note: reason });
      toast.success(`${label} completed.`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || `Failed to complete ${label}.`);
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
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#0E7C86]" /> Safety &amp; Moderation Queues
        </h3>
        <Button variant="outline" size="sm" onClick={load}>Refresh</Button>
      </div>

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

      {/* Content Reports Queue */}
      <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-3">
        <h4 className="font-bold text-sm">Content Reports ({queues?.reports.length || 0})</h4>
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

                {Array.isArray(r.chatContext) && r.chatContext.length > 0 && (
                  <div className="p-2 rounded bg-white border border-slate-200 space-y-1">
                    <div className="font-bold text-[11px] text-slate-500">Chat context (±2 messages):</div>
                    {r.chatContext.map((m: any) => (
                      <div
                        key={m.id}
                        className={`px-2 py-1 rounded ${m.isReported ? "bg-rose-50 border border-rose-200 font-semibold" : "bg-slate-50"}`}
                      >
                        <span className="text-slate-500 mr-1.5">{new Date(m.createdAt).toLocaleTimeString()}:</span>
                        <span>{m.body}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={reasons[`rep_${r.id}`] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [`rep_${r.id}`]: e.target.value }))}
                    placeholder="Required decision reason..."
                    className="h-8 text-xs"
                  />
                  {r.status === "OPEN" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busyId === `rep_${r.id}`}
                        onClick={() => runAction(`rep_${r.id}`, "Uphold & hide content", `/api/admin/reports/${r.id}/decide`, { status: "RESOLVED" })}
                      >
                        Uphold &amp; Hide
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === `rep_${r.id}`}
                        onClick={() => runAction(`rep_${r.id}`, "Dismiss report", `/api/admin/reports/${r.id}/decide`, { status: "DISMISSED" })}
                      >
                        Dismiss
                      </Button>
                    </>
                  )}
                  {r.status === "RESOLVED" && !r.restored_at && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === `rep_${r.id}`}
                      onClick={() => runAction(`rep_${r.id}`, "Restore hidden content", `/api/admin/reports/${r.id}/restore`, {})}
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1" /> Restore
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Abuse Cases Queue */}
      <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-3">
        <h4 className="font-bold text-sm">Abuse Cases ({queues?.abuseCases.length || 0})</h4>
        {(queues?.abuseCases || []).length === 0 ? (
          <p className="text-xs text-slate-500">No abuse cases.</p>
        ) : (
          <div className="space-y-2">
            {(queues?.abuseCases || []).map((c: any) => (
              <div key={c.id} className="p-3 rounded-sm border border-slate-200 bg-slate-50 space-y-2 text-xs">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold">Case #{String(c.id).slice(0, 8)} · Step {c.step} · {c.type}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 font-bold">{c.status}</span>
                </div>
                {c.status === "OPEN" && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      value={reasons[`case_${c.id}`] || ""}
                      onChange={(e) => setReasons((prev) => ({ ...prev, [`case_${c.id}`]: e.target.value }))}
                      placeholder="Required decision reason..."
                      className="h-8 text-xs"
                    />
                    <Button
                      size="sm"
                      disabled={busyId === `case_${c.id}`}
                      onClick={() => runAction(`case_${c.id}`, "Apply abuse case decision", `/api/admin/abuse-cases/${c.id}/decide`, {})}
                    >
                      Apply Decision
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Appeals Queue */}
      <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-3">
        <h4 className="font-bold text-sm">Appeals ({queues?.appeals.length || 0})</h4>
        {(queues?.appeals || []).length === 0 ? (
          <p className="text-xs text-slate-500">No pending appeals.</p>
        ) : (
          <div className="space-y-2">
            {(queues?.appeals || []).map((a: any) => (
              <div key={a.id} className="p-3 rounded-sm border border-slate-200 bg-slate-50 space-y-2 text-xs">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold">Appeal #{String(a.id).slice(0, 8)} · Step {a.step} ({a.type})</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">{a.status}</span>
                </div>
                {a.appeal_text && <p className="text-slate-700">“{a.appeal_text}”</p>}
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={reasons[`app_${a.id}`] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [`app_${a.id}`]: e.target.value }))}
                    placeholder="Required appeal decision reason..."
                    className="h-8 text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={busyId === `app_${a.id}`}
                    onClick={() => runAction(`app_${a.id}`, "Reverse penalty", `/api/admin/abuse-cases/${a.id}/appeal-decide`, { decision: "REVERSE" })}
                  >
                    Reverse
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === `app_${a.id}`}
                    onClick={() => runAction(`app_${a.id}`, "Uphold penalty", `/api/admin/abuse-cases/${a.id}/appeal-decide`, { decision: "UPHOLD" })}
                  >
                    Uphold
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payout Name Reviews */}
      <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-3">
        <h4 className="font-bold text-sm">Payout Name Reviews ({queues?.payoutReviews.length || 0})</h4>
        {(queues?.payoutReviews || []).length === 0 ? (
          <p className="text-xs text-slate-500">No pending payout reviews.</p>
        ) : (
          <div className="space-y-2">
            {(queues?.payoutReviews || []).map((p: any) => (
              <div key={p.explorer_id} className="p-3 rounded-sm border border-slate-200 bg-slate-50 space-y-2 text-xs">
                <div className="font-bold">Explorer {p.explorer_id} · {p.payout_name_review_status}</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={reasons[`pay_${p.explorer_id}`] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [`pay_${p.explorer_id}`]: e.target.value }))}
                    placeholder="Required review reason..."
                    className="h-8 text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={busyId === `pay_${p.explorer_id}`}
                    onClick={() => runAction(`pay_${p.explorer_id}`, "Approve payout name", `/api/admin/payout-reviews/${p.explorer_id}/decide`, { approve: true })}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === `pay_${p.explorer_id}`}
                    onClick={() => runAction(`pay_${p.explorer_id}`, "Reject payout name", `/api/admin/payout-reviews/${p.explorer_id}/decide`, { approve: false })}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Complaints, Identity Matches, Failed Refunds (K2d: working actions with reason + confirm) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-2 text-xs">
          <h4 className="font-bold text-sm">Complaints ({queues?.complaints.length || 0})</h4>
          {(queues?.complaints || []).length === 0 ? (
            <p className="text-slate-500">None.</p>
          ) : (
            (queues?.complaints || []).map((c: any) => (
              <div key={c.id} className="p-2 rounded bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold">{c.decision || "PENDING"}</div>
                <p className="text-slate-600">{c.summary || c.note || c.id}</p>
                {(!c.decision || c.decision === "PENDING") && (
                  <div className="space-y-1.5">
                    <Input
                      value={reasons[`cmp_${c.id}`] || ""}
                      onChange={(e) => setReasons((prev) => ({ ...prev, [`cmp_${c.id}`]: e.target.value }))}
                      placeholder="Decision reason (5+ chars)..."
                      className="h-7 text-[11px]"
                    />
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        className="h-7 text-[11px]"
                        disabled={busyId === `cmp_${c.id}`}
                        onClick={() => runAction(`cmp_${c.id}`, "Uphold complaint", `/api/admin/complaints`, {
                          founderId: c.founder_id,
                          explorerId: c.explorer_id,
                          huddleId: c.huddle_id,
                          summary: c.summary || "Complaint reviewed",
                          decision: "UPHELD",
                        })}
                      >
                        Uphold
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        disabled={busyId === `cmp_${c.id}`}
                        onClick={() => runAction(`cmp_${c.id}`, "Dismiss complaint", `/api/admin/complaints`, {
                          founderId: c.founder_id,
                          explorerId: c.explorer_id,
                          huddleId: c.huddle_id,
                          summary: c.summary || "Complaint reviewed",
                          decision: "DISMISSED",
                        })}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-2 text-xs">
          <h4 className="font-bold text-sm">Identity Matches ({queues?.identityMatches.length || 0})</h4>
          {(queues?.identityMatches || []).length === 0 ? (
            <p className="text-slate-500">None.</p>
          ) : (
            (queues?.identityMatches || []).map((m: any) => (
              <div key={m.id} className="p-2 rounded bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold">{m.status || "OPEN"}</div>
                <p className="text-slate-600">{m.match_type || m.reason || m.id}</p>
                <div className="space-y-1.5">
                  <Input
                    value={reasons[`idm_${m.id}`] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [`idm_${m.id}`]: e.target.value }))}
                    placeholder="Decision reason (5+ chars)..."
                    className="h-7 text-[11px]"
                  />
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={busyId === `idm_${m.id}`}
                      onClick={() => runAction(`idm_${m.id}`, "Approve identity match", `/api/admin/safety-queues/identity/${m.id}/decide`, { status: "CLEARED" })}
                    >
                      Clear
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      disabled={busyId === `idm_${m.id}`}
                      onClick={() => runAction(`idm_${m.id}`, "Flag identity match", `/api/admin/safety-queues/identity/${m.id}/decide`, { status: "CONFIRMED" })}
                    >
                      Confirm Fraud
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="p-4 rounded-sm border border-slate-200 bg-white space-y-2 text-xs">
          <h4 className="font-bold text-sm">Failed Refunds ({queues?.refundFailures.length || 0})</h4>
          {(queues?.refundFailures || []).length === 0 ? (
            <p className="text-slate-500">None.</p>
          ) : (
            (queues?.refundFailures || []).map((f: any) => (
              <div key={f.id} className="p-2 rounded bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold">Huddle {String(f.huddle_id || f.id).slice(0, 8)} · {f.status}</div>
                <p className="text-rose-700">{f.last_error || "Pending retry"}</p>
                <div className="space-y-1.5">
                  <Input
                    value={reasons[`ref_${f.id}`] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [`ref_${f.id}`]: e.target.value }))}
                    placeholder="Retry reason (5+ chars)..."
                    className="h-7 text-[11px]"
                  />
                  <Button
                    size="sm"
                    className="h-7 text-[11px]"
                    disabled={busyId === `ref_${f.id}`}
                    onClick={() => runAction(`ref_${f.id}`, "Retry refund now", `/api/admin/safety-queues/refunds/${f.huddle_id || f.id}/retry`, {})}
                  >
                    Retry Refund
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
