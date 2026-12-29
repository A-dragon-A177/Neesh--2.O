import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Link2, ExternalLink, Unlink, Search, Beaker, Lightbulb, Wrench } from "lucide-react";
import type { LinkedProject } from "@/hooks/useProjectLinks";

const LINK_TYPE_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
    RESEARCH: {
        label: "Research",
        color: "text-blue-400",
        bg: "bg-blue-500/15 border-blue-500/30",
        icon: <Beaker className="w-3 h-3" />,
    },
    USECASE: {
        label: "Use Case",
        color: "text-emerald-400",
        bg: "bg-emerald-500/15 border-emerald-500/30",
        icon: <Lightbulb className="w-3 h-3" />,
    },
    SOLUTION: {
        label: "Solution",
        color: "text-purple-400",
        bg: "bg-purple-500/15 border-purple-500/30",
        icon: <Wrench className="w-3 h-3" />,
    },
};

interface LinkedProjectsSectionProps {
    linkedProjects: LinkedProject[];
    loading: boolean;
    onUnlink: (linkId: string) => void;
}

const LinkedProjectsSection = ({ linkedProjects, loading, onUnlink }: LinkedProjectsSectionProps) => {
    const navigate = useNavigate();

    if (loading) {
        return (
            <div className="border border-border bg-card">
                <div className="p-6">
                    <div className="flex items-center gap-2 mb-4">
                        <Link2 className="w-5 h-5 text-primary" />
                        <h2 className="text-lg font-semibold text-foreground">Linked Projects</h2>
                    </div>
                    <div className="animate-pulse space-y-3">
                        <div className="h-16 bg-muted rounded" />
                        <div className="h-16 bg-muted rounded" />
                    </div>
                </div>
            </div>
        );
    }

    if (linkedProjects.length === 0) {
        return (
            <div className="border border-dashed border-border bg-brand-soft rounded-xl p-5 font-sans">
                <div className="flex items-center gap-2 mb-2">
                    <Link2 className="w-4 h-4 text-link" />
                    <h2 className="text-sm font-bold text-slate-900 font-display">Linked Development Projects</h2>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                    No linked projects yet. Click the "Link Repo / Project" button above to connect related projects and enable knowledge sharing.
                </p>
            </div>
        );
    }

    return (
        <div className="border border-slate-200/80 bg-white rounded-xl p-5 font-sans space-y-3">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-link" />
                    <h2 className="text-sm font-bold text-slate-900 font-display">Linked Projects</h2>
                    <span className="text-xs font-bold text-foreground bg-brand-soft border border-border px-2 py-0.5 rounded-full font-sans">
                        {linkedProjects.length}
                    </span>
                </div>
                <p className="text-xs text-slate-400 font-medium font-sans">
                    Knowledge is shared across linked projects
                </p>
            </div>

            <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {linkedProjects.map((project) => {
                    const typeConfig = LINK_TYPE_CONFIG[project.linkType] || LINK_TYPE_CONFIG.RESEARCH;

                    return (
                        <div
                            key={project.linkId}
                            className="group flex items-center justify-between p-3 rounded-xl border border-slate-200/70 bg-slate-50/50 hover:bg-muted hover:border-border transition-all cursor-pointer"
                            onClick={() => navigate(`/project/${project.projectId}`)}
                        >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="w-8 h-8 rounded-lg bg-brand-soft border border-border flex items-center justify-center flex-shrink-0">
                                    <ExternalLink className="w-4 h-4 text-link" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <h3 className="text-xs font-bold text-slate-900 truncate group-hover:text-link transition-colors font-display">
                                        {project.projectTitle}
                                    </h3>
                                    {project.projectSummary && (
                                        <p className="text-xs text-slate-500 truncate mt-0.5 font-sans">
                                            {project.projectSummary}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                                <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold rounded-full border ${typeConfig.bg} ${typeConfig.color} font-sans`}
                                >
                                    {typeConfig.icon}
                                    {typeConfig.label}
                                </span>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onUnlink(project.linkId);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-all"
                                    title="Unlink project"
                                >
                                    <Unlink className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default LinkedProjectsSection;
