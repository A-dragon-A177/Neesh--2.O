import { MessageSquare } from "lucide-react";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, SectionTitle } from "@/components/feed/FeedParts";
import { timeAgo } from "@/lib/timeAgo";
import apiClient from "@/lib/api";

interface Comment {
    id: string;
    name: string;
    text: string;
    timestamp: string;
}

interface CommentSectionProps {
    projectId: string;
    onRequireSignIn?: () => void;
    user?: any;
}

const CommentSection = ({ projectId, onRequireSignIn, user }: CommentSectionProps) => {
    const [comments, setComments] = useState<Comment[]>([]);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [text, setText] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const accountName = user?.user_metadata?.full_name || user?.user_metadata?.name || "";

    // Fetch comments from backend REST API
    const fetchComments = async () => {
        try {
            const data = await apiClient.get<Comment[]>(`/api/public/projects/${projectId}/comments`, { skipAuth: true });
            if (data && Array.isArray(data)) {
                setComments(data);
            }
        } catch (err) {
            console.error("Error fetching comments:", err);
        }
    };

    useEffect(() => {
        if (user) {
            const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "";
            const userEmail = user.email || "";
            if (displayName) setName(prev => prev || displayName);
            if (userEmail) setEmail(prev => prev || userEmail);
        }
    }, [user]);

    useEffect(() => {
        fetchComments();
        // Periodically refresh comments every 15s
        const timer = setInterval(fetchComments, 15000);
        return () => clearInterval(timer);
    }, [projectId]);

    const handleSubmit = async () => {
        if (!user) {
            onRequireSignIn?.();
            return;
        }
        if (!name.trim() || !text.trim() || submitting) return;
        setSubmitting(true);
        setErrorMsg(null);

        try {
            const resolvedEmail = email.trim() ||
                `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${Date.now()}@comment.anonymous`;

            await apiClient.post(`/api/public/projects/${projectId}/feedback`, {
                name: name.trim(),
                email: resolvedEmail,
                feedbackText: text.trim(),
                feedbackSource: "Comment",
            });

            setText("");
            await fetchComments();
        } catch (err) {
            console.error("Exception posting comment:", err);
            setErrorMsg(err instanceof Error && !err.message.startsWith("Request failed") ? err.message : "Could not post your comment. Please try again.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <section aria-labelledby="comments-title" className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-8">
            <SectionTitle id="comments-title" icon={MessageSquare}>Comments ({comments.length})</SectionTitle>

            {user ? (
                <form
                    className="mt-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        handleSubmit();
                    }}
                >
                    {!accountName && (
                        <Input
                            aria-label="Your name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Your name"
                            className="mb-2"
                        />
                    )}
                    <Textarea
                        aria-label="Your comment"
                        rows={2}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Write a comment"
                    />
                    {errorMsg && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{errorMsg}</p>}
                    <div className="mt-3 flex justify-end">
                        <Button type="submit" variant="secondary" disabled={!name.trim() || !text.trim() || submitting}>
                            {submitting ? "Posting" : "Post comment"}
                        </Button>
                    </div>
                </form>
            ) : (
                <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-muted p-4 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-sm">Sign in to leave a comment.</span>
                    <Button type="button" variant="outline" onClick={onRequireSignIn}>Sign in</Button>
                </div>
            )}

            {comments.length === 0 ? (
                <p className="py-8 text-center text-base text-muted-foreground">No comments yet.</p>
            ) : (
                <ul className="mt-2 divide-y divide-border">
                    {comments.map((comment) => (
                        <li key={comment.id} className="flex gap-3 py-5">
                            <Avatar name={comment.name} />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold">{comment.name}</p>
                                <p className="text-[13px] text-muted-foreground">{timeAgo(comment.timestamp)}</p>
                                <p className="mt-2 whitespace-pre-wrap break-words text-base leading-relaxed">{comment.text}</p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
};

export default CommentSection;
