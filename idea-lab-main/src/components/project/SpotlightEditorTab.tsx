import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  FileText,
  Upload,
  Trash2,
  Plus,
  Image as ImageIcon,
  Video,
  ChevronUp,
  ChevronDown,
  Type,
} from "lucide-react";
import { Eyebrow } from "@/components/feed/FeedParts";
import SpotlightTagConfig, { TagItem } from "./SpotlightTagConfig";

export interface SectionItem {
  id: string;
  title: string;
  content: string;
  type: string;
  sectionTitle?: string;
  imageUrl?: string;
  videoUrl?: string;
  feedbackTitle?: string;
  feedbackDescription?: string;
  feedbackFields?: Array<{
    id: string;
    type: string;
    label: string;
    placeholder?: string;
    required: boolean;
    options?: string[];
    scaleMin?: number;
    scaleMax?: number;
    scaleMinLabel?: string;
    scaleMaxLabel?: string;
  }>;
}

interface SpotlightEditorTabProps {
  projectTitle: string;
  onTitleChange: (newTitle: string) => void;
  coverImage: string | null;
  uploadingCover: boolean;
  onCoverImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveCoverImage: () => void;
  sections: SectionItem[];
  setSections: React.Dispatch<React.SetStateAction<SectionItem[]>>;
  onSectionImageUpload: (sectionId: string, file: File) => void;
  onSectionVideoUpload: (sectionId: string, file: File) => void;
  interestTags: TagItem[];
  setInterestTags: (tags: TagItem[]) => void;
  onSaveTags?: (tags: TagItem[]) => Promise<void> | void;
  isSavingTags?: boolean;
}

/** A file picker that looks like a button and works by touch and keyboard. */
function FileButton({ label, accept, onChange }: { label: string; accept: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-link hover:bg-secondary">
      <Upload className="h-4 w-4 text-icon" aria-hidden="true" /> {label}
      <input type="file" accept={accept} onChange={onChange} className="sr-only" />
    </label>
  );
}

