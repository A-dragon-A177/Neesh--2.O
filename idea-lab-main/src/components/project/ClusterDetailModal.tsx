import { useState, useMemo } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceTick, Tag, choiceClass } from "@/components/feed/FeedParts";
import type { ClusterDetail, ClusterInstance, ClusterSummary } from "@/hooks/useNotifications";
import { timeAgo } from "@/lib/timeAgo";
import { cn } from "@/lib/utils";
import { QUESTION_STATUS } from "./questionStatus";

interface ClusterDetailModalProps {
    cluster: ClusterSummary;
    detail: ClusterDetail | null;
    detailLoading: boolean;
    sendingReply: boolean;
    onClose: () => void;
    onSendReply: (
        clusterId: string,
        instanceIds: string[],
        answerText: string,
        emailSubject: string,
        sendToAll: boolean
    ) => Promise<any>;
}

export default function ClusterDetailModal({
    cluster,
    detail,
    detailLoading,
    sendingReply,
    onClose,
    onSendReply,
}: ClusterDetailModalProps) {
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [answerText, setAnswerText] = useState("");
    const [emailSubject, setEmailSubject] = useState(`Re: ${cluster.canonicalQuestion.slice(0, 60)}`);
    const [showReplyHistory, setShowReplyHistory] = useState(false);
    const [sendingType, setSendingType] = useState<'selected' | 'all' | null>(null);

    const instances = detail?.instances || [];
    const replyHistory = detail?.replyHistory || [];
    const unansweredInstances = useMemo(
        () => instances.filter((i) => i.status === "UNANSWERED"),
        [instances]
    );
    const answeredInstances = useMemo(
        () => instances.filter((i) => i.status === "ANSWERED"),
        [instances]
    );

    const allUnansweredSelected =
        unansweredInstances.length > 0 &&
        unansweredInstances.every((i) => selectedIds.has(i.id));

    const toggleSelect = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const toggleSelectAll = () => {
        if (allUnansweredSelected) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(unansweredInstances.map((i) => i.id)));
        }
    };

    const handleSendToSelected = async () => {
        if (selectedIds.size === 0) {
            toast.error("Choose at least one person.");
            return;
        }
        if (!answerText.trim()) {
            toast.error("Write an answer first.");
            return;
        }
        setSendingType('selected');
        try {
            const result = await onSendReply(
                cluster.id,
                Array.from(selectedIds),
                answerText,
                emailSubject,
                false
            );
            if (result) {
                toast.success(`Reply sent to ${result.answeredCount}`);
                setAnswerText("");
                setSelectedIds(new Set());
            }
        } finally {
            setSendingType(null);
        }
    };

    const handleSendToAll = async () => {
        if (!answerText.trim()) {
            toast.error("Write an answer first.");
            return;
        }
        setSendingType('all');
        try {
            const result = await onSendReply(cluster.id, [], answerText, emailSubject, true);
            if (result) {
                toast.success(`Reply sent to ${result.answeredCount}`);
                setAnswerText("");
                setSelectedIds(new Set());
            }
        } finally {
            setSendingType(null);
        }
    };

    const status = QUESTION_STATUS[detail?.status || cluster.status] || QUESTION_STATUS.UNANSWERED;
    const asked = detail?.totalAskCount || cluster.totalAskCount;
    const busy = sendingReply || sendingType !== null;

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                aria-describedby={undefined}
                onOpenAutoFocus={(e) => {
                    e.preventDefault();
                    (e.currentTarget as HTMLElement).focus();
                }}
                className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
                <div className="border-b border-border p-5 pr-20 sm:p-6 sm:pr-20">
                    <DialogTitle className="break-words text-xl font-bold leading-snug">{cluster.canonicalQuestion}</DialogTitle>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Tag tone={status.tone}>{status.label}</Tag>
                        <span className="text-sm text-muted-foreground">
                            {asked} {asked === 1 ? "person" : "people"} asked, last {timeAgo(cluster.lastAskedAt).toLowerCase()}
                        </span>
                    </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:overflow-hidden">
                    <div className="space-y-5 p-5 sm:p-6 lg:overflow-y-auto">
                        {detailLoading ? (
                            <p role="status" className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
                                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading people
                            </p>
                        ) : instances.length === 0 ? (
                            <p className="py-8 text-center text-base text-muted-foreground">Nobody found for this question.</p>
                        ) : (
                            <>
                                {unansweredInstances.length > 0 && (
                                    <section>
                                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                            <h3 className="text-base font-bold">Waiting for you ({unansweredInstances.length})</h3>
                                            <button type="button" onClick={toggleSelectAll} className="min-h-11 rounded-full px-3 text-sm font-semibold text-link hover:bg-tint">
                                                {allUnansweredSelected ? "Clear all" : "Select all"}
                                            </button>
                                        </div>
                                        <ul className="space-y-2">
                                            {unansweredInstances.map((instance) => (
                                                <PersonRow key={instance.id} instance={instance} selected={selectedIds.has(instance.id)} onToggle={() => toggleSelect(instance.id)} />
                                            ))}
                                        </ul>
                                    </section>
                                )}
                                {answeredInstances.length > 0 && (
                                    <section>
                                        <h3 className="mb-2 text-base font-bold">Answered ({answeredInstances.length})</h3>
                                        <ul className="space-y-2">
                                            {answeredInstances.map((instance) => (
                                                <PersonRow key={instance.id} instance={instance} />
                                            ))}
                                        </ul>
                                    </section>
                                )}
                            </>
                        )}
                    </div>

                    <div className="space-y-4 border-t border-border p-5 sm:p-6 lg:overflow-y-auto lg:border-l lg:border-t-0">
                        <h3 className="text-base font-bold">Reply by email</h3>
                        <div>
                            <label htmlFor="cluster-subject" className="mb-2 block text-sm font-semibold">
                                Subject
                            </label>
                            <Input id="cluster-subject" value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} />
                        </div>
                        <div>
                            <label htmlFor="cluster-answer" className="mb-2 block text-sm font-semibold">
                                Your answer
                            </label>
                            <Textarea id="cluster-answer" rows={5} value={answerText} onChange={(e) => setAnswerText(e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Button className="w-full" onClick={handleSendToSelected} disabled={busy || selectedIds.size === 0 || !answerText.trim()}>
                                {sendingType === "selected" && <Loader2 className="animate-spin" aria-hidden="true" />}
                                Send to selected ({selectedIds.size})
                            </Button>
                            <Button className="w-full" variant="secondary" onClick={handleSendToAll} disabled={busy || unansweredInstances.length === 0 || !answerText.trim()}>
                                {sendingType === "all" && <Loader2 className="animate-spin" aria-hidden="true" />}
                                Send to everyone waiting ({unansweredInstances.length})
                            </Button>
                        </div>

                        {replyHistory.length > 0 && (
                            <div>
                                <button
                                    type="button"
                                    aria-expanded={showReplyHistory}
                                    onClick={() => setShowReplyHistory(!showReplyHistory)}
                                    className="flex min-h-11 w-full items-center justify-between text-sm font-semibold"
                                >
                                    Earlier replies ({replyHistory.length})
                                    <ChevronDown className={cn("h-5 w-5 transition-transform", showReplyHistory && "rotate-180")} aria-hidden="true" />
                                </button>
                                {showReplyHistory && (
                                    <ul className="space-y-2">
                                        {replyHistory.map((reply) => (
                                            <li key={reply.id} className="rounded-2xl bg-muted p-4">
                                                <p className="text-[13px] text-muted-foreground">
                                                    Sent to {reply.recipientCount} {reply.recipientCount === 1 ? "person" : "people"}, {timeAgo(reply.sentAt).toLowerCase()}
                                                </p>
                                                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{reply.answerContent}</p>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** One person who asked. Leave out onToggle when they already have an answer. */
function PersonRow({ instance, selected = false, onToggle }: { instance: ClusterInstance; selected?: boolean; onToggle?: () => void }) {
    const text = (
        <span className="block min-w-0 flex-1">
            <span className="block break-words text-sm font-semibold">
                {instance.userName || "Visitor"}
                {instance.userPersona && <span className="font-normal capitalize text-muted-foreground">, {instance.userPersona}</span>}
            </span>
            {instance.userEmail && <span className="block break-all text-[13px] text-muted-foreground">{instance.userEmail}</span>}
            <span className="mt-1 block break-words text-sm leading-relaxed">{instance.originalQuestion}</span>
            <span className="mt-1 block text-[13px] text-muted-foreground">
                {instance.answeredAt ? `Answered ${timeAgo(instance.answeredAt).toLowerCase()}` : `Asked ${timeAgo(instance.askedAt).toLowerCase()}`}
            </span>
        </span>
    );
    if (!onToggle) return <li className="flex gap-3 rounded-2xl bg-muted p-4">{text}</li>;
    return (
        <li>
            <label className={cn(choiceClass(selected), "flex cursor-pointer items-start gap-3 p-4")}>
                <input type="checkbox" checked={selected} onChange={onToggle} className="sr-only" />
                <ChoiceTick on={selected} />
                {text}
            </label>
        </li>
    );
}
