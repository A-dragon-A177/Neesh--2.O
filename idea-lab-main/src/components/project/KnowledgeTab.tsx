import { Field } from "@/components/auth/AuthParts";
import { Chip, PageHero, SectionTitle, Tag } from "@/components/feed/FeedParts";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { AlertTriangle, Bot, CheckCircle2, Database, FileText, FolderOpen, Loader2, Pencil, RefreshCw, Trash2, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDocuments } from "@/hooks/useDocuments";
import ChatbotCreditsGate, { type ChatbotCreditsStatus } from "@/components/project/ChatbotCreditsGate";

interface KnowledgeTabProps {
  projectId: string;
  kbSearchableInSearch?: boolean;
  onToggleKbSearchable?: (enabled: boolean) => Promise<void> | void;
}

export default function KnowledgeTab({ projectId, kbSearchableInSearch = false, onToggleKbSearchable }: KnowledgeTabProps) {
  const {
    documents,
    uploading,
    uploadDocument,
    uploadPastedText,
    retryDocument,
    deleteDocument: removeDocument,
    renameDocument,
    refreshKnowledge,
  } = useDocuments(projectId);

  const [uploadingFile, setUploadingFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [credits, setCredits] = useState<ChatbotCreditsStatus | null>(null);
  const isLocked = !credits?.unlocked;

  // Simulated live progress timer when uploading is active
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (uploading) {
      setUploadProgress(15);
      timer = setInterval(() => {
        setUploadProgress((prev) => {
          if (prev >= 92) return 92;
          return prev + Math.floor(Math.random() * 10) + 4;
        });
      }, 300);
    } else {
      if (uploadProgress > 0) {
        setUploadProgress(100);
        const timeout = setTimeout(() => {
          setUploadingFile(null);
          setUploadProgress(0);
        }, 800);
        return () => clearTimeout(timeout);
      }
    }
    return () => clearInterval(timer);
  }, [uploading]);

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadingFile(file);
      await uploadDocument(file);
    }
    e.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!uploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (uploading) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      setUploadingFile(file);
      await uploadDocument(file);
    }
  };

  const handleRefreshKnowledge = async () => {
    setIsRefreshing(true);
    try {
      await refreshKnowledge();
    } catch (err) {
      console.error("Error refreshing knowledge:", err);
    } finally {
      setIsRefreshing(false);
    }
  };

  const startEditingDoc = (doc: (typeof documents)[0]) => {
    setEditingDocId(doc.id);
    setEditingName(doc.original_filename);
  };

  const saveDocName = async () => {
    if (editingDocId && editingName.trim()) {
      await renameDocument(editingDocId, editingName.trim());
    }
    setEditingDocId(null);
    setEditingName("");
  };

  const deleteDoc = async (docId: string) => {
    await removeDocument(docId);
  };

  const handleSavePastedText = async () => {
    if (!pasteText.trim()) return;
    const doc = await uploadPastedText(pasteTitle.trim() || "Pasted text", pasteText.trim());
    if (doc) {
      setPasteTitle("");
      setPasteText("");
      setPasteMode(false);
    }
  };

  const handleRetryDoc = async (docId: string) => {
    setRetryingId(docId);
    try {
      await retryDocument(docId);
    } finally {
      setRetryingId(null);
    }
  };

  const isUploadingActive = uploading || (uploadingFile !== null && uploadProgress < 100);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <PageHero icon={Bot} label="Chatbot" title="Teach Your" accent="Chatbot" text="Upload what it should know. It answers only from these." className="mb-0" />
      <ChatbotCreditsGate projectId={projectId} onStatusChange={setCredits} />

      <section
        aria-labelledby="add-docs"
        {...(isLocked ? { inert: "" } : {})}
        className={cn("rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6", isLocked && "select-none opacity-70 blur-[3px]")}
      >
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <SectionTitle icon={Database} id="add-docs">
            Add documents
          </SectionTitle>
          <div className="flex flex-wrap gap-2">
            <Chip selected={!pasteMode} onClick={() => setPasteMode(false)}>
              <Upload className="h-4 w-4" aria-hidden="true" /> File
            </Chip>
            <Chip selected={pasteMode} onClick={() => setPasteMode(true)}>
              <FileText className="h-4 w-4" aria-hidden="true" /> Text
            </Chip>
          </div>
        </div>

        {pasteMode ? (
          <div className="space-y-5">
            <Field label="Title" value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} placeholder="Prices" disabled={uploading} />
            <div>
              <label htmlFor="paste-text" className="mb-2 block text-sm font-semibold">
                Text
              </label>
              <Textarea id="paste-text" value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Paste prices, common questions, or how it works" rows={7} disabled={uploading} className="text-base leading-relaxed" />
            </div>
            <Button type="button" onClick={handleSavePastedText} disabled={uploading || pasteText.trim().length < 3}>
              {uploading ? "Saving..." : "Save text"}
            </Button>
          </div>
        ) : (
          <>
            <input type="file" id="doc-upload" aria-label="Choose a document" accept=".pdf,.txt,.doc,.docx" onChange={handleDocumentUpload} disabled={isUploadingActive} className="peer sr-only" />
            {isUploadingActive ? (
              <div role="status" className="rounded-2xl border border-link/25 bg-tint p-6">
                <p className="flex items-center gap-3 font-bold">
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-icon" aria-hidden="true" />
                  <span className="min-w-0 break-words">{uploadingFile?.name || "Your document"}</span>
                </p>
                <p className="mt-3 flex justify-between text-[15px]">
                  <span>{uploadProgress < 40 ? "Uploading" : uploadProgress < 85 ? "Reading the text" : uploadProgress < 100 ? "Teaching the chatbot" : "Done"}</span>
                  <strong className="text-link">{Math.min(uploadProgress, 100)}%</strong>
                </p>
                <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-card">
                  <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${Math.min(uploadProgress, 100)}%` }} />
                </div>
              </div>
            ) : (
              <label
                htmlFor="doc-upload"
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                  "flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2",
                  isDragging ? "border-link bg-tint" : "border-link/30 hover:bg-tint/50",
                )}
              >
                <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-2xl border border-link/25 bg-tint text-icon">
                  <Upload className="h-6 w-6" />
                </span>
                <span className="mt-4 text-lg font-extrabold">Choose a file</span>
                <span className="mt-1 text-[15px] text-muted-foreground">PDF, Word or TXT, up to 10 MB</span>
              </label>
            )}
          </>
        )}

        {onToggleKbSearchable && (
          <label className="mt-5 flex cursor-pointer items-center justify-between gap-4 border-t border-border pt-5">
            <span>
              <span className="block font-bold">Show in Neesh search</span>
              <span className="block text-[15px] text-muted-foreground">Turn this on only if anyone may read answers from these files.</span>
            </span>
            <Switch checked={Boolean(kbSearchableInSearch)} onCheckedChange={(checked) => onToggleKbSearchable(checked)} aria-label="Show in Neesh search" />
          </label>
        )}
      </section>

      <section aria-labelledby="your-files" className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle icon={FolderOpen} id="your-files">
            Your files ({documents.length})
          </SectionTitle>
          <Button variant="outline" onClick={handleRefreshKnowledge} disabled={isRefreshing || isUploadingActive}>
            <RefreshCw className={cn("text-icon", isRefreshing && "animate-spin")} aria-hidden="true" /> {isRefreshing ? "Reading..." : "Read them again"}
          </Button>
        </div>
        {documents.length === 0 ? (
          <p className="mt-4 text-[15px] text-muted-foreground">No files yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {documents.map((doc) => (
              <li key={doc.id} className="flex items-start gap-3 py-4">
                <FileText className="mt-1 h-5 w-5 shrink-0 text-icon" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  {editingDocId === doc.id ? (
                    <Input aria-label="File name" value={editingName} onChange={(e) => setEditingName(e.target.value)} onBlur={saveDocName} onKeyDown={(e) => e.key === "Enter" && saveDocName()} autoFocus />
                  ) : (
                    <h3 className="break-words font-bold">{doc.original_filename}</h3>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    {doc.index_status === "FAILED" ? (
                      <span className="flex items-center gap-1.5 font-bold text-destructive">
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Did not work
                      </span>
                    ) : doc.index_status === "PROCESSING" ? (
                      <Tag tone="blue">Reading</Tag>
                    ) : (
                      <Tag tone="lime" icon={CheckCircle2}>
                        Ready
                      </Tag>
                    )}
                    {new Date(doc.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </div>
                  {doc.index_status === "FAILED" && (
                    <div className="mt-3 space-y-3">
                      {doc.index_error && <p className="break-words text-[15px]">{doc.index_error}</p>}
                      <Button type="button" variant="outline" disabled={retryingId === doc.id} onClick={() => handleRetryDoc(doc.id)}>
                        {retryingId === doc.id ? "Trying..." : "Try again"}
                      </Button>
                    </div>
                  )}
                </div>
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon" aria-label={`Rename ${doc.original_filename}`} onClick={() => startEditingDoc(doc)}>
                    <Pencil className="text-icon" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${doc.original_filename}`} className="text-destructive" onClick={() => deleteDoc(doc.id)}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
