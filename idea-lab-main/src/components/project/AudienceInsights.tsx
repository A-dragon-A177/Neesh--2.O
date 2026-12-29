import { isStoreApp } from "@/lib/platform";
import { useState, useMemo } from "react";
import { HelpCircle, Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar, CardSkeletons, Notice, SectionTitle, Stat, Tag } from "@/components/feed/FeedParts";
import { useAudienceData } from "@/hooks/useAudienceData";
import { useValidatedBuyers } from "@/hooks/useValidatedBuyers";
import { useNotifications } from "@/hooks/useNotifications";
import type { Database } from "@/integrations/supabase/types";
import { timeAgo } from "@/lib/timeAgo";
import { cn } from "@/lib/utils";
import { isAnswered } from "./questionStatus";

type PersonaType = Database["public"]["Enums"]["audience_persona"];

const PERSONA_NAME: Record<PersonaType, string> = {
  developer: "Developers",
  marketer: "Marketers",
  investor: "Investors",
  designer: "Designers",
  entrepreneur: "Entrepreneurs",
  researcher: "Researchers",
  other: "Others",
};

interface AudienceInsightsProps {
  projectId: string;
}

const AudienceInsights = ({ projectId }: AudienceInsightsProps) => {
  const {
    members,
    loading,
    error,
    refetch,
    getAggregatedPersonaData,
    stats,
  } = useAudienceData(projectId);

  const {
    clusters,
    loading: notificationsLoading,
  } = useNotifications(projectId);

  const { data: buyersData } = useValidatedBuyers(projectId);

  const [selectedPersona, setSelectedPersona] = useState<PersonaType | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Aggregate audience members who submitted custom interest notes ("Other" option)
  const customInterestNotes = useMemo(() => {
    const list: Array<{
      id: string;
      name: string;
      email: string;
      occupation: string | null;
      interestOtherText: string;
      lastInteractionAt: string | null;
    }> = [];

    (buyersData?.buyers || []).forEach((b) => {
      if (b.interestOtherText && b.interestOtherText.trim()) {
        list.push({
          id: b.id,
          name: b.name,
          email: b.email,
          occupation: b.occupation,
          interestOtherText: b.interestOtherText.trim(),
          lastInteractionAt: b.lastInteractionAt,
        });
      }
    });

    members.forEach((m) => {
      if (
        m.interestOtherText &&
        m.interestOtherText.trim() &&
        !list.some((x) => x.email === m.email || x.id === m.id)
      ) {
        list.push({
          id: m.id,
          name: m.name,
          email: m.email,
          occupation: m.occupation,
          interestOtherText: m.interestOtherText.trim(),
          lastInteractionAt: m.last_interaction_at,
        });
      }
    });

    return list;
  }, [buyersData?.buyers, members]);

  // Map clusters to personas for detailed insights
  const aggregatedPersonas = useMemo(() => {
    const baseGroups = getAggregatedPersonaData();
    const personaKeywords: Record<string, string[]> = {
      developer: ["developer", "engineer", "software", "tech", "code", "programm", "stack", "dev", "frontend", "backend", "api"],
      marketer: ["market", "growth", "seo", "sales", "content", "advert"],
      investor: ["invest", "vc", "fund", "capital", "finance", "equity"],
      designer: ["design", "ui", "ux", "creative", "graphic", "art"],
      entrepreneur: ["entrepreneur", "founder", "ceo", "business", "startup", "owner"],
      researcher: ["research", "academ", "student", "science", "analys", "studi", "phd", "university", "professor"],
    };
    
    return baseGroups.map(group => {
      const keywords = personaKeywords[group.persona] || [];
      
      // Find clusters associated with this persona
      const personaClusters = clusters.filter(c => {
        const summary = (c.personaSummary || "").toLowerCase();
        const question = (c.canonicalQuestion || "").toLowerCase();
        const combinedText = `${summary} ${question}`;
        
        if (group.persona === "other") {
          // "Other" gets clusters that don't match any primary persona keywords
          const allKeywords = Object.values(personaKeywords).flat();
          return !allKeywords.some(k => combinedText.includes(k));
        }
        
        // Primary personas get clusters that match any of their keywords in summary OR question text
        return keywords.some(k => combinedText.includes(k));
      });


      return {
        ...group,
        totalQuestions: personaClusters.reduce((sum, c) => sum + c.totalAskCount, 0),
        confusionPoints: personaClusters
          .filter(c => !isAnswered(c.status))
          .slice(0, 3)
          .map(c => ({
            topic: c.canonicalQuestion,
            count: c.totalAskCount
          })),
        commonQuestions: personaClusters
          .slice(0, 3)
          .map(c => c.canonicalQuestion),
      };
    });
  }, [getAggregatedPersonaData, clusters]);

  const selectedPersonaData = selectedPersona
    ? aggregatedPersonas.find((p) => p.persona === selectedPersona)
    : null;

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    await refetch();
    setIsAnalyzing(false);
    toast.success("Insights are up to date");
  };

  const handleExportCRM = () => {
    if (members.length === 0) {
      toast.error("Nothing to download yet.");
      return;
    }

    const headers = ["Name", "Email", "Occupation", "Persona", "Confidence", "Questions Asked", "Last Active"];
    const rows = members.map((m) => [
      m.name,
      m.email,
      m.occupation || "",
      m.detected_persona || "other",
      `${Math.round((m.persona_confidence || 0) * 100)}%`,
      (m.total_questions || 0).toString(),
      new Date(m.last_interaction_at).toLocaleDateString(),
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.map(v => `"${v}"`).join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audience-export-${projectId}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    toast.success("List downloaded");
  };

  if (loading || notificationsLoading) return <CardSkeletons label="Loading insights" />;

  if (error) {
    return (
      <Notice role="alert" title="Could not load insights" text="Check your connection and try again.">
        <Button onClick={refetch}>Try again</Button>
      </Notice>
    );
  }

  if (members.length === 0) {
    return (
      <Notice title="No insights yet" text="Share your Spotlight. When people visit and ask questions, you will see who they are and what confuses them.">
        <Button variant="secondary" onClick={refetch}>
          Refresh
        </Button>
      </Notice>
    );
  }

  const openQuestions = clusters.filter((c) => !isAnswered(c.status)).length;
  const groups = aggregatedPersonas.filter((g) => g.members > 0);
  const details = selectedPersonaData || groups[0];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-2">
        <Stat value={stats.totalMembers} label="People" className="bg-card" />
        <Stat value={clusters.reduce((sum, c) => sum + c.totalAskCount, 0)} label="Questions" className="bg-card" />
        <Stat value={openQuestions} label="Not answered" className="bg-card" />
      </dl>

      <div className="flex flex-wrap gap-2">
        {/* The phone app cannot save files */}
        {!isStoreApp() && (
        <Button variant="secondary" onClick={handleExportCRM}>
          Download list
        </Button>
        )}
        <Button variant="secondary" onClick={handleAnalyze} disabled={isAnalyzing}>
          {isAnalyzing && <Loader2 className="animate-spin" aria-hidden="true" />}
          {isAnalyzing ? "Refreshing" : "Refresh"}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <section className="min-w-0">
          <SectionTitle icon={Users} className="mb-3">Who they are</SectionTitle>
          <ul className="space-y-2">
            {groups.map((group) => {
              const selected = details?.persona === group.persona;
              return (
                <li key={group.persona}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedPersona(group.persona)}
                    className={cn("w-full rounded-3xl border bg-card p-4 text-left shadow-sm transition-colors", selected ? "border-link ring-1 ring-link" : "border-border hover:border-link/40")}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-base font-bold">{PERSONA_NAME[group.persona]}</span>
                      <span className="text-sm text-muted-foreground">
                        <span className="font-bold text-link">{group.members}</span> of {stats.totalMembers}
                      </span>
                    </span>
                    <span aria-hidden="true" className="mt-3 block h-2.5 overflow-hidden rounded-full border border-border bg-muted">
                      <span className="block h-full rounded-full bg-brand" style={{ width: `${group.percentage}%` }} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {details && (
          <section aria-live="polite" className="min-w-0">
            <SectionTitle icon={HelpCircle} className="mb-3">
              What <span className="text-link">{PERSONA_NAME[details.persona].toLowerCase()}</span> ask
            </SectionTitle>
            <div className="space-y-5 rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
              <div>
                <h3 className="text-base font-bold">Not answered yet</h3>
                {details.confusionPoints.length > 0 ? (
                  <ul className="mt-2 divide-y divide-border">
                    {details.confusionPoints.map((point) => (
                      <li key={point.topic} className="flex items-start justify-between gap-3 py-3">
                        <span className="min-w-0 break-words text-base">{point.topic}</span>
                        <span className="shrink-0">
                          <Tag tone="blue">Asked {point.count}</Tag>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-base text-muted-foreground">Nothing is waiting.</p>
                )}
              </div>
              <div>
                <h3 className="text-base font-bold">Asked the most</h3>
                {details.commonQuestions.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-base text-muted-foreground marker:text-icon">
                    {details.commonQuestions.map((q) => (
                      <li key={q} className="break-words">
                        {q}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-base text-muted-foreground">No questions from this group yet.</p>
                )}
              </div>
              {details.confusionPoints.length > 0 && (
                <p className="rounded-2xl border border-brand bg-brand-soft/40 p-4 text-sm leading-relaxed">
                  Answer these on your Spotlight page or in your next Pitch, so new visitors do not have to ask.
                </p>
              )}
            </div>
          </section>
        )}
      </div>

      <section>
        <h2 className="mb-3 text-xl font-extrabold tracking-tight">
          In their own words {customInterestNotes.length > 0 && <span className="text-link">{customInterestNotes.length}</span>}
        </h2>
        {customInterestNotes.length > 0 ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {customInterestNotes.map((note, idx) => (
              <li key={note.id || idx} className="rounded-3xl border border-border bg-card shadow-sm p-5">
                <div className="flex items-center gap-3">
                  <Avatar name={note.name || "Visitor"} />
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold">{note.name || "Visitor"}</p>
                    <p className="break-all text-[13px] text-muted-foreground">{note.email || note.occupation}</p>
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-base leading-relaxed">{note.interestOtherText}</p>
                {note.lastInteractionAt && <p className="mt-2 text-[13px] text-muted-foreground">{timeAgo(note.lastInteractionAt)}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-3xl border border-border bg-card shadow-sm p-6 text-base text-muted-foreground">
            When someone picks "Something else" on your Spotlight and writes a note, it shows up here.
          </p>
        )}
      </section>
    </div>
  );
};

export default AudienceInsights;
