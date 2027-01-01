import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Database, Download, ShieldAlert, Trash2 } from "lucide-react";
import { SectionTitle } from "@/components/feed/FeedParts";
import { panel } from "@/components/PublicPage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import apiClient from "@/lib/api";
import { isStoreApp, shareOrigin } from "@/lib/platform";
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
      toast.error(err?.message || "We could not unblock them.");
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
      toast.error(err?.message || "We could not make your file. Please try again.");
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
      toast.error(err?.message || "We could not delete your account. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <section aria-labelledby="blocked-title" className={panel}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <SectionTitle icon={ShieldAlert} id="blocked-title">
              Safety
            </SectionTitle>
            <p className="mt-2 max-w-md text-[15px] leading-relaxed text-muted-foreground">
              See your reports and appeals, and the people you blocked. Blocking does not cancel a paid Huddle.
            </p>
          </div>
          <Button asChild variant="outline" className="shrink-0">
            <Link to="/cases">My reports</Link>
          </Button>
        </div>
        <h3 className="mt-6 border-t border-border pt-5 text-base font-bold">Blocked people ({blocks.length})</h3>
        {blocks.length === 0 ? (
          <p className="mt-1 text-[15px] text-muted-foreground">You have not blocked anyone.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {blocks.map((b) => (
              <li key={b.blocked_user_id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{b.displayName || "Neesh member"}</p>
                  <p className="text-sm text-muted-foreground">Blocked on {new Date(b.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                </div>
                <Button type="button" variant="outline" disabled={unblockingId === b.blocked_user_id} onClick={() => handleUnblock(b.blocked_user_id)}>
                  {unblockingId === b.blocked_user_id ? "Wait..." : "Unblock"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="account-data" aria-labelledby="account-title" className={panel}>
        <SectionTitle icon={Database} id="account-title">
          Account and data
        </SectionTitle>
        <p className="mt-2 text-[15px] text-muted-foreground">Get a copy of your data, or delete your account.</p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          {isStoreApp() ? (
            // The phone app cannot save files itself, so this opens in the phone's browser.
            <Button asChild variant="outline">
              <a href={`${shareOrigin()}/profile`} target="_blank" rel="noopener noreferrer">
                <Download className="text-icon" aria-hidden="true" /> Download my data on the website
              </a>
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={handleExport} disabled={exporting}>
              <Download className="text-icon" aria-hidden="true" /> {exporting ? "Preparing..." : "Download my data"}
            </Button>
          )}
          <Button type="button" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/5" onClick={() => setDeleteOpen(true)}>
            <Trash2 aria-hidden="true" /> Delete my account
          </Button>
        </div>

        <ul className="mt-5 flex flex-wrap gap-x-6 border-t border-border pt-3">
          {[["Contact us", "/contact"], ["Privacy", "/privacy"], ["Terms", "/terms"]].map(([label, to]) => (
            <li key={to}>
              <Link to={to} className="inline-flex min-h-11 items-center font-semibold text-link hover:underline">
                {label}
              </Link>
            </li>
          ))}
        </ul>

        <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Delete your account?</DialogTitle>
              <DialogDescription>This starts at once.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 text-[15px] leading-relaxed">
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                <p className="font-bold">Removed from Neesh</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li>Your name, bio and photo</li>
                  <li>Your Sparks and Spotlights</li>
                  <li>Your comments and files</li>
                </ul>
              </div>
              <div className="rounded-xl border border-border bg-muted/50 p-4">
                <p className="font-bold">Kept, because we have to</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li>Payment records, for tax law</li>
                  <li>Open safety reports and bans</li>
                </ul>
              </div>
              <div>
                <label htmlFor="confirm-delete" className="mb-2 block text-sm font-semibold">
                  Type DELETE to confirm
                </label>
                <Input id="confirm-delete" autoComplete="off" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="DELETE" className="h-12 text-base" />
              </div>
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)}>
                  Keep my account
                </Button>
                <Button type="button" variant="destructive" disabled={deleting || confirmText.trim() !== "DELETE"} onClick={handleDelete}>
                  {deleting ? "Deleting..." : "Delete my account"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </section>
    </>
  );
}