export default function SpotlightEditorTab({
  projectTitle,
  onTitleChange,
  coverImage,
  uploadingCover,
  onCoverImageUpload,
  onRemoveCoverImage,
  sections,
  setSections,
  onSectionImageUpload,
  onSectionVideoUpload,
  interestTags,
  setInterestTags,
  onSaveTags,
  isSavingTags,
}: SpotlightEditorTabProps) {
  const addSection = (type: "text" | "image" | "video") => {
    if (type === "video" && sections.some((s) => s.type === "video")) {
      return;
    }
    const titleMap = {
      text: `Section ${sections.length + 1}`,
      image: `Image ${sections.filter((s) => s.type === "image").length + 1}`,
      video: `Video`,
    };
    const newSection: SectionItem = {
      id: String(Date.now()),
      title: titleMap[type],
      sectionTitle: type === "text" ? titleMap[type] : undefined,
      content: "",
      type,
    };
    setSections([...sections, newSection]);
  };
  const hasVideoSection = sections.some((s) => s.type === "video");

  const moveSection = (index: number, direction: "up" | "down") => {
    if (
      (direction === "up" && index === 0) ||
      (direction === "down" && index === sections.length - 1)
    ) {
      return;
    }
    const newSections = [...sections];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    [newSections[index], newSections[targetIndex]] = [
      newSections[targetIndex],
      newSections[index],
    ];
    setSections(newSections);
  };

  const deleteSection = (sectionId: string) => {
    setSections(sections.filter((s) => s.id !== sectionId));
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Project Header Card */}
      <div className="hero-card rounded-3xl border border-border p-5 shadow-sm sm:p-6">
        <div className="mb-6">
          <Eyebrow icon={FileText} boxed>Spotlight page</Eyebrow>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Edit your <span className="text-link">page</span>
          </h1>
        </div>

        {/* Project Title Input */}
        <div className="space-y-2 mb-6">
          <label htmlFor="spotlight-title" className="text-sm font-semibold">Startup name</label>
          <Input
            value={projectTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            id="spotlight-title"
            className="text-lg font-semibold"
          />
        </div>

        {/* Cover Image Upload */}
        <div className="space-y-2">
          <p className="text-sm font-semibold">Cover picture</p>
          {coverImage ? (
            <div className="space-y-3">
              <img src={coverImage} alt="Cover" className="max-h-[480px] w-full rounded-2xl border border-border bg-muted object-contain" />
              <div className="flex flex-wrap gap-3">
                <FileButton label="Change picture" accept="image/*" onChange={onCoverImageUpload} />
                <Button variant="ghost" onClick={onRemoveCoverImage} className="text-destructive hover:text-destructive">
                  <Trash2 aria-hidden="true" /> Remove
                </Button>
              </div>
            </div>
          ) : (
            <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-link/40 bg-tint/50 p-8 text-center transition-colors focus-within:ring-2 focus-within:ring-link hover:bg-tint">
              <input
                type="file"
                accept="image/*"
                onChange={onCoverImageUpload}
                disabled={uploadingCover}
                className="sr-only"
              />
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-link/25 bg-card">
                <ImageIcon className="h-6 w-6 text-icon" aria-hidden="true" />
              </div>
              <p className="font-semibold text-foreground text-sm mb-1">
                {uploadingCover ? "Uploading" : "Add a cover picture"}
              </p>
              <p className="text-[13px] text-muted-foreground">
                PNG, JPG or WEBP. 1200 by 630 fits best.
              </p>
            </label>
          )}
        </div>
      </div>

      {/* Sections List */}
      <div className="space-y-4">
        {sections.map((section, index) => (
          <div
            key={section.id}
            className="relative rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6"
          >
            {/* Section Controls */}
            <div className="flex items-center justify-between gap-2 mb-4">
              {section.type === "text" && section.id !== "1" && section.id !== "2" ? (
                <Input
                  value={section.sectionTitle ?? section.title}
                  onChange={(e) => {
                    const nextHeading = e.target.value;
                    setSections((prev) =>
                      prev.map((s) =>
                        s.id === section.id ? { ...s, sectionTitle: nextHeading, title: nextHeading } : s
                      )
                    );
                  }}
                  aria-label="Section heading"
                  className="max-w-xs font-semibold"
                />
              ) : (
                <span className="font-bold">
                  {section.sectionTitle || section.title}
                </span>
              )}
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move up: ${section.sectionTitle || section.title}`}
                  disabled={index === 0}
                  onClick={() => moveSection(index, "up")}
                >
                  <ChevronUp className="w-4 h-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move down: ${section.sectionTitle || section.title}`}
                  disabled={index === sections.length - 1}
                  onClick={() => moveSection(index, "down")}
                >
                  <ChevronDown className="w-4 h-4" />
                </Button>
                {section.id !== "1" && section.id !== "2" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${section.sectionTitle || section.title}`}
                    onClick={() => deleteSection(section.id)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>

            {/* Section Content Rendering */}
            {section.type === "feedback" ? (
              <div className="space-y-4">
                <p className="rounded-2xl border border-link/25 bg-tint px-4 py-3 text-sm font-semibold text-link">
                  This is a preview of your feedback form.
                </p>
                <div>
                  <h3 className="text-lg font-bold">{section.feedbackTitle || section.title}</h3>
                  {section.feedbackDescription && (
                    <p className="text-sm text-muted-foreground mt-1">{section.feedbackDescription}</p>
                  )}
                </div>
                <div className="space-y-3 pt-2">
                  {(section.feedbackFields || []).map((field: any, fIdx: number) => (
                    <div key={field.id || fIdx} className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
                      <span className="font-semibold text-foreground">{field.label}</span>
                      <span className="text-muted-foreground ml-2">({field.type})</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : section.type === "image" ? (
              <div className="space-y-3">
                {section.imageUrl || (section.content && (section.content.startsWith("http") || section.content.startsWith("data:") || section.content.startsWith("blob:"))) ? (
                  <>
                    <img
                      src={section.imageUrl || section.content}
                      alt={section.title}
                      className="max-h-[480px] w-full rounded-2xl border border-border bg-muted object-contain"
                    />
                    <FileButton
                      label="Change picture"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onSectionImageUpload(section.id, file);
                      }}
                    />
                  </>
                ) : (
                  <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-link/40 bg-tint/50 p-6 text-center transition-colors focus-within:ring-2 focus-within:ring-link hover:bg-tint">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onSectionImageUpload(section.id, file);
                      }}
                      className="sr-only"
                    />
                    <ImageIcon className="mx-auto mb-2 h-8 w-8 text-icon" aria-hidden="true" />
                    <p className="font-semibold text-foreground text-sm">Add a picture</p>
                  </label>
                )}
              </div>
            ) : section.type === "video" ? (
              <div className="space-y-3">
                {section.videoUrl || (section.content && (section.content.startsWith("http") || section.content.startsWith("data:") || section.content.startsWith("blob:"))) ? (
                  <div className="flex max-h-[620px] min-h-[200px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-black">
                    <video
                      src={section.videoUrl || section.content}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-auto max-h-[600px] object-contain rounded-lg mx-auto"
                    />
                  </div>
                ) : (
                  <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-link/40 bg-tint/50 p-6 text-center transition-colors focus-within:ring-2 focus-within:ring-link hover:bg-tint">
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onSectionVideoUpload(section.id, file);
                      }}
                      className="sr-only"
                    />
                    <Video className="mx-auto mb-2 h-8 w-8 text-icon" aria-hidden="true" />
                    <p className="font-semibold text-foreground text-sm">Add a video</p>
                  </label>
                )}
              </div>
            ) : (
              <Textarea
                value={section.content}
                onChange={(e) => {
                  const val = e.target.value;
                  setSections((prev) =>
                    prev.map((s) => (s.id === section.id ? { ...s, content: val } : s))
                  );
                }}
                aria-label={section.sectionTitle || section.title}
                placeholder="Write this section"
                rows={6}
              />
            )}
          </div>
        ))}
      </div>

      {/* Add Section Button Dropdown */}
      <div className="flex justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <Plus aria-hidden="true" /> Add a section
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center">
            <DropdownMenuItem onClick={() => addSection("text")}>
              <Type className="w-4 h-4 mr-2" /> Text
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => addSection("image")}>
              <ImageIcon className="w-4 h-4 mr-2" /> Picture
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={hasVideoSection}
              onClick={() => addSection("video")}
            >
              <Video className="w-4 h-4 mr-2" /> {hasVideoSection ? "Video (one only)" : "Video"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Tag Priority Config */}
      <SpotlightTagConfig
        interestTags={interestTags}
        setInterestTags={setInterestTags}
        onSaveTags={onSaveTags}
        isSaving={isSavingTags}
      />
    </div>
  );
}
