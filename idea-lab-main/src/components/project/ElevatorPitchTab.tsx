import { useState, useRef, useCallback, type ChangeEvent, type DragEvent } from "react";
import { Check, Clapperboard, Clock, Loader2, Megaphone, Save, Trash2, Upload, Video } from "lucide-react";
import { PageHero, Tag } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { usePromotions } from "@/hooks/usePromotions";
import { uploadDirectToSupabase } from "@/lib/storageDirect";
import { useAuth } from "@/hooks/useAuth";
import type { Project, UpdateProjectInput } from "@/hooks/useProjects";
import { cn } from "@/lib/utils";

interface ElevatorPitchTabProps {
  project: Project;
  projectId: string;
  onUpdate: (id: string, input: UpdateProjectInput) => Promise<Project | null>;
}

const MAX_FILE_SIZE_MB = 150;
const MAX_PITCH_DURATION_SECONDS = 300;
const RECOMMENDED_PITCH_MAX_SECONDS = 60;

const ElevatorPitchTab = ({ project, projectId, onUpdate }: ElevatorPitchTabProps) => {
  const { user } = useAuth();
  const { promotions, submitPromotion, removePromotion } = usePromotions();
  const [isPromoting, setIsPromoting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(project.elevator_pitch_url || null);
  const [duration, setDuration] = useState<number | null>(project.elevator_pitch_duration ?? null);
  const [isDirty, setIsDirty] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleFileSelect = useCallback(async (file: File) => {
    // Validate file type
    if (!file.type.startsWith("video/")) {
      toast.error("Choose a video file: MP4, WebM or MOV.");
      return;
    }

    // Validate file size
    const sizeMB = file.size / (1024 * 1024);
    if (sizeMB > MAX_FILE_SIZE_MB) {
      toast.error("This video file is too large. Please choose a smaller video.");
      return;
    }

    // Show local preview immediately and mark as dirty so Save button appears
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setPendingFile(file);
    setIsDirty(true);

    // Check the length before accepting the file
    const tempVideo = document.createElement("video");
    tempVideo.preload = "metadata";
    tempVideo.muted = true;
    tempVideo.src = localUrl;
    tempVideo.onloadedmetadata = () => {
      const dur = Math.round(tempVideo.duration);
      if (Number.isFinite(dur) && dur > MAX_PITCH_DURATION_SECONDS) {
        toast.error("This video is too long. Make it shorter and try again.");
        try { URL.revokeObjectURL(localUrl); } catch { }
        setPreviewUrl(project.elevator_pitch_url || null);
        setDuration(project.elevator_pitch_duration ?? null);
        setPendingFile(null);
        setIsDirty(false);
        return;
      }
      setDuration(dur);
      console.log(`[ElevatorPitch] Video duration detected: ${dur}s`);
    };

    toast.info("Watch it once, then press Save pitch.");
  }, [project.elevator_pitch_url, project.elevator_pitch_duration]);

  const handleDrop = useCallback((e: DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelect(file);
  }, [handleFileSelect]);

  const handleSave = async () => {
    if (duration != null && duration > MAX_PITCH_DURATION_SECONDS) {
      toast.error("This video is too long. Make it shorter and try again.");
      return;
    }

    setSaving(true);
    setUploading(true);
    setUploadProgress(5);
    try {
      let finalUrl = previewUrl;

      // If we have a pending local file, upload directly & instantly to blog-media bucket
      if (pendingFile) {
        const originalSizeMB = (pendingFile.size / (1024 * 1024)).toFixed(1);
        console.log(`[ElevatorPitch] Uploading ${originalSizeMB}MB video...`);
        setUploadProgress(10);

        const ext = pendingFile.name.split(".").pop()?.toLowerCase() || "mp4";
        const ownerPrefix = user?.id ? `${user.id}/` : "";
        const blogPath = `${ownerPrefix}pitches/${projectId}/pitch-${Date.now()}.${ext}`;

        const publicUrl = await uploadDirectToSupabase("blog-media", blogPath, pendingFile, (pct) => {
          // Smooth 10% -> 85% progress mapping during high-speed streaming upload
          setUploadProgress(10 + Math.round(pct * 0.75));
        });

        finalUrl = publicUrl;
        console.log("[ElevatorPitch] Upload completed successfully, URL:", finalUrl);
        setUploadProgress(85);
        setPreviewUrl(finalUrl);
        setPendingFile(null);
      }

      setUploadProgress(90);

      // Save the URL and duration to the project via backend API
      const updatePayload: UpdateProjectInput = {
        elevator_pitch_url: finalUrl,
        elevator_pitch_duration: duration ?? null,
      };
      console.log("[ElevatorPitch] Saving to backend:", updatePayload);

      await onUpdate(projectId, updatePayload);

      setUploadProgress(100);
      setIsDirty(false);

      toast.success("Pitch saved.");
      console.log("[ElevatorPitch] Save complete! Duration:", duration, "URL:", finalUrl);
    } catch (err: any) {
      console.error("[ElevatorPitch] Save failed:", err);
      toast.error(err?.message || "We could not save it. Please try again.");
    } finally {
      setSaving(false);
      setUploading(false);
    }
  };

  const activePromotion = promotions.find(p => p.projectId === projectId && p.status === 'ACTIVE');
  const isPromoted = Boolean(activePromotion);

  const handlePushToEngine = async () => {
    setIsPromoting(true);
    try {
      await submitPromotion(projectId);
      toast.success("Done. People can see it in Pitches now.");
    } catch (err: any) {
      console.error("[ElevatorPitch] Push to engine failed:", err);
      toast.error(err?.message || "We could not promote it. Please try again.");
    } finally {
      setIsPromoting(false);
    }
  };

  const handleRemoveFromEngine = async () => {
    if (!activePromotion) return;
    setIsPromoting(true);
    try {
      const ok = await removePromotion(activePromotion.id);
      if (ok) {
        toast.success("Promotion stopped.");
      } else {
        toast.error("We could not stop it. Please try again.");
      }
    } catch (err: any) {
      console.error("[ElevatorPitch] Remove from engine failed:", err);
      toast.error(err?.message || "We could not stop it. Please try again.");
    } finally {
      setIsPromoting(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    try {
      await onUpdate(projectId, {
        elevator_pitch_url: "",
        elevator_pitch_thumbnail: "",
        elevator_pitch_duration: 0,
      });
      setPreviewUrl(null);
      setDuration(null);
      setIsDirty(false);
      setPendingFile(null);
      toast.success("Pitch deleted.");
    } catch {
      toast.error("We could not delete it. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const durationLabel = duration != null && duration > 0
    ? duration < 60
      ? `${duration}s`
      : `${Math.floor(duration / 60)}m ${duration % 60}s`
    : null;

  const durationWarning = duration != null && duration > RECOMMENDED_PITCH_MAX_SECONDS;

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) handleFileSelect(e.target.files[0]);
    // Lets people choose the same file again.
    e.target.value = "";
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHero icon={Clapperboard} label="Pitch" title="Your Pitch" accent="Video" text="Say who it is for, what it fixes, and what you want to know. 30 to 60 seconds is best." className="mb-0" />

      <input ref={fileInputRef} type="file" accept="video/*" aria-label="Choose a video" className="hidden" onChange={pickFile} />
      <input ref={cameraInputRef} type="file" accept="video/*" capture="user" aria-label="Record a video" className="hidden" onChange={pickFile} />

      {previewUrl ? (
        <section aria-label="Your video" className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-6">
          <video ref={videoRef} src={previewUrl} controls playsInline className="max-h-[480px] w-full rounded-2xl bg-black object-contain" />
          <div className="mt-4 flex flex-wrap gap-2">
            <Tag tone={isDirty ? "blue" : "lime"} icon={isDirty ? undefined : Check}>
              {isDirty ? "Not saved yet" : "Saved"}
            </Tag>
            {durationLabel && <Tag icon={Clock}>{durationLabel}</Tag>}
          </div>
          {durationWarning && <p className="mt-3 text-[15px] text-muted-foreground">This is longer than a minute. Short videos are watched to the end more often.</p>}
          {saving && uploadProgress > 0 && uploadProgress < 100 && (
            <div role="status" className="mt-4">
              <p className="flex justify-between text-[15px] font-semibold">
                <span>{uploadProgress < 80 ? "Uploading" : "Saving"}</span>
                <span className="text-link">{uploadProgress}%</span>
              </p>
              <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          )}
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {isDirty && (
              <Button onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />} {saving ? "Saving..." : "Save pitch"}
              </Button>
            )}
            <Button variant="outline" disabled={saving} onClick={() => cameraInputRef.current?.click()} className="touch-only">
              <Video className="text-icon" aria-hidden="true" /> Record again
            </Button>
            <Button variant="outline" disabled={saving} onClick={() => fileInputRef.current?.click()}>
              <Upload className="text-icon" aria-hidden="true" /> Other video
            </Button>
            <Button variant="outline" disabled={saving} className="border-destructive/40 text-destructive hover:bg-destructive/5" onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden="true" /> Delete
            </Button>
          </div>
        </section>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn("flex flex-col items-center rounded-3xl border-2 border-dashed px-5 py-10 text-center transition-colors sm:py-14", isDragging ? "border-link bg-tint" : "border-link/30 bg-card")}
        >
          <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-2xl border border-link/25 bg-tint text-icon">
            <Video className="h-8 w-8" />
          </span>
          <h2 className="mt-4 text-xl font-extrabold tracking-tight">Add your pitch</h2>
          <p className="mt-1 text-[15px] text-muted-foreground">MP4, WebM or MOV · 30–60 seconds recommended.</p>
          <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Button size="lg" className="touch-only" onClick={() => cameraInputRef.current?.click()}>
              <Video aria-hidden="true" /> Record now
            </Button>
            <Button size="lg" variant="outline" onClick={() => fileInputRef.current?.click()}>
              <Upload className="text-icon" aria-hidden="true" /> Choose a video
            </Button>
          </div>
        </div>
      )}

      {previewUrl && (
        <section aria-labelledby="promote-title" className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 id="promote-title" className="flex flex-wrap items-center gap-3 text-lg font-extrabold">
              Promote it for free {isPromoted && <Tag tone="lime">On</Tag>}
            </h2>
            <p className="mt-1 max-w-md text-[15px] leading-relaxed text-muted-foreground">
              {isPromoted ? "People see it in Pitches and under other Spotlights." : "Show it in Pitches and under other Spotlights. Save it and publish your Spotlight first."}
            </p>
          </div>
          <Button variant="outline" className="shrink-0" onClick={isPromoted ? handleRemoveFromEngine : handlePushToEngine} disabled={isPromoting || (!isPromoted && isDirty)}>
            {isPromoting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Megaphone className="text-icon" aria-hidden="true" />} {isPromoted ? "Stop" : "Promote"}
          </Button>
        </section>
      )}

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this pitch?</DialogTitle>
            <DialogDescription>People will not see the video any more. You can add a new one later.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmDelete(false);
                handleRemove();
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ElevatorPitchTab;
