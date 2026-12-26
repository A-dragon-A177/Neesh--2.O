import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Trash2, ShieldAlert, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import apiClient from "@/lib/api";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

interface BlockedEntry {
  blocked_user_id: string;
  created_at: string;
  displayName?: string;
}

export function AccountDataSection() {
  const { signOut } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [blocks, setBlocks] = useState<BlockedEntry[]>([]);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const loadBlocks = async () => {
    try {
      const res = await apiClient.get<{ blocks: BlockedEntry[] }>("/api/blocks");
      setBlocks(Array.isArray(res?.blocks) ? res.blocks : []);
    } catch {
      // ignore if signed out
    }
  };

  useEffect(() => {
    loadBlocks();
  }, []);

  const handleUnblock = async (blockedUserId: string) => {
    setUnblockingId(blockedUserId);
    try {
      await apiClient.delete(`/api/blocks/${blockedUserId}`);
      setBlocks((prev) => prev.filter((b) => b.blocked_user_id !== blockedUserId));
      toast.success("User unblocked.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to unblock user.");
    } finally {
      setUnblockingId(null);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const payload = await apiClient.get<any>("/api/me/export");
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "neesh-my-data.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Your data export has downloaded.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export data.");
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    if (confirmText.trim() !== "DELETE") {
      toast.error("Type DELETE to confirm.");
      return;
    }
    setDeleting(true);
    try {
      await apiClient.post("/api/me/delete", { confirm: "DELETE" });
      toast.success("Your account has been deleted and hidden.");
      setDeleteOpen(false);
      await signOut();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete account.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mt-6 space-y-6">
      {/* Safety Cases & Blocked Users */}
      <div className="bg-card border border-border/60 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#0E7C86]" /> Safety &amp; Blocked Users
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Review safety cases or appeals, and manage accounts you have blocked. Blocking never cancels paid Huddles or dispute rights.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/cases">My cases &amp; appeals</Link>
          </Button>
        </div>

        <div className="pt-2 border-t border-border/50 space-y-2">
          <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <Ban className="w-3.5 h-3.5 text-muted-foreground" /> Blocked accounts ({blocks.length})
          </p>
          {blocks.length === 0 ? (
            <p className="text-xs text-muted-foreground">You haven&apos;t blocked anyone.</p>
          ) : (
            <div className="space-y-2">
              {blocks.map((b) => (
                <div
                  key={b.blocked_user_id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-md border border-border/50 bg-muted/30 text-xs"
                >
                  <div>
                    <p className="font-semibold text-foreground">{b.displayName || "Neesh Member"}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Blocked on {new Date(b.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={unblockingId === b.blocked_user_id}
                    onClick={() => handleUnblock(b.blocked_user_id)}
                  >
                    {unblockingId === b.blocked_user_id ? "Unblocking..." : "Unblock"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Data Export & Deletion */}
      <div className="bg-card border border-border/60 rounded-lg p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">
            Your Data &amp; Account
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Download a copy of your account data or delete your account.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" size="sm" onClick={handleExport} disabled={exporting}>
            <Download className="w-4 h-4 mr-1.5" />
            {exporting ? "Preparing..." : "Download my data"}
          </Button>
          <Button type="button" variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="w-4 h-4 mr-1.5" />
            Delete my account
          </Button>
        </div>

        <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Delete your Neesh account?</DialogTitle>
              <DialogDescription>
                Please review what will happen before confirming:
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs text-slate-700">
              <div className="p-3 rounded-sm bg-rose-50 border border-rose-200 space-y-1">
                <p className="font-bold text-rose-900">Hidden &amp; removed immediately:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Your public profile name, bio, and photo</li>
                  <li>All your Sparks and published Spotlights</li>
                  <li>Your Spark discussion comments and uploaded files</li>
                </ul>
              </div>
              <div className="p-3 rounded-sm bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-bold text-slate-900">Retained only as required:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Payment &amp; ledger history (tax/accounting law)</li>
                  <li>Active safety/ban records to prevent abuse</li>
                </ul>
              </div>
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-900">Type DELETE to confirm:</label>
                <Input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setDeleteOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleting || confirmText.trim() !== "DELETE"}
                  onClick={handleDelete}
                >
                  {deleting ? "Deleting..." : "Confirm Delete"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
