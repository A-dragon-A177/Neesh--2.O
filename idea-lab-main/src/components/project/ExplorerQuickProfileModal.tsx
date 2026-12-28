import React from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  User,
  Star,
  Award,
  MessageSquare,
  Bookmark,
  ExternalLink,
  Tag,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';

export interface AudienceExplorerEntry {
  id: string;
  name: string;
  email?: string | null;
  occupation?: string | null;
  userId?: string | null;
  explorerId?: string | null;
  username?: string | null;
  grade?: PioneerGrade | string | null;
  bio?: string | null;
  domainName?: string | null;
  roleTitle?: string | null;
  roleCompany?: string | null;
  roleStatus?: string | null;
  assistsCount?: number;
  huddlesCount?: number;
  interactionCount?: number;
  avgRating?: number | null;
  hasInteracted?: boolean;
  hasExplicitIntent?: boolean;
  interestTagLabel?: string | null;
  interestOtherText?: string | null;
  interestedAt?: string | null;
  feedbackText?: string | null;
  feedbackSubmittedAt?: string | null;
  totalQuestions?: number;
  totalFeedback?: number;
  shortlisted?: boolean;
  accessStatus?: string | null;
  lastSeenAt?: string | null;
}

interface ExplorerQuickProfileModalProps {
  entry: AudienceExplorerEntry | null;
  onClose: () => void;
  onToggleShortlist?: (entry: AudienceExplorerEntry) => void;
  togglingShortlist?: boolean;
}

export const ExplorerQuickProfileModal: React.FC<ExplorerQuickProfileModalProps> = ({
  entry,
  onClose,
  onToggleShortlist,
  togglingShortlist = false,
}) => {
  if (!entry) return null;

  const profileHref = entry.username ? `/explorer/${entry.username}` : null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg bg-white border border-[#85CED1] rounded-sm shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 bg-gradient-to-br from-white via-[#F6FBFC] to-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-full bg-[#85CED1]/25 border border-[#85CED1] flex items-center justify-center text-[#0E7C86] font-extrabold text-lg shrink-0">
              {entry.name ? entry.name.charAt(0).toUpperCase() : <User className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-extrabold text-slate-950 truncate">{entry.name}</h3>
                {entry.grade && <PioneerGradeBadge grade={entry.grade as PioneerGrade} size="sm" />}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {entry.username ? `@${entry.username}` : entry.occupation || 'Spotlight Viewer'}
                {entry.domainName ? ` · ${entry.domainName}` : ''}
              </p>
              {entry.roleTitle && (
                <p className="text-xs font-semibold text-slate-700 mt-0.5 truncate">
                  {entry.roleTitle}
                  {entry.roleCompany ? ` at ${entry.roleCompany}` : ''}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="w-8 h-8 rounded-sm hover:bg-slate-100 flex items-center justify-center text-slate-500 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* About */}
          <div className="p-3.5 rounded-sm bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              About
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              {entry.bio && entry.bio.trim() ? entry.bio : 'No bio added yet.'}
            </p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="p-3 rounded-sm border border-slate-200 bg-white">
              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center justify-center gap-1">
                <Award className="w-3 h-3 text-[#0E7C86]" /> Signatures
              </div>
              <div className="text-lg font-black text-slate-950 mt-0.5">{entry.assistsCount ?? 0}</div>
            </div>
            <div className="p-3 rounded-sm border border-slate-200 bg-white">
              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center justify-center gap-1">
                <MessageSquare className="w-3 h-3 text-[#0E7C86]" /> Huddles
              </div>
              <div className="text-lg font-black text-slate-950 mt-0.5">{entry.huddlesCount ?? 0}</div>
            </div>
            <div className="p-3 rounded-sm border border-slate-200 bg-white">
              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center justify-center gap-1">
                <Star className="w-3 h-3 text-amber-500" /> Rating
              </div>
              <div className="text-lg font-black text-slate-950 mt-0.5">
                {entry.avgRating !== null && entry.avgRating !== undefined && entry.avgRating > 0
                  ? Number(entry.avgRating).toFixed(2)
                  : '—'}
              </div>
            </div>
          </div>

          {/* Spotlight interaction details */}
          <div className="p-3.5 rounded-sm border border-[#85CED1]/60 bg-[#F6FBFC] space-y-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0E7C86] flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Activity on This Spotlight
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {entry.hasExplicitIntent && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
                  <CheckCircle2 className="w-3 h-3" /> Marked Interested
                </span>
              )}
              {entry.interestTagLabel && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-white border border-[#85CED1] text-[#0E7C86] font-bold">
                  <Tag className="w-3 h-3" /> {entry.interestTagLabel}
                </span>
              )}
              {(entry.totalQuestions || 0) > 0 && (
                <span className="px-2 py-0.5 rounded-sm bg-white border border-slate-200 text-slate-700 font-semibold">
                  {entry.totalQuestions} Chatbot Qs
                </span>
              )}
              {(entry.totalFeedback || 0) > 0 && (
                <span className="px-2 py-0.5 rounded-sm bg-white border border-slate-200 text-slate-700 font-semibold">
                  {entry.totalFeedback} Feedback
                </span>
              )}
              {entry.accessStatus && entry.accessStatus !== 'NONE' && (
                <span className="px-2 py-0.5 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                  Access: {entry.accessStatus}
                </span>
              )}
            </div>
            {entry.feedbackText && (
              <p className="text-xs text-slate-700 pt-1 border-t border-[#85CED1]/30 whitespace-pre-wrap">
                {entry.feedbackText}
              </p>
            )}
            {entry.interestOtherText && (
              <p className="text-xs text-slate-600 italic">&ldquo;{entry.interestOtherText}&rdquo;</p>
            )}
            {entry.lastSeenAt && (
              <p className="text-[10px] text-slate-500">
                Last active: {new Date(entry.lastSeenAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          {onToggleShortlist ? (
            <button
              type="button"
              disabled={togglingShortlist}
              onClick={() => onToggleShortlist(entry)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm text-xs font-extrabold border transition-colors ${
                entry.shortlisted
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-white border-slate-300 text-slate-900 hover:border-[#0E7C86]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${entry.shortlisted ? 'fill-emerald-600 text-emerald-600' : ''}`} />
              {entry.shortlisted ? 'Saved in Shortlist' : 'Save to Shortlist'}
            </button>
          ) : <div />}

          <div className="flex items-center gap-2">
            {profileHref && (
              <Link
                to={profileHref}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold transition-colors"
              >
                Full Profile <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExplorerQuickProfileModal;
