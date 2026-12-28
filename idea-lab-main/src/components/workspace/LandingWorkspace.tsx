import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Star,
  Clapperboard,
  Users,
  Database,
  Bot,
  ArrowRight,
  FolderOpen,
  Sparkles,
  Loader2,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { useProjects, type Project } from '@/hooks/useProjects';
import { useAuth } from '@/hooks/useAuth';
import ElevatorPitchTab from '@/components/project/ElevatorPitchTab';
import AudienceInsights from '@/components/project/AudienceInsights';
import KnowledgeTab from '@/components/project/KnowledgeTab';
import defaultChatbotAvatar from '@/assets/chatbot-avatar.png';
import { generateShareableUrl } from '@/lib/slugify';

type WorkspaceTab =
  | 'dashboard'
  | 'spotlight'
  | 'elevator-pitches'
  | 'audience-insights'
  | 'knowledge-base'
  | 'chatbot';

const TABS: Array<{ id: WorkspaceTab; label: string; icon: React.ElementType }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'spotlight', label: 'Spotlight', icon: Star },
  { id: 'elevator-pitches', label: 'Elevator Pitches', icon: Clapperboard },
  { id: 'audience-insights', label: 'Audience Insights', icon: Users },
  { id: 'knowledge-base', label: 'Knowledge Base', icon: Database },
  { id: 'chatbot', label: 'Chatbot', icon: Bot },
];

