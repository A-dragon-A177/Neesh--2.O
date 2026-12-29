import { useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, Chip, ChipRow, Tag } from "@/components/feed/FeedParts";
import type { AudienceMemberDetail, AudienceQuestionDTO } from "@/hooks/useResponsePage";
import { timeAgo } from "@/lib/timeAgo";
import { cn } from "@/lib/utils";

const isQuestionAnswered = (q: AudienceQuestionDTO): boolean => {
    if (q.customAdminAnswer && q.customAdminAnswer.trim().length > 0) return true;
    if (q.status === "answered") return true;
    if (q.chatbotAnswer && q.chatbotAnswer.trim().length > 0) {
        const lower = q.chatbotAnswer.toLowerCase();
        if (
            lower.includes("don't have enough information") ||
            lower.includes("i don't have information") ||
            lower.includes("haven't found") ||
            lower.includes("could not find") ||
            lower.includes("unanswerable")
        ) {
            return false;
        }
        return true;
    }
    return false;
};

interface AudienceProfileModalProps {
    member: AudienceMemberDetail;
    onClose: () => void;
    onAnswerQuestion: (questionId: string, answer: string) => Promise<boolean>;
    answeringId: string | null;
}

const AudienceProfileModal = ({ member, onClose, onAnswerQuestion, answeringId }: AudienceProfileModalProps) => {
    const answeredQuestions = member.questions ? member.questions.filter(isQuestionAnswered) : [];
    const unansweredQuestions = member.questions ? member.questions.filter((q) => !isQuestionAnswered(q)) : [];

    const [activeSection, setActiveSection] = useState<"answered" | "unanswered">(() => {
        return unansweredQuestions.length > 0 ? "unanswered" : "answered";
    });
    const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
    const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});

    const toggleQuestion = (id: string) => {
        setExpandedQuestionId(expandedQuestionId === id ? null : id);
    };

    const handleReplyChange = (questionId: string, text: string) => {
        setReplyTexts((prev) => ({ ...prev, [questionId]: text }));
    };

    const handleReplyAndNotify = async (questionId: string) => {
        const answer = replyTexts[questionId]?.trim();
        if (!answer) return;
        const success = await onAnswerQuestion(questionId, answer);
        if (success) {
            setReplyTexts((prev) => ({ ...prev, [questionId]: "" }));
            setExpandedQuestionId(null);
        }
    };

    const formatDate = (dateStr: string | null) => {
        if (!dateStr) return "Not yet";
        return new Date(dateStr).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
        });
    };

    const questions = activeSection === "answered" ? answeredQuestions : unansweredQuestions;
    const { comment, items } = splitFeedback(member.feedbackText);

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                aria-describedby={undefined}
                onOpenAutoFocus={(e) => {
                    e.preventDefault();
                    (e.currentTarget as HTMLElement).focus();
                }}
                className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
                <div className="flex items-start gap-4 pr-12">
                    <Avatar name={member.name} className="h-16 w-16 text-2xl" />
                    <div className="min-w-0">
                        <DialogTitle className="break-words text-xl font-bold leading-snug">{member.name}</DialogTitle>
                        <p className="break-all text-sm text-muted-foreground">{member.email}</p>
                        {member.occupation && (
                            <div className="mt-2">
                                <Tag tone="blue">{member.occupation}</Tag>
                            </div>
                        )}
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-muted p-4 text-sm sm:grid-cols-3">
                    {[
                        ["First visit", formatDate(member.firstInteractionAt)],
                        ["Last visit", formatDate(member.lastInteractionAt)],
                        ["Activity score", member.engagementScore ? `${member.engagementScore} of 100` : "Not yet"],
                    ].map(([label, value]) => (
                        <div key={label}>
                            <dt className="text-[13px] text-muted-foreground">{label}</dt>
                            <dd className="mt-0.5 font-semibold">{value}</dd>
                        </div>
                    ))}
                </dl>

                <section>
                    <h3 className="text-lg font-bold tracking-tight">Feedback</h3>
                    {!member.feedbackText ? (
                        <p className="mt-1 text-base text-muted-foreground">No feedback yet.</p>
                    ) : (
                        <div className="mt-2 space-y-2">
                            {(comment || items.length === 0) && (
                                <p className="whitespace-pre-wrap break-words rounded-2xl bg-tint p-4 text-base leading-relaxed">{comment || member.feedbackText}</p>
                            )}
                            {items.length > 0 && (
                                <dl className="grid gap-2 sm:grid-cols-2">
                                    {items.map((item, i) => (
                                        <div key={i} className="rounded-2xl bg-muted p-4">
                                            <dt className="text-[13px] text-muted-foreground">{item.label}</dt>
                                            <dd className="mt-0.5 break-words text-sm font-semibold">{item.value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                            {member.feedbackSubmittedAt && <p className="text-[13px] text-muted-foreground">Sent {timeAgo(member.feedbackSubmittedAt).toLowerCase()}</p>}
                        </div>
                    )}
                </section>

                <section>
                    <h3 className="text-lg font-bold tracking-tight">Chatbot questions</h3>
                    <ChipRow label="Questions" className="mt-1 mx-0 px-0 sm:mx-0">
                        <Chip selected={activeSection === "unanswered"} className={activeSection === "unanswered" ? "" : "bg-muted"} onClick={() => setActiveSection("unanswered")}>
                            Not answered ({unansweredQuestions.length})
                        </Chip>
                        <Chip selected={activeSection === "answered"} className={activeSection === "answered" ? "" : "bg-muted"} onClick={() => setActiveSection("answered")}>
                            Answered ({answeredQuestions.length})
                        </Chip>
                    </ChipRow>
                    {questions.length === 0 ? (
                        <p className="mt-3 text-base text-muted-foreground">
                            {activeSection === "answered" ? "No answered questions yet." : "Nothing is waiting for an answer."}
                        </p>
                    ) : (
                        <ul className="mt-3 space-y-2">
                            {questions.map((q) => {
                                const open = expandedQuestionId === q.id;
                                const sending = answeringId === q.id;
                                return (
                                    <li key={q.id} className="rounded-2xl border-2 border-border">
                                        <button type="button" aria-expanded={open} onClick={() => toggleQuestion(q.id)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl p-4 text-left">
                                            <span className="min-w-0">
                                                <span className="block break-words text-base font-semibold">{q.questionText}</span>
                                                {q.askedAt && <span className="block text-[13px] text-muted-foreground">{timeAgo(q.askedAt)}</span>}
                                            </span>
                                            <ChevronDown className={cn("h-5 w-5 shrink-0 text-icon transition-transform", open && "rotate-180")} aria-hidden="true" />
                                        </button>
                                        {open && (
                                            <div className="space-y-3 px-4 pb-4">
                                                {q.chatbotAnswer && (
                                                    <div className="rounded-2xl bg-muted p-4">
                                                        <p className="text-[13px] font-semibold text-muted-foreground">Chatbot said</p>
                                                        <p className="mt-1 break-words text-sm leading-relaxed">{q.chatbotAnswer}</p>
                                                    </div>
                                                )}
                                                {q.customAdminAnswer && (
                                                    <div className="rounded-2xl bg-tint p-4">
                                                        <p className="text-[13px] font-semibold text-link">You replied</p>
                                                        <p className="mt-1 break-words text-sm leading-relaxed">{q.customAdminAnswer}</p>
                                                    </div>
                                                )}
                                                <label htmlFor={`answer-${q.id}`} className="block text-sm font-semibold">
                                                    {activeSection === "answered" ? "Send a new reply" : "Your reply"}
                                                </label>
                                                <Textarea id={`answer-${q.id}`} rows={3} value={replyTexts[q.id] || ""} onChange={(e) => handleReplyChange(q.id, e.target.value)} />
                                                <Button disabled={!replyTexts[q.id]?.trim() || sending} onClick={() => handleReplyAndNotify(q.id)}>
                                                    {sending && <Loader2 className="animate-spin" aria-hidden="true" />}
                                                    {sending ? "Sending" : "Send reply"}
                                                </Button>
                                            </div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            </DialogContent>
        </Dialog>
    );
};

/** Feedback arrives as "Question: answer" lines, with free comments in between. */
function splitFeedback(text: string | null) {
    const comments: string[] = [];
    const items: { label: string; value: string }[] = [];
    for (const line of (text || "").split("\n").filter((l) => l.trim())) {
        const colon = line.indexOf(":");
        if (colon === -1) {
            comments.push(line.trim());
            continue;
        }
        const key = line.substring(0, colon).trim();
        const value = line.substring(colon + 1).trim();
        if (!value) continue;
        if (/comment|feedback|notes?|thought|message|opinion/i.test(key)) comments.push(value);
        else items.push({ label: key.replace(/\?$/, "").trim(), value });
    }
    return { comment: comments.join("\n\n"), items };
}

export default AudienceProfileModal;
