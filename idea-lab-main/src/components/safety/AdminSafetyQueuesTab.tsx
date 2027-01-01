import { useEffect, useState, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/auth/AuthParts";
import { CardSkeletons, Chip, ChipRow, Notice, SectionTitle, Tag } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getAdminSafetyQueues, postAdminSafetyAction } from "@/lib/adminApi";
import { cn } from "@/lib/utils";

const caseCard = "rounded-3xl border border-border bg-card p-5 shadow-sm";

/** "RATING_THREAT" becomes "Rating threat". */
const words = (code: unknown) => {
  const text = String(code || "").toLowerCase().replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function CaseHead({ title, status }: { title: string; status?: string | null }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <h3 className="min-w-0 break-words font-extrabold">{title}</h3>
      {status && <Tag tone={["OPEN", "PENDING", "APPEALED"].includes(status) ? "blue" : "grey"}>{words(status)}</Tag>}
    </div>
  );
}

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
  const [open, setOpen] = useState("reports");
  const [confirm, setConfirm] = useState<{ key: string; label: string; url: string; body: Record<string, any> } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await getAdminSafetyQueues<SafetyQueues>();
      setQueues(data);
    } catch (err: any) {
      toast.error(err?.message || "We could not load the safety cases.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const askFirst = (key: string, label: string, url: string, body: Record<string, any>) => {
    if ((reasons[key] || "").trim().length < 5) {
      toast.error("Write your reason first, in at least 5 letters.");
      return;
    }
    setConfirm({ key, label, url, body });
  };

  const runAction = async (key: string, label: string, url: string, body: Record<string, any>) => {
    const reason = (reasons[key] || "").trim();
    setBusyId(key);
    try {
      await postAdminSafetyAction(url, { ...body, reason, note: reason });
      toast.success("Decision saved.");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "We could not save your decision.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <CardSkeletons count={3} label="Loading safety cases" />;

  /** Reason box and buttons that every case has. */
  const decide = (key: string, actions: { text: string; label: string; url: string; body?: Record<string, any> }[]) => (
    <div className="mt-4">
      <Field label="Your reason" value={reasons[key] || ""} onChange={(e) => setReasons((prev) => ({ ...prev, [key]: e.target.value }))} />
      <div className="mt-4 flex flex-wrap gap-3">
        {actions.map((a, i) => (
          <Button key={a.text} variant={i === 0 ? "default" : "outline"} disabled={busyId === key} onClick={() => askFirst(key, a.label, a.url, a.body || {})}>
            {a.text}
          </Button>
        ))}
      </div>
    </div>
  );

  const complaintBody = (c: any, decision: string) => ({
    founderId: c.founder_id,
    explorerId: c.explorer_id,
    huddleId: c.huddle_id,
    summary: c.summary || "Complaint reviewed",
    decision,
  });

  const groups: { id: string; title: string; rows: any[]; row: (x: any) => ReactNode }[] = [
    {
      id: "reports",
      title: "Reports",
      rows: queues?.reports || [],
      row: (r) => (
        <li key={r.id} className={caseCard}>
          <CaseHead title={`${words(r.target_type)} ${String(r.target_id).slice(0, 8)}`} status={r.status} />
          <p className="mt-2 break-words text-[15px]">{r.reason}</p>
          {Array.isArray(r.chatContext) && r.chatContext.length > 0 && (
            <ul aria-label="Messages around the reported one" className="mt-3 space-y-2 text-[15px]">
              {r.chatContext.map((m: any) => (
                <li key={m.id} className={cn("break-words rounded-xl border border-border px-3 py-2", m.isReported && "border-destructive bg-destructive/5 font-bold")}>
                  <span className="mr-2 text-sm font-normal text-muted-foreground">{new Date(m.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
                  {m.body}
                </li>
              ))}
            </ul>
          )}
          {r.status === "OPEN" &&
            decide(`rep_${r.id}`, [
              { text: "Hide it", label: "Hide what was reported", url: `/api/admin/reports/${r.id}/decide`, body: { status: "RESOLVED" } },
              { text: "Leave it", label: "Close the report", url: `/api/admin/reports/${r.id}/decide`, body: { status: "DISMISSED" } },
            ])}
          {r.status === "RESOLVED" && !r.restored_at && decide(`rep_${r.id}`, [{ text: "Show it again", label: "Show the hidden post again", url: `/api/admin/reports/${r.id}/restore` }])}
        </li>
      ),
    },
    {
      id: "cases",
      title: "Abuse cases",
      rows: queues?.abuseCases || [],
      row: (c) => (
        <li key={c.id} className={caseCard}>
          <CaseHead title={`Case ${String(c.id).slice(0, 8)}, step ${c.step}: ${words(c.type)}`} status={c.status} />
          {c.status === "OPEN" && decide(`case_${c.id}`, [{ text: "Apply this step", label: `Apply step ${c.step} to this person`, url: `/api/admin/abuse-cases/${c.id}/decide` }])}
        </li>
      ),
    },
    {
      id: "appeals",
      title: "Appeals",
      rows: queues?.appeals || [],
      row: (a) => (
        <li key={a.id} className={caseCard}>
          <CaseHead title={`Case ${String(a.id).slice(0, 8)}, step ${a.step}: ${words(a.type)}`} status={a.status} />
          {a.appeal_text && <p className="mt-2 break-words text-[15px]">{a.appeal_text}</p>}
          {decide(`app_${a.id}`, [
            { text: "Take the penalty back", label: "Take the penalty back", url: `/api/admin/abuse-cases/${a.id}/appeal-decide`, body: { decision: "REVERSE" } },
            { text: "Keep the penalty", label: "Keep the penalty", url: `/api/admin/abuse-cases/${a.id}/appeal-decide`, body: { decision: "UPHOLD" } },
          ])}
        </li>
      ),
    },
    {
      id: "complaints",
      title: "Complaints",
      rows: queues?.complaints || [],
      row: (c) => (
        <li key={c.id} className={caseCard}>
          <CaseHead title={`Complaint ${String(c.id).slice(0, 8)}`} status={c.decision || "PENDING"} />
          <p className="mt-2 break-words text-[15px]">{c.summary || c.note || "Nothing written"}</p>
          {(!c.decision || c.decision === "PENDING") &&
            decide(`cmp_${c.id}`, [
              { text: "It is true", label: "Accept the complaint", url: "/api/admin/complaints", body: complaintBody(c, "UPHELD") },
              { text: "It is not true", label: "Close the complaint", url: "/api/admin/complaints", body: complaintBody(c, "DISMISSED") },
            ])}
        </li>
      ),
    },
    {
      id: "payouts",
      title: "Names on payouts",
      rows: queues?.payoutReviews || [],
      row: (p) => (
        <li key={p.explorer_id} className={caseCard}>
          <CaseHead title={`Explorer ${String(p.explorer_id).slice(0, 8)}`} status={p.payout_name_review_status} />
          {decide(`pay_${p.explorer_id}`, [
            { text: "The name is fine", label: "Approve the payout name", url: `/api/admin/payout-reviews/${p.explorer_id}/decide`, body: { approve: true } },
            { text: "Reject the name", label: "Reject the payout name", url: `/api/admin/payout-reviews/${p.explorer_id}/decide`, body: { approve: false } },
          ])}
        </li>
      ),
    },
    {
      id: "identity",
      title: "Same person?",
      rows: queues?.identityMatches || [],
      row: (m) => (
        <li key={m.id} className={caseCard}>
          <CaseHead title={words(m.match_type || m.reason || String(m.id).slice(0, 8))} status={m.status || "OPEN"} />
          {decide(`idm_${m.id}`, [
            { text: "Different people", label: "Mark as different people", url: `/api/admin/safety-queues/identity/${m.id}/decide`, body: { status: "CLEARED" } },
            { text: "Same person", label: "Mark as the same person", url: `/api/admin/safety-queues/identity/${m.id}/decide`, body: { status: "CONFIRMED" } },
          ])}
        </li>
      ),
    },
    {
      id: "refunds",
      title: "Failed refunds",
      rows: queues?.refundFailures || [],
      row: (f) => (
        <li key={f.id} className={caseCard}>
          <CaseHead title={`Huddle ${String(f.huddle_id || f.id).slice(0, 8)}`} status={f.status} />
          <p className="mt-2 break-words text-[15px]">{f.last_error || "We will try again."}</p>
          {decide(`ref_${f.id}`, [{ text: "Try the refund now", label: "Try the refund now", url: `/api/admin/safety-queues/refunds/${f.huddle_id || f.id}/retry` }])}
        </li>
      ),
    },
  ];
  const current = groups.find((g) => g.id === open) || groups[0];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <SectionTitle icon={ShieldAlert}>Safety</SectionTitle>
        <Button variant="outline" onClick={load}>
          Reload
        </Button>
      </div>
      <ChipRow label="Kinds of safety cases">
        {groups.map((g) => (
          <Chip key={g.id} tone="lime" selected={current.id === g.id} onClick={() => setOpen(g.id)}>
            {g.title} ({g.rows.length})
          </Chip>
        ))}
      </ChipRow>
      {current.rows.length === 0 ? <Notice title="Nothing to do" text="New cases show up here." /> : <ul className="grid items-start gap-4 lg:grid-cols-2">{current.rows.map(current.row)}</ul>}

      <Dialog open={Boolean(confirm)} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{confirm?.label}?</DialogTitle>
            <DialogDescription>We save your name and your reason with this decision.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Go back
            </Button>
            <Button
              onClick={() => {
                if (confirm) runAction(confirm.key, confirm.label, confirm.url, confirm.body);
                setConfirm(null);
              }}
            >
              Yes, do it
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
