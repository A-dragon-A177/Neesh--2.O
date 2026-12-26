import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '@/lib/api';
import { MessageSquare, Reply, Pencil, Trash2, Send, AlertCircle, Check, X } from 'lucide-react';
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
    <div className="flex items-center gap-2 flex-wrap">
      {c.authorGrade && (
        <PioneerGradeBadge grade={(c.authorGrade as PioneerGrade) || 'NEW'} size="sm" />
      )}
      <span className="text-xs font-extrabold text-slate-900">{c.authorName}</span>
      {c.editedAt && <span className="text-[10px] text-slate-400">(edited)</span>}
      <span className="text-[11px] text-slate-400">
        {new Date(c.createdAt).toLocaleDateString()}
      </span>
    </div>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-sm p-5 sm:p-8 shadow-sm mb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#0E7C86]" />
            Open Discussion ({totalCount})
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Discussion comments are open to all signed-in members and do not count toward Spotlight (5 rated Explorers) or Signatures.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {currentUserId ? (
        <form onSubmit={(e) => handleCreate(e)} className="mb-6 space-y-2.5">
          <textarea
            rows={3}
            maxLength={1500}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Share a quick thought, question, or observation..."
            className="w-full bg-slate-50 border border-slate-200 rounded-sm p-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86]"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">{newBody.trim().length}/1500</span>
            <button
              type="submit"
              disabled={submitting || newBody.trim().length < 2}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-slate-950 hover:bg-slate-800 text-white text-xs font-extrabold disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Posting...' : 'Post Comment'}
            </button>
          </div>
        </form>
      ) : (
        <div className="mb-6 p-4 rounded-sm bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-slate-600 font-medium">Sign in to join the Spark discussion or reply.</span>
          <Link
            to="/login"
            className="inline-flex items-center justify-center px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
          >
            Sign in to Comment
          </Link>
        </div>
      )}

      {comments.length === 0 ? (
        <div className="text-center py-8 text-slate-500 text-xs">
          No discussion comments yet. Start the conversation above.
        </div>
      ) : (
        <div className="space-y-4">
          {comments.map((comment) => {
            const isAuthor = Boolean(currentUserId && comment.authorId === currentUserId);
            return (
              <div key={comment.id} className="p-4 rounded-sm border border-slate-200 bg-slate-50/60 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  {renderAuthor(comment)}
                  <div className="flex items-center gap-2 shrink-0">
                    {!isAuthor && (
                      <ReportButton targetType="COMMENT" targetId={comment.id} blockUserId={comment.authorId} />
                    )}
                    {isAuthor && editingId !== comment.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(comment.id);
                            setEditBody(comment.body);
                          }}
                          className="text-slate-500 hover:text-[#0E7C86] p-1"
                          aria-label="Edit comment"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === comment.id}
                          onClick={() => handleDelete(comment.id)}
                          className="text-slate-500 hover:text-red-600 p-1 disabled:opacity-50"
                          aria-label="Delete comment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {editingId === comment.id ? (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      maxLength={1500}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-sm p-2 text-xs text-slate-900"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded-sm text-xs text-slate-600"
                      >
                        <X className="w-3 h-3" /> Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === comment.id}
                        onClick={() => handleEditSave(comment.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-[#85CED1] text-slate-950 rounded-sm text-xs font-extrabold"
                      >
                        <Check className="w-3 h-3" /> Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">{comment.body}</p>
                )}

                {currentUserId && replyTargetId !== comment.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTargetId(comment.id);
                      setReplyBody('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0E7C86] hover:underline"
                  >
                    <Reply className="w-3 h-3" /> Reply
                  </button>
                )}

                {replyTargetId === comment.id && (
                  <form onSubmit={(e) => handleCreate(e, comment.id)} className="pt-2 space-y-2 pl-3 border-l-2 border-[#85CED1]">
                    <textarea
                      rows={2}
                      maxLength={1500}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Write a reply..."
                      className="w-full bg-white border border-slate-200 rounded-sm p-2 text-xs text-slate-900"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setReplyTargetId(null)}
                        className="px-2.5 py-1 text-xs border border-slate-200 rounded-sm text-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submitting || replyBody.trim().length < 2}
                        className="px-3 py-1 bg-[#85CED1] text-slate-950 rounded-sm text-xs font-extrabold disabled:opacity-50"
                      >
                        Reply
                      </button>
                    </div>
                  </form>
                )}

                {/* 1-level replies only (no Reply button rendered inside replies) */}
                {comment.replies && comment.replies.length > 0 && (
                  <div className="mt-2 pl-4 border-l-2 border-slate-200 space-y-2.5">
                    {comment.replies.map((reply) => {
                      const isReplyAuthor = Boolean(currentUserId && reply.authorId === currentUserId);
                      return (
                        <div key={reply.id} className="p-3 rounded-sm bg-white border border-slate-200/80 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            {renderAuthor(reply)}
                            {isReplyAuthor && editingId !== reply.id && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(reply.id);
                                    setEditBody(reply.body);
                                  }}
                                  className="text-slate-500 hover:text-[#0E7C86] p-0.5"
                                  aria-label="Edit reply"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === reply.id}
                                  onClick={() => handleDelete(reply.id)}
                                  className="text-slate-500 hover:text-red-600 p-0.5 disabled:opacity-50"
                                  aria-label="Delete reply"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {editingId === reply.id ? (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                maxLength={1500}
                                value={editBody}
                                onChange={(e) => setEditBody(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-300 rounded-sm p-2 text-xs text-slate-900"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-2 py-1 border border-slate-200 rounded-sm text-xs text-slate-600"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === reply.id}
                                  onClick={() => handleEditSave(reply.id)}
                                  className="px-2.5 py-1 bg-[#85CED1] text-slate-950 rounded-sm text-xs font-extrabold"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{reply.body}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
