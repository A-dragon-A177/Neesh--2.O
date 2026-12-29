import { CheckCircle2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Notice, PageHero, ResponseProgress, SectionTitle } from "@/components/feed/FeedParts";
import { GUARANTEE_TARGET, GUARANTEE_TEXT, moneyError, usd } from "@/components/money/MoneyParts";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import apiClient from "@/lib/api";

interface SprintState {
  id: string;
  state: string;
  guarantee_eligible: boolean;
  amount_paise: string;
  days_purchased: number;
  claim_window_opens_at: string;
  claim_window_closes_at: string;
  pioneer_count: number;
}

const GuaranteeClaimPage = () => {
  const { sprintId } = useParams<{ sprintId: string }>();
  const { user } = useAuth();
  const [sprint, setSprint] = useState<SprintState | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!sprintId) return;
    setLoading(true);
    apiClient
      .get<SprintState>(`/api/sprints/${sprintId}`)
      .then(setSprint)
      .catch(() => setSprint(null))
      .finally(() => setLoading(false));
  }, [sprintId]);

  useEffect(() => {
    document.title = "Sprint guarantee | Neesh";
    load();
  }, [load]);

  const handleClaim = async () => {
    if (!sprintId || claiming) return;
    setClaiming(true);
    setError(null);
    try {
      await apiClient.post(`/api/sprints/${sprintId}/guarantee-claim`, {});
      setClaimed(true);
    } catch (err: any) {
      const msg = err?.message ?? "";
      setError(
        msg.includes("409") || msg.toLowerCase().includes("already")
          ? "You have already claimed this one."
          : moneyError(err, "The claim did not go through. Try again."),
      );
    } finally {
      setClaiming(false);
    }
  };

  let body;
  if (loading) {
    body = <div role="status" aria-label="Loading your Sprint" className="h-64 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />;
  } else if (!user) {
    body = (
      <Notice title="Sign in to claim">
        <Button asChild>
          <Link to={`/login?returnTo=${encodeURIComponent(`/guarantee-claim/${sprintId}`)}`}>Sign in</Link>
        </Button>
      </Notice>
    );
  } else if (!sprint) {
    body = (
      <Notice role="alert" title="This Sprint did not load" text="The link may be wrong, or the server did not answer.">
        <Button onClick={load}>Try again</Button>
      </Notice>
    );
  } else {
    const price = usd(Number(sprint.amount_paise) / 100);
    const opens = sprint.claim_window_opens_at ? new Date(sprint.claim_window_opens_at) : null;
    const closes = sprint.claim_window_closes_at ? new Date(sprint.claim_window_closes_at) : null;
    const now = new Date();
    const open = Boolean(opens && closes && now >= opens && now <= closes);
    const canClaim = sprint.state === "GUARANTEE_CLAIMABLE" && sprint.guarantee_eligible && open;
    const done = claimed || sprint.state === "GUARANTEE_CLAIMED";
    const count = sprint.pioneer_count || 0;

    body = done ? (
      <section role="status" className="rounded-3xl border border-brand bg-brand-soft/40 p-5 sm:p-6">
        <SectionTitle icon={CheckCircle2}>{price} is in your balance</SectionTitle>
        <Button asChild className="mt-5 bg-foreground text-background hover:bg-foreground/90">
          <Link to="/dashboard/wallet">Open wallet</Link>
        </Button>
      </section>
    ) : (
      <section className="space-y-5 rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
        <ResponseProgress count={count} target={GUARANTEE_TARGET} label={`${count} of ${GUARANTEE_TARGET} Rising or Pro Explorers`} />
        <p className="text-sm leading-relaxed text-muted-foreground">{GUARANTEE_TEXT}</p>
        {error && (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
            {error}
          </p>
        )}
        {canClaim ? (
          <>
            <Button size="lg" onClick={handleClaim} disabled={claiming} className="w-full">
              {claiming ? "Claiming" : `Claim ${price}`}
            </Button>
            {closes && (
              <p className="text-center text-[13px] text-muted-foreground">
                Claim by {closes.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}
              </p>
            )}
          </>
        ) : (
          <p className="rounded-2xl bg-muted px-4 py-3 text-sm font-semibold">
            {!sprint.guarantee_eligible
              ? "This Sprint is not covered. The guarantee starts at 7 days."
              : closes && now > closes
                ? "The time to claim is over."
                : sprint.state === "ACTIVE"
                  ? "Your Sprint is still running. You can claim after it ends."
                  : "There is nothing to claim on this Sprint."}
          </p>
        )}
      </section>
    );
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-16 pt-6 text-foreground sm:px-6">
      <PageHero icon={ShieldCheck} label="Guarantee" title="Sprint" accent="Guarantee" />
      {body}
    </main>
  );
};

export default GuaranteeClaimPage;
