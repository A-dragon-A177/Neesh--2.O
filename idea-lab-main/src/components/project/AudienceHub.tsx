import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '@/lib/api';
import { toast } from 'sonner';
import {
  Eye,
  Heart,
  Bookmark,
  MessageSquare,
  HelpCircle,
  Bell,
  BarChart3,
  Loader2,
  User,
  Tag,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import ResponseTab from '@/components/project/ResponseTab';
import NotificationTab from '@/components/project/NotificationTab';
import { VisitorQuestionsPanel } from '@/components/project/VisitorQuestionsPanel';
import AudienceInsights from '@/components/project/AudienceInsights';
import {
  ExplorerQuickProfileModal,
  type AudienceExplorerEntry,
} from '@/components/project/ExplorerQuickProfileModal';

type AudienceSubTab =
  | 'viewers'
  | 'interacted'
  | 'shortlist'
  | 'feedback'
  | 'questions'
  | 'notifications'
  | 'insights';

interface DirectoryResponse {
  viewers: AudienceExplorerEntry[];
  interacted: AudienceExplorerEntry[];
  shortlisted: AudienceExplorerEntry[];
  tags: Array<{ label: string; count: number }>;
}

const SUB_TABS: Array<{ id: AudienceSubTab; label: string; icon: React.ElementType }> = [
  { id: 'viewers', label: 'Viewers', icon: Eye },
  { id: 'interacted', label: 'Interacted', icon: Heart },
  { id: 'shortlist', label: 'Shortlist', icon: Bookmark },
  { id: 'feedback', label: 'Feedback & Responses', icon: MessageSquare },
  { id: 'questions', label: 'Chatbot Q&A', icon: HelpCircle },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
];

export const AudienceHub: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [subTab, setSubTab] = useState<AudienceSubTab>('viewers');
  const [directory, setDirectory] = useState<DirectoryResponse>({
    viewers: [],
    interacted: [],
    shortlisted: [],
    tags: [],
  });
  const [loading, setLoading] = useState(true);
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [selectedEntry, setSelectedEntry] = useState<AudienceExplorerEntry | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!projectId) return;
    try {
      setLoading(true);
      const data = await apiClient.get<DirectoryResponse>(
        `/api/projects/${projectId}/audience-directory`
      );
      setDirectory({
        viewers: data?.viewers || [],
        interacted: data?.interacted || [],
        shortlisted: data?.shortlisted || [],
        tags: data?.tags || [],
      });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load audience directory.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const handleToggleShortlist = async (entry: AudienceExplorerEntry) => {
    const nextVal = !entry.shortlisted;
    setTogglingId(entry.id);
    try {
      await apiClient.post(`/api/projects/${projectId}/audience-directory/shortlist`, {
        memberId: entry.id,
        shortlisted: nextVal,
      });
      toast.success(nextVal ? `Saved ${entry.name} to Shortlist.` : `Removed ${entry.name} from Shortlist.`);
      await loadDirectory();
      setSelectedEntry((prev) =>
        prev && prev.id === entry.id ? { ...prev, shortlisted: nextVal } : prev
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update shortlist.');
    } finally {
      setTogglingId(null);
    }
  };

  const filteredInteracted = useMemo(() => {
    if (!selectedTag) return directory.interacted;
    return directory.interacted.filter((e) => e.interestTagLabel === selectedTag);
  }, [directory.interacted, selectedTag]);

  const renderExplorerRow = (entry: AudienceExplorerEntry, opts?: { showShortlistAction?: boolean; showHuddleAction?: boolean }) => (
    <div
      key={entry.id}
      onClick={() => setSelectedEntry(entry)}
      className="p-4 rounded-sm border border-slate-200 hover:border-[#85CED1] bg-white transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-10 h-10 rounded-full bg-[#85CED1]/20 border border-[#85CED1] flex items-center justify-center text-[#0E7C86] font-extrabold text-sm shrink-0">
          {entry.name ? entry.name.charAt(0).toUpperCase() : <User className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-extrabold text-slate-950 truncate">{entry.name}</span>
            {entry.grade && <PioneerGradeBadge grade={entry.grade as PioneerGrade} size="sm" />}
            {entry.interestTagLabel && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1]/70 text-[#0E7C86] text-[10px] font-bold">
                <Tag className="w-3 h-3" /> {entry.interestTagLabel}
              </span>
            )}
            {entry.hasExplicitIntent && (
              <span className="px-2 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                Interested
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {entry.username ? `@${entry.username}` : entry.occupation || 'Explorer'}
            {entry.domainName ? ` · ${entry.domainName}` : ''}
            {entry.lastSeenAt ? ` · ${new Date(entry.lastSeenAt).toLocaleDateString()}` : ''}
          </div>
          {entry.bio && (
            <p className="text-xs text-slate-600 mt-1 line-clamp-1">{entry.bio}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
        {opts?.showShortlistAction && (
          <button
            type="button"
            disabled={togglingId === entry.id}
            onClick={() => handleToggleShortlist(entry)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-sm text-xs font-bold border transition-colors ${
              entry.shortlisted
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-slate-300 text-slate-800 hover:border-[#0E7C86]'
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${entry.shortlisted ? 'fill-emerald-600 text-emerald-600' : ''}`} />
            {entry.shortlisted ? 'Shortlisted' : 'Save'}
          </button>
        )}

        {opts?.showHuddleAction && entry.username && (
          <Link
            to={`/explorer/${entry.username}`}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" /> Interact / Huddle
          </Link>
        )}

        {entry.username && (
          <Link
            to={`/explorer/${entry.username}`}
            className="p-1.5 rounded-sm border border-slate-200 hover:border-[#85CED1] text-slate-500 hover:text-[#0E7C86]"
            title="Open Explorer Profile"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950">Audience</h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          View everyone who opened your Spotlight or Pitch, filter interacted Explorers by tag, build your shortlist, and reply to feedback &amp; chatbot questions.
        </p>
      </div>

      {/* Sub-tab bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-200">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          const count =
            t.id === 'viewers'
              ? directory.viewers.length
              : t.id === 'interacted'
              ? directory.interacted.length
              : t.id === 'shortlist'
              ? directory.shortlisted.length
              : null;

          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm text-xs font-extrabold whitespace-nowrap shrink-0 transition-all border ${
                active
                  ? 'bg-[#85CED1] text-slate-950 border-[#85CED1] shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-[#85CED1] hover:text-slate-950'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
              {count !== null && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  active ? 'bg-slate-950/15 text-slate-950' : 'bg-slate-100 text-slate-600'
                }`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {subTab === 'viewers' && (
        loading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#0E7C86]" /></div>
        ) : directory.viewers.length === 0 ? (
          <div className="p-10 text-center border border-dashed border-[#85CED1] rounded-sm bg-slate-50 text-xs text-slate-600">
            No Explorer views recorded yet. Share your Spotlight or Pitch reel link to start seeing viewer profiles here.
          </div>
        ) : (
          <div className="space-y-2.5">
            {directory.viewers.map((entry) => renderExplorerRow(entry, { showShortlistAction: true }))}
          </div>
        )
      )}

      {subTab === 'interacted' && (
        <div className="space-y-4">
          {directory.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedTag('')}
                className={`px-3 py-1 rounded-sm text-xs font-bold border ${
                  !selectedTag ? 'bg-slate-950 text-white border-slate-950' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                All Tags ({directory.interacted.length})
              </button>
              {directory.tags.map((tg) => (
                <button
                  key={tg.label}
                  type="button"
                  onClick={() => setSelectedTag(tg.label)}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-sm text-xs font-bold border ${
                    selectedTag === tg.label
                      ? 'bg-[#85CED1] text-slate-950 border-[#0E7C86]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#85CED1]'
                  }`}
                >
                  <Tag className="w-3 h-3" /> {tg.label} ({tg.count})
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#0E7C86]" /></div>
          ) : filteredInteracted.length === 0 ? (
            <div className="p-10 text-center border border-dashed border-[#85CED1] rounded-sm bg-slate-50 text-xs text-slate-600">
              No interacted Explorers match this filter yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredInteracted.map((entry) => renderExplorerRow(entry, { showShortlistAction: true }))}
            </div>
          )}
        </div>
      )}

      {subTab === 'shortlist' && (
        loading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#0E7C86]" /></div>
        ) : directory.shortlisted.length === 0 ? (
          <div className="p-10 text-center border border-dashed border-[#85CED1] rounded-sm bg-slate-50 text-xs text-slate-600 space-y-2">
            <Bookmark className="w-7 h-7 text-[#85CED1] mx-auto" />
            <p className="font-bold text-slate-900">Your Shortlist is empty</p>
            <p>Move promising Explorers from the <strong>Interacted</strong> or <strong>Viewers</strong> tab here to start a conversation or Huddle.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {directory.shortlisted.map((entry) =>
              renderExplorerRow(entry, { showShortlistAction: true, showHuddleAction: true })
            )}
          </div>
        )
      )}

      {subTab === 'feedback' && <ResponseTab projectId={projectId} />}

      {subTab === 'questions' && <VisitorQuestionsPanel projectId={projectId} />}

      {subTab === 'notifications' && <NotificationTab projectId={projectId} />}

      {subTab === 'insights' && <AudienceInsights projectId={projectId} />}

      <ExplorerQuickProfileModal
        entry={selectedEntry}
        onClose={() => setSelectedEntry(null)}
        onToggleShortlist={handleToggleShortlist}
        togglingShortlist={Boolean(selectedEntry && togglingId === selectedEntry.id)}
      />
    </div>
  );
};

export default AudienceHub;
