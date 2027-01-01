import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronDown, ChevronUp, Loader2, Pencil, Plus, Save, Trash2, Users } from "lucide-react";
import { Field } from "@/components/auth/AuthParts";
import { SectionTitle } from "@/components/feed/FeedParts";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface TagItem {
  id: string;
  label: string;
  priority: number;
  color?: string;
}

interface SpotlightTagConfigProps {
  interestTags: TagItem[];
  setInterestTags: (tags: TagItem[]) => void;
  onSaveTags?: (tags: TagItem[]) => Promise<void> | void;
  isSaving?: boolean;
}

export default function SpotlightTagConfig({
  interestTags = [],
  setInterestTags,
  onSaveTags,
  isSaving = false,
}: SpotlightTagConfigProps) {
  const [newTagInput, setNewTagInput] = useState("");
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const handleAddTag = async () => {
    const trimmed = newTagInput.trim();
    if (!trimmed) {
      toast.error("Write a reason first.");
      return;
    }

    const currentTags = Array.isArray(interestTags) ? interestTags : [];
    const exists = currentTags.some(
      (t) => (t.label || "").trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      toast.error(`"${trimmed}" is already there.`);
      return;
    }

    const newTag: TagItem = {
      id: "tag-" + Date.now(),
      label: trimmed,
      priority: currentTags.length + 1,
    };

    const updated = [...currentTags, newTag];
    setInterestTags(updated);
    setNewTagInput("");

    if (onSaveTags) {
      try {
        await onSaveTags(updated);
      } catch (e) {
        console.error("Failed to auto-save added tag:", e);
      }
    } else {
      toast.success("Added.");
    }
  };

  const handleSaveEdit = async (idx: number) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditingTagId(null);
      return;
    }

    const currentTags = Array.isArray(interestTags) ? [...interestTags] : [];
    currentTags[idx] = { ...currentTags[idx], label: trimmed };
    setInterestTags(currentTags);
    setEditingTagId(null);

    if (onSaveTags) {
      try {
        await onSaveTags(currentTags);
      } catch (e) {
        console.error("Failed to auto-save edited tag:", e);
      }
    } else {
      toast.success("Saved.");
    }
  };

  const handleMoveTag = async (idx: number, direction: "up" | "down") => {
    const currentTags = Array.isArray(interestTags) ? [...interestTags] : [];
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentTags.length) return;

    const temp = currentTags[idx];
    currentTags[idx] = currentTags[targetIdx];
    currentTags[targetIdx] = temp;
    const reordered = currentTags.map((t, i) => ({ ...t, priority: i + 1 }));
    setInterestTags(reordered);

    if (onSaveTags) {
      try {
        await onSaveTags(reordered);
      } catch (e) {
        console.error("Failed to auto-save reordered tags:", e);
      }
    }
  };

  const handleDeleteTag = async (idx: number) => {
    const currentTags = Array.isArray(interestTags) ? [...interestTags] : [];
    const filtered = currentTags.filter((_, i) => i !== idx);
    const reordered = filtered.map((t, i) => ({ ...t, priority: i + 1 }));
    setInterestTags(reordered);

    if (onSaveTags) {
      try {
        await onSaveTags(reordered);
      } catch (e) {
        console.error("Failed to auto-save deleted tag:", e);
      }
    } else {
      toast.success("Deleted.");
    }
  };

  return (
    <section aria-labelledby="tags-title" className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle icon={Users} id="tags-title">
          Why are people interested?
        </SectionTitle>
        {onSaveTags && (
          <Button type="button" variant="outline" onClick={() => onSaveTags(interestTags)} disabled={isSaving}>
            {isSaving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save className="text-icon" aria-hidden="true" />} Save
          </Button>
        )}
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">People pick one of these when they show interest. Put the most useful one first.</p>

      <ol className="mt-4 divide-y divide-border">
        {interestTags.map((tag, idx) => {
          const isEditingThis = editingTagId === `tag-${tag.id || idx}`;
          return (
            <li key={tag.id || idx} className="flex flex-wrap items-center gap-3 py-2">
              <span aria-hidden="true" className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold', idx === 0 ? 'bg-brand text-brand-foreground' : 'bg-tint text-link')}>
                {idx + 1}
              </span>
              {isEditingThis ? (
                <>
                  <Input
                    aria-label="Reason"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    className="h-11 min-w-0 flex-1 text-base"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveEdit(idx);
                      }
                    }}
                  />
                  <Button type="button" onClick={() => handleSaveEdit(idx)}>
                    Save
                  </Button>
                </>
              ) : (
                <>
                  <span className="min-w-[8rem] flex-1 break-words font-bold">{tag.label}</span>
                  <span className="ml-auto flex">
                    <Button type="button" variant="ghost" size="icon" disabled={idx === 0} onClick={() => handleMoveTag(idx, "up")} aria-label={`Move ${tag.label} up`}>
                      <ChevronUp aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" disabled={idx === interestTags.length - 1} onClick={() => handleMoveTag(idx, "down")} aria-label={`Move ${tag.label} down`}>
                      <ChevronDown aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Change ${tag.label}`}
                      onClick={() => {
                        setEditingTagId(`tag-${tag.id || idx}`);
                        setEditingName(tag.label);
                      }}
                    >
                      <Pencil className="text-icon" aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="text-destructive" aria-label={`Delete ${tag.label}`} onClick={() => handleDeleteTag(idx)}>
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ol>
      {interestTags.length === 0 && <p className="text-[15px] text-muted-foreground">None yet.</p>}

      <div className="mt-4 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <Field
            label="Add another"
            placeholder="Partner"
            value={newTagInput}
            onChange={(e) => setNewTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
          />
        </div>
        <Button type="button" className="h-12" onClick={handleAddTag} disabled={!newTagInput.trim() || isSaving}>
          <Plus aria-hidden="true" /> Add
        </Button>
      </div>
    </section>
  );
}
