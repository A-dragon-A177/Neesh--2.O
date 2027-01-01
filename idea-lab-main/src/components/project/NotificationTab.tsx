import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";
import { ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CardSkeletons, Notice, Tag } from "@/components/feed/FeedParts";
import { useNotifications, type ClusterSummary } from "@/hooks/useNotifications";
import { timeAgo } from "@/lib/timeAgo";
import ClusterDetailModal from "./ClusterDetailModal";
import { QUESTION_STATUS } from "./questionStatus";

interface NotificationTabProps {
    projectId: string;
}

function parsePersonaSummary(json: string | null): Record<string, number> {
    if (!json) return {};
    try {
        return JSON.parse(json);
    } catch {
        return {};
    }
}

export default function NotificationTab({ projectId }: NotificationTabProps) {
    const {
        clusters,
        clusterDetail,
        loading,
        failed,
        detailLoading,
        sendingReply,
        unansweredCount,
        fetchClusters,
        fetchClusterDetail,
        sendReply,
        setClusterDetail,
    } = useNotifications(projectId);

    const [search, setSearch] = useState("");
    const [sort, setSort] = useState<"priority" | "recent" | "most_asked">("priority");
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [selectedCluster, setSelectedCluster] = useState<ClusterSummary | null>(null);

    // Fetch clusters on mount and when filters change
    useEffect(() => {
        fetchClusters(statusFilter, sort, search);
    }, [fetchClusters, statusFilter, sort]);

    // Debounced search
    useEffect(() => {
        const timer = setTimeout(() => {
            fetchClusters(statusFilter, sort, search);
        }, 300);
        return () => clearTimeout(timer);
    }, [search]);

    const handleClusterClick = async (cluster: ClusterSummary) => {
        setSelectedCluster(cluster);
        await fetchClusterDetail(cluster.id);
    };

    const handleCloseDetail = () => {
        setSelectedCluster(null);
        setClusterDetail(null);
        // Refresh list after possible reply
        fetchClusters(statusFilter, sort, search);
    };

    const selectClass =
        "h-12 w-full rounded-full border border-transparent bg-card px-4 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto";

    return (
        <div>
            {selectedCluster && (
                <ClusterDetailModal
                    cluster={selectedCluster}
                    detail={clusterDetail}
                    detailLoading={detailLoading}
                    sendingReply={sendingReply}
                    onClose={handleCloseDetail}
                    onSendReply={sendReply}
                />
            )}

            <p className="mb-3 text-base text-muted-foreground">
                Questions many people asked your chatbot.{" "}
                <span className="font-semibold text-link">
                    {unansweredCount > 0 ? `${unansweredCount} need${unansweredCount === 1 ? "s" : ""} an answer.` : "All of them are answered."}
                </span>
            </p>

            <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                    <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-icon" aria-hidden="true" />
                    <Input
                        type="search"
                        aria-label="Search questions"
                        placeholder="Search questions"
                        className="h-12 rounded-full border-transparent pl-12"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex">
                    <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass}>
                        <option value="all">All</option>
                        <option value="UNANSWERED">Not answered</option>
                        <option value="PARTIALLY_ANSWERED">Partly answered</option>
                        <option value="ANSWERED">Answered</option>
                    </select>
                    <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={selectClass}>
                        <option value="priority">Most important</option>
                        <option value="most_asked">Most asked</option>
                        <option value="recent">Newest</option>
                    </select>
                </div>
            </div>

            <div className="mt-4">
                {loading && clusters.length === 0 ? (
                    <CardSkeletons label="Loading questions" />
                ) : failed && clusters.length === 0 ? (
                    <Notice role="alert" title="Could not load questions" text="Check your connection and try again.">
                        <Button onClick={() => fetchClusters(statusFilter, sort, search)}>Try again</Button>
                    </Notice>
                ) : clusters.length === 0 ? (
                    <Notice
                        title="No questions found"
                        text={search || statusFilter !== "all" ? "Nothing matches this search." : "Questions people ask your chatbot show up here."}
                    />
                ) : (
                    <ul className="space-y-3">
                        {clusters.map((cluster) => {
                            const topPersonas = Object.entries(parsePersonaSummary(cluster.personaSummary))
                                .sort(([, a], [, b]) => b - a)
                                .slice(0, 3);
                            const status = QUESTION_STATUS[cluster.status] || QUESTION_STATUS.UNANSWERED;
                            return (
                                <li key={cluster.id} className="relative flex items-center gap-4 rounded-3xl border border-border bg-card p-4 transition-shadow hover:shadow-md sm:p-5">
                                    <div aria-hidden="true" className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border border-link/25 bg-tint text-link">
                                        <span className="text-xl font-extrabold leading-none">{cluster.totalAskCount}</span>
                                        <span className="mt-0.5 text-xs">asked</span>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <button
                                            type="button"
                                            onClick={() => handleClusterClick(cluster)}
                                            className="break-words text-left text-base font-bold leading-snug after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                                        >
                                            {cluster.canonicalQuestion}
                                            <span className="sr-only">, asked by {cluster.totalAskCount}</span>
                                        </button>
                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                            <Tag tone={status.tone}>{status.label}</Tag>
                                            {topPersonas.map(([persona, count]) => (
                                                <Tag key={persona}>
                                                    <span className="capitalize">{persona}</span>&nbsp;{count}
                                                </Tag>
                                            ))}
                                            <span className="text-[13px] text-muted-foreground">{timeAgo(cluster.lastAskedAt)}</span>
                                        </div>
                                    </div>
                                    <ChevronRight className="hidden h-5 w-5 shrink-0 text-icon sm:block" aria-hidden="true" />
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
}