export const LandingWorkspace: React.FC = () => {
  const { user } = useAuth();
  const { projects, loading, error, updateProject } = useProjects();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const selectedProject: Project | null =
    projects.find((p) => p.id === selectedProjectId) || projects[0] || null;

  const renderEmptyProjectCard = (sectionName: string, actionLabel: string, actionTo: string) => (
    <div className="p-8 sm:p-10 text-center border border-dashed border-[#85CED1] rounded-sm bg-[#F6FBFC] space-y-3">
      <FolderOpen className="w-9 h-9 text-[#0E7C86] mx-auto" />
      <h3 className="text-base font-extrabold text-slate-950">
        No project selected for {sectionName}
      </h3>
      <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
        {user
          ? 'Create a Spotlight project from your Dashboard or graduate a Spark after 5 Explorer responses to manage it right here.'
          : 'You are previewing the unified workspace without a sign-in gate. Create or select a project in the Dashboard to load live data.'}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          to={actionTo}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold transition-colors"
        >
          {actionLabel} <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <Link
          to="/onboarding/founder"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm border border-slate-300 bg-white hover:border-[#0E7C86] text-slate-900 text-xs font-bold transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Post a Spark
        </Link>
      </div>
    </div>
  );

  return (
    <section
      id="workspace"
      className="relative py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-[#0E7C86] mb-1">
            <Sparkles className="w-3.5 h-3.5" /> Unified Workspace
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950">
            Everything in One Place
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Switch between Dashboard, Spotlight, Elevator Pitches, Audience Insights, Knowledge Base, and Chatbot directly from the landing page.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {projects.length > 0 && (
            <select
              aria-label="Select project"
              value={selectedProject?.id || ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-9 px-3 rounded-sm border border-[#85CED1] bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0E7C86]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          )}
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-sm bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
          >
            Full Dashboard <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* 1-Click Tab Switcher */}
      <div
        role="tablist"
        aria-label="Workspace sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-5 border-b border-slate-200"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm text-xs font-extrabold whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'bg-[#85CED1] text-slate-950 shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:bg-[#85CED1]/15 hover:text-slate-950 border border-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="bg-white border border-[#85CED1]/70 rounded-sm p-5 sm:p-6 shadow-[0_10px_28px_rgba(133,206,209,0.12)] min-h-[260px]">
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#0E7C86]" /> Loading workspace...
          </div>
        ) : activeTab === 'dashboard' ? (
          <div className="space-y-5">
            {error && (
              <div className="p-3 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { title: 'Sparks Feed', desc: 'Browse & post startup Sparks', to: '/sparks' },
                { title: 'Spotlights', desc: 'Browse all Spotlight folders', to: '/spotlight' },
                { title: 'Pitch Reels', desc: 'Watch 30–60s elevator pitches', to: '/pitch' },
                { title: 'Founder Dashboard', desc: 'Manage your Sparks & invites', to: '/dashboard/founder' },
                { title: 'Explorer Dashboard', desc: 'Track reviews & Huddles', to: '/dashboard/explorer' },
                { title: 'Full Project Console', desc: 'Open all Spotlight tools', to: '/dashboard' },
                { title: 'Search Startups', desc: 'Ask across founder content', to: '/search' },
              ].map((card) => (
                <Link
                  key={card.to}
                  to={card.to}
                  className="p-4 rounded-sm border border-slate-200 hover:border-[#85CED1] bg-slate-50/60 hover:bg-[#F6FBFC] transition-colors group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-slate-950">{card.title}</span>
                    <ArrowRight className="w-4 h-4 text-[#0E7C86] group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{card.desc}</p>
                </Link>
              ))}
            </div>

            {projects.length > 0 ? (
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Your Projects ({projects.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {projects.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => setSelectedProjectId(p.id)}
                      className={`p-4 rounded-sm border cursor-pointer transition-colors ${
                        selectedProject?.id === p.id
                          ? 'border-[#0E7C86] bg-[#85CED1]/10'
                          : 'border-slate-200 hover:border-[#85CED1]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-slate-950 truncate">
                          {p.title}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-sm bg-slate-100 text-slate-600">
                          {p.status}
                        </span>
                      </div>
                      {p.one_line_summary && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {p.one_line_summary}
                        </p>
                      )}
                      <div className="flex items-center gap-3 mt-3 text-[11px] font-bold">
                        <Link
                          to={`/project/${p.id}`}
                          className="text-[#0E7C86] hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Open Project →
                        </Link>
                        <Link
                          to={`/project/${p.id}/preview`}
                          className="text-slate-600 hover:text-slate-950"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Preview
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              renderEmptyProjectCard('Dashboard', 'Open Full Dashboard', '/dashboard')
            )}
          </div>
        ) : activeTab === 'spotlight' ? (
          selectedProject ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <span className="text-[11px] font-bold uppercase text-[#0E7C86]">
                    {selectedProject.industry || 'Spotlight'}
                  </span>
                  <h3 className="text-xl font-extrabold text-slate-950">{selectedProject.title}</h3>
                  {selectedProject.one_line_summary && (
                    <p className="text-xs text-slate-600 mt-1">{selectedProject.one_line_summary}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/project/${selectedProject.id}?tab=blog`}
                    className="px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
                  >
                    Edit Spotlight Page
                  </Link>
                  <Link
                    to={`/project/${selectedProject.id}/preview`}
                    className="px-4 py-2 rounded-sm border border-slate-300 bg-white text-slate-900 text-xs font-bold hover:border-[#0E7C86]"
                  >
                    Preview
                  </Link>
                  {selectedProject.status === 'PUBLISHED' && (
                    <Link
                      to={new URL(generateShareableUrl(selectedProject.id, selectedProject.title)).pathname}
                      className="px-4 py-2 rounded-sm bg-slate-950 text-white text-xs font-bold"
                    >
                      Live Page →
                    </Link>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-600">
                Status: <strong className="text-slate-900">{selectedProject.status}</strong>. Use the Spotlight editor to update sections, media, and publish controls.
              </p>
            </div>
          ) : (
            renderEmptyProjectCard('Spotlight', 'Browse Live Spotlights', '/spotlight')
          )
        ) : activeTab === 'elevator-pitches' ? (
          selectedProject ? (
            <ElevatorPitchTab
              project={selectedProject}
              projectId={selectedProject.id}
              onUpdate={updateProject}
            />
          ) : (
            renderEmptyProjectCard('Elevator Pitches', 'Watch Pitch Reels', '/spotlight')
          )
        ) : activeTab === 'audience-insights' ? (
          selectedProject ? (
            <AudienceInsights projectId={selectedProject.id} />
          ) : (
            renderEmptyProjectCard('Audience Insights', 'Open Full Dashboard', '/dashboard')
          )
        ) : activeTab === 'knowledge-base' ? (
          selectedProject ? (
            <KnowledgeTab
              projectId={selectedProject.id}
              kbSearchableInSearch={Boolean(selectedProject.kb_searchable_in_search)}
            />
          ) : (
            renderEmptyProjectCard('Knowledge Base', 'Open Full Dashboard', '/dashboard')
          )
        ) : (
          <div className="py-8 text-center space-y-4 max-w-lg mx-auto">
            <img
              src={defaultChatbotAvatar}
              alt="Chatbot"
              className="w-20 h-20 mx-auto object-contain"
            />
            <h3 className="text-xl font-extrabold text-slate-950">Startup AI Chatbot</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Test how visitors chat with your startup using your Spotlight page and Knowledge Base documents.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {selectedProject ? (
                <>
                  <Link
                    to={`/project/${selectedProject.id}?tab=chatbot`}
                    className="px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
                  >
                    Open Chatbot Studio
                  </Link>
                  <Link
                    to={`/project/${selectedProject.id}/preview`}
                    className="px-5 py-2.5 rounded-sm border border-slate-300 bg-white text-slate-900 text-xs font-bold hover:border-[#0E7C86]"
                  >
                    Test Live Preview
                  </Link>
                </>
              ) : (
                <Link
                  to="/dashboard"
                  className="px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
                >
                  Select a Project in Dashboard
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default LandingWorkspace;
