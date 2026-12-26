import { useState } from "react";
import { Flag, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import apiClient from "@/lib/api";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

export interface ReportButtonProps {
  targetType: "SPARK" | "COMMENT" | "REEL" | "SPOTLIGHT" | "PROFILE" | "CHAT";
  targetId: string;
  blockUserId?: string | null;
  compact?: boolean;
}

export function ReportButton({ targetType, targetId, blockUserId, compact = true }: ReportButtonProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [blocking, setBlocking] = useState(false);

  if (!user) return null;

  const handleReport = async () => {
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      toast.error("Please describe the issue (at least 5 characters).");
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post("/api/reports", {
        targetType,
        targetId,
        reason: trimmed,
      });
      toast.success("Report submitted for admin review.");
      setReason("");
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBlock = async () => {
    if (!blockUserId) return;
    setBlocking(true);
    try {
      await apiClient.post("/api/blocks", { blockedUserId: blockUserId });
      toast.success("User blocked.");
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Could not block user.");
    } finally {
      setBlocking(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-700 transition-colors"
        aria-label={`Report ${targetType.toLowerCase()}`}
      >
        <Flag className="w-3.5 h-3.5" />
        {!compact && <span>Report</span>}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Report {targetType.toLowerCase()}</DialogTitle>
            <DialogDescription>
              Tell our safety team what violates Neesh guidelines.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Describe the issue (spam, harassment, scam, impersonation)..."
              rows={4}
            />
            <div className="flex items-center justify-between gap-2">
              {blockUserId && blockUserId !== user.id ? (
                <Button type="button" variant="outline" size="sm" onClick={handleBlock} disabled={blocking}>
                  <Ban className="w-3.5 h-3.5 mr-1.5" />
                  {blocking ? "Blocking..." : "Block User"}
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={handleReport} disabled={submitting}>
                  {submitting ? "Sending..." : "Submit Report"}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
