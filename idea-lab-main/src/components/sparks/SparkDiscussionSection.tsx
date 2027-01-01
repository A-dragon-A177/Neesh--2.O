import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '@/lib/api';
import { MessagesSquare, Pencil, Trash2 } from 'lucide-react';
import { Avatar, SectionTitle } from '@/components/feed/FeedParts';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { timeAgo } from '@/lib/timeAgo';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { ReportButton } from '@/components/safety/ReportButton';

export interface SparkCommentItem {
  id: string;
  sparkId: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorUsername: string | null;
  authorAvatarUrl: string | null;
  authorGrade: string | null;
  body: string;
  editedAt: string | null;
  createdAt: string;
  replies: SparkCommentItem[];
}

interface SparkDiscussionSectionProps {
  sparkId: string;
  currentUserId: string | null;
  comments: SparkCommentItem[];
  onChanged: () => Promise<void>;
}

export const SparkDiscussionSection: React.FC<SparkDiscussionSectionProps> = ({
  sparkId,
  currentUserId,
  comments,
  onChanged,
}) => {
  const [newBody, setNewBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalCount = comments.reduce((acc, c) => acc + 1 + (c.replies?.length || 0), 0);

  const handleCreate = async (e: React.FormEvent, parentId?: string) => {
    e.preventDefault();
    const body = (parentId ? replyBody : newBody).trim();
    if (body.length < 2) {
      setErrorMsg('Comment must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiClient.post(`/api/sparks/${sparkId}/comments`, {
        body,
        ...(parentId ? { parentId } : {}),
      });
      if (parentId) {
        setReplyBody('');
        setReplyTargetId(null);
      } else {
        setNewBody('');
      }
      await onChanged();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not post comment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSave = async (commentId: string) => {
    const trimmed = editBody.trim();
    if (trimmed.length < 2) {
      setErrorMsg('Comment must be at least 2 characters.');
      return;
    }
    setBusyId(commentId);
    setErrorMsg(null);
    try {
      await apiClient.patch(`/api/sparks/${sparkId}/comments/${commentId}`, { body: trimmed });
      setEditingId(null);
      setEditBody('');
      await onChanged();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update comment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (commentId: string) => {
    setBusyId(commentId);
    setErrorMsg(null);
    try {
      await apiClient.delete(`/api/sparks/${sparkId}/comments/${commentId}`);
      await onChanged();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete comment.');
    } finally {
      setBusyId(null);
    }
  };

  const renderAuthor = (c: SparkCommentItem) => (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Avatar name={c.authorName} src={c.authorAvatarUrl} className="h-8 w-8" />
      <span className="text-sm font-semibold">{c.authorName}</span>
      {c.authorGrade && <PioneerGradeBadge grade={(c.authorGrade as PioneerGrade) || 'NEW'} size="sm" />}
      <span className="text-[13px] text-muted-foreground">
        {timeAgo(c.createdAt)}
        {c.editedAt && ', edited'}
      </span>
    </div>
  );

  const renderOwnTools = (c: SparkCommentItem, kind: 'comment' | 'reply') => (
    <div className="-mr-2 flex shrink-0">
      <button
        type="button"
        onClick={() => {
          setEditingId(c.id);
          setEditBody(c.body);
        }}
        className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={`Edit ${kind}`}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        disabled={busyId === c.id}
        onClick={() => handleDelete(c.id)}
        className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-red-700 disabled:opacity-50"
        aria-label={`Delete ${kind}`}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );

  const renderBody = (c: SparkCommentItem, kind: 'comment' | 'reply') =>
    editingId === c.id ? (
      <div className="mt-2">
        <Textarea aria-label={`Your ${kind}`} rows={2} maxLength={1500} value={editBody} onChange={(e) => setEditBody(e.target.value)} />
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setEditingId(null)}>
            Cancel
          </Button>
          <Button type="button" disabled={busyId === c.id} onClick={() => handleEditSave(c.id)}>
            Save
          </Button>
        </div>
      </div>
    ) : (
      <p className="mt-2 whitespace-pre-wrap break-words text-base leading-relaxed">{c.body}</p>
    );

  return (
    <section aria-labelledby="discussion-title" className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-8">
      <SectionTitle id="discussion-title" icon={MessagesSquare}>Discussion ({totalCount})</SectionTitle>
      <p className="mt-1 text-sm text-muted-foreground">Open to every member. Comments do not count towards a Spotlight.</p>

      {errorMsg && (
        <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-800">
          {errorMsg}
        </p>
      )}

      {currentUserId ? (
        <form onSubmit={(e) => handleCreate(e)} className="mt-5">
          <Textarea
            aria-label="Your comment"
            rows={2}
            maxLength={1500}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Ask a question or share a thought"
          />
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-[13px] text-muted-foreground">{newBody.trim().length} of 1500</span>
            <Button type="submit" variant="secondary" disabled={submitting || newBody.trim().length < 2}>
              {submitting ? 'Posting' : 'Post comment'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-muted p-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm">Sign in to join the Spark discussion.</span>
          <Button asChild variant="outline">
            <Link to={`/login?returnTo=${encodeURIComponent(`/spark/${sparkId}`)}`}>Sign in</Link>
          </Button>
        </div>
      )}

      {comments.length === 0 ? (
        <p className="py-8 text-center text-base text-muted-foreground">No comments yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {comments.map((comment) => {
            const isAuthor = Boolean(currentUserId && comment.authorId === currentUserId);
            return (
              <li key={comment.id} className="py-5">
                <div className="flex items-start justify-between gap-2">
                  {renderAuthor(comment)}
                  {!isAuthor && <ReportButton targetType="COMMENT" targetId={comment.id} blockUserId={comment.authorId} />}
                  {isAuthor && editingId !== comment.id && renderOwnTools(comment, 'comment')}
                </div>
                {renderBody(comment, 'comment')}

                {/* Replies go one level deep, so a reply has no Reply button of its own. */}
                {comment.replies && comment.replies.length > 0 && (
                  <ul className="mt-4 space-y-4 border-l-2 border-border pl-4">
                    {comment.replies.map((reply) => (
                      <li key={reply.id}>
                        <div className="flex items-start justify-between gap-2">
                          {renderAuthor(reply)}
                          {currentUserId && reply.authorId === currentUserId && editingId !== reply.id && renderOwnTools(reply, 'reply')}
                        </div>
                        {renderBody(reply, 'reply')}
                      </li>
                    ))}
                  </ul>
                )}

                {currentUserId && replyTargetId !== comment.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTargetId(comment.id);
                      setReplyBody('');
                    }}
                    className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-link hover:underline"
                  >
                    Reply
                  </button>
                )}

                {replyTargetId === comment.id && (
                  <form onSubmit={(e) => handleCreate(e, comment.id)} className="mt-3">
                    <Textarea aria-label={`Reply to ${comment.authorName}`} rows={2} maxLength={1500} autoFocus value={replyBody} onChange={(e) => setReplyBody(e.target.value)} placeholder="Write a reply" />
                    <div className="mt-3 flex justify-end gap-2">
                      <Button type="button" variant="ghost" onClick={() => setReplyTargetId(null)}>
                        Cancel
                      </Button>
                      <Button type="submit" disabled={submitting || replyBody.trim().length < 2}>
                        Reply
                      </Button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
