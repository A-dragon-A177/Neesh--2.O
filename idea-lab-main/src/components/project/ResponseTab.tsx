import { useState, useEffect } from "react";
import { ChevronRight, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, CardSkeletons, Notice } from "@/components/feed/FeedParts";
import { useResponsePage } from "@/hooks/useResponsePage";
import AudienceProfileModal from "@/components/project/AudienceProfileModal";
import { timeAgo } from "@/lib/timeAgo";

const getFeedbackSummary = (raw: string | null) => {
    if (!raw) return "No feedback yet";
    const lines = raw.split('\n').filter((l: string) => l.trim());
    for (const line of lines) {
        const colonIdx = line.indexOf(':');
        if (colonIdx !== -1) {
            const key = line.substring(0, colonIdx).trim();
            const val = line.substring(colonIdx + 1).trim();
            if (/comment|feedback|notes?|thought|message|opinion/i.test(key) && val) {
                return val;
            }
        }
    }
    for (const line of lines) {
        if (!line.includes(':') && !line.includes('?')) {
            return line.trim();
        }
    }
    for (const line of lines) {
        if (line.includes(':')) {
            return line.trim();
        }
    }
    return raw.trim();
};

interface ResponseTabProps {
    projectId: string;
}

const ResponseTab = ({ projectId }: ResponseTabProps) => {
    const {
        members,
        selectedMember,
        loading,
        failed,
        detailLoading,
        detailLoadingId,
        answeringId,
        fetchMembers,
        fetchMemberDetail,
        answerQuestion,
        closeDetail,
    } = useResponsePage(projectId);

    const [searchQuery, setSearchQuery] = useState("");
    const [occupationFilter, setOccupationFilter] = useState<string>("all");
    const [statusFilter, setStatusFilter] = useState<string>("all");

    // Fetch members on mount
    useEffect(() => {
        fetchMembers();
    }, [fetchMembers]);

    // Get unique occupations from members
    const uniqueOccupations = [...new Set(members.map((m) => m.occupation).filter(Boolean))] as string[];

    // Filter members
    const filteredMembers = members.filter((member) => {
        const matchesSearch =
            searchQuery === "" ||
            member.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            member.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (member.feedbackSummary || "").toLowerCase().includes(searchQuery.toLowerCase());

        const matchesOccupation =
            occupationFilter === "all" || member.occupation === occupationFilter;

        const matchesStatus = statusFilter === "all" || (() => {
            if (statusFilter === "Active" && member.lastInteractionAt) {
                const daysSince = (Date.now() - new Date(member.lastInteractionAt).getTime()) / (1000 * 60 * 60 * 24);
                return daysSince < 30;
            }
            if (statusFilter === "Inactive" && member.lastInteractionAt) {
                const daysSince = (Date.now() - new Date(member.lastInteractionAt).getTime()) / (1000 * 60 * 60 * 24);
                return daysSince >= 30;
            }
            if (statusFilter === "High Engagement") {
                return (member.engagementScore || 0) >= 70;
            }
            return true;
        })();

        return matchesSearch && matchesOccupation && matchesStatus;
    });

    const handleViewMember = async (memberId: string) => {
        await fetchMemberDetail(memberId);
    };

    const selectClass =
        "h-12 w-full rounded-full border border-transparent bg-card px-4 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:max-w-56";

    return (
        <>
            <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                    <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-icon" aria-hidden="true" />
                    <Input
                        type="search"
                        aria-label="Search responses"
                        placeholder="Name, email or words"
                        className="h-12 rounded-full border-transparent pl-12"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex">
                    <select aria-label="Job" value={occupationFilter} onChange={(e) => setOccupationFilter(e.target.value)} className={selectClass}>
                        <option value="all">All jobs</option>
                        {uniqueOccupations.map((occ) => (
                            <option key={occ} value={occ}>
                                {occ}
                            </option>
                        ))}
                    </select>
                    <select aria-label="Activity" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass}>
                        <option value="all">Any activity</option>
                        <option value="Active">Active this month</option>
                        <option value="Inactive">Quiet for a month</option>
                        <option value="High Engagement">Most active</option>
                    </select>
                </div>
            </div>

            <div className="mt-4">
                {loading && members.length === 0 ? (
                    <CardSkeletons label="Loading responses" />
                ) : failed && members.length === 0 ? (
                    <Notice role="alert" title="Could not load feedback" text="Check your connection and try again.">
                        <Button onClick={() => fetchMembers()}>Try again</Button>
                    </Notice>
                ) : members.length === 0 ? (
                    <Notice title="No feedback yet" text="Feedback from your Spotlight form shows up here." />
                ) : filteredMembers.length === 0 ? (
                    <Notice title="No matches" text="Nobody matches this search.">
                        <Button
                            variant="secondary"
                            onClick={() => {
                                setSearchQuery("");
                                setOccupationFilter("all");
                                setStatusFilter("all");
                            }}
                        >
                            Clear search
                        </Button>
                    </Notice>
                ) : (
                    <>
                        <p className="mb-3 text-sm text-muted-foreground" role="status">
                            {filteredMembers.length} {filteredMembers.length === 1 ? "person" : "people"}
                        </p>
                        <ul className="grid gap-3 lg:grid-cols-2">
                            {filteredMembers.map((member) => (
                                <li key={member.id} className="relative rounded-3xl border border-border bg-card p-5 transition-shadow hover:shadow-md">
                                    <div className="flex items-center gap-3">
                                        <Avatar name={member.name} className="h-12 w-12 text-lg" />
                                        <div className="min-w-0 flex-1">
                                            <button
                                                type="button"
                                                disabled={detailLoading}
                                                onClick={() => handleViewMember(member.id)}
                                                className="max-w-full break-words text-left text-base font-bold leading-snug after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                                            >
                                                {member.name}
                                            </button>
                                            <p className="truncate text-[13px] text-muted-foreground">
                                                {[member.occupation, member.lastInteractionAt && timeAgo(member.lastInteractionAt)].filter(Boolean).join(", ")}
                                            </p>
                                        </div>
                                        {detailLoadingId === member.id ? (
                                            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-link" aria-label="Opening" />
                                        ) : (
                                            <ChevronRight className="h-5 w-5 shrink-0 text-icon" aria-hidden="true" />
                                        )}
                                    </div>
                                    <p className="mt-3 line-clamp-3 break-words text-base leading-relaxed text-muted-foreground">
                                        {getFeedbackSummary(member.feedbackSummary)}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>

            {selectedMember && (
                <AudienceProfileModal member={selectedMember} onClose={closeDetail} onAnswerQuestion={answerQuestion} answeringId={answeringId} />
            )}
        </>
    );
};

export default ResponseTab;
