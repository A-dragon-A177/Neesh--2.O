import { useMemo, useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import { SearchBox } from "@/components/feed/DomainChips";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProjects } from "@/hooks/useProjects";

const LINK_TYPES = [
  { value: "RESEARCH", label: "Research" },
  { value: "USECASE", label: "Use case" },
  { value: "SOLUTION", label: "Solution" },
];

interface LinkProjectModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentProjectId: string;
  alreadyLinkedIds: string[];
  onLinkProject: (linkedProjectId: string, linkType: string) => Promise<boolean>;
}

const LinkProjectModal = ({ open, onOpenChange, currentProjectId, alreadyLinkedIds, onLinkProject }: LinkProjectModalProps) => {
  const { projects, loading } = useProjects();
  const [query, setQuery] = useState("");
  const [types, setTypes] = useState<Record<string, string>>({});
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const choices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter(
      (p) =>
        p.id !== currentProjectId &&
        !alreadyLinkedIds.includes(p.id) &&
        (!q || p.title.toLowerCase().includes(q) || p.one_line_summary?.toLowerCase().includes(q)),
    );
  }, [projects, currentProjectId, alreadyLinkedIds, query]);

  const link = async (id: string) => {
    setLinkingId(id);
    try {
      await onLinkProject(id, types[id] || "RESEARCH");
    } finally {
      setLinkingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Link another startup</DialogTitle>
          <DialogDescription>The chatbots of linked startups can use each other's files.</DialogDescription>
        </DialogHeader>

        <SearchBox label="Search your startups" placeholder="Search your startups" value={query} onChange={setQuery} />

        <div className="max-h-[50dvh] overflow-y-auto">
          {loading ? (
            <div role="status" aria-label="Loading your startups" className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-icon" aria-hidden="true" />
            </div>
          ) : choices.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {query.trim() ? "No startup matches your search." : "You have no other startup to link."}
            </p>
          ) : (
            <ul className="space-y-3">
              {choices.map((p) => (
                <li key={p.id} className="rounded-2xl border border-border p-4">
                  <h3 className="truncate font-bold">{p.title}</h3>
                  {p.one_line_summary && <p className="mt-0.5 truncate text-sm text-muted-foreground">{p.one_line_summary}</p>}
                  <div className="mt-3 flex gap-2">
                    <Select value={types[p.id] || "RESEARCH"} onValueChange={(v) => setTypes((prev) => ({ ...prev, [p.id]: v }))}>
                      <SelectTrigger aria-label={`How ${p.title} is related`} className="h-11 flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LINK_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button onClick={() => link(p.id)} disabled={linkingId === p.id} aria-label={`Link ${p.title}`}>
                      {linkingId === p.id ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                      Link
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default LinkProjectModal;
