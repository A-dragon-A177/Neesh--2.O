import { useState } from "react";
import { Link } from "react-router-dom";
import { Crown, Gem, Medal, User, Link2, Briefcase, Sparkles, Clock, CheckCircle, HelpCircle, Download, StickyNote, MessageCircle } from "lucide-react";
import type { ValidatedBuyer } from "@/hooks/useValidatedBuyers";
import { AccessChatPanel } from "@/components/leads/AccessChatPanel";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";

interface ValidatedBuyersListProps {
  buyers: ValidatedBuyer[];
  earlyAccessPrice?: number | null;
  compact?: boolean;
  onDecideAccess?: (
    memberId: string,
    decision: "ACCEPT" | "DECLINE",
    opts?: { message?: string; link?: string }
  ) => Promise<any>;
  onSaveLeadNote?: (memberId: string, note: string) => Promise<void>;
  onExportCsv?: () => Promise<void>;
}

const tierConfig = {
  GOLD: {
    label: "Gold Buyer",
    icon: Crown,
    bgColor: "bg-gradient-to-r from-amber-500/15 via-yellow-500/20 to-amber-500/15 dark:from-amber-950/40 dark:to-yellow-950/30",
    borderColor: "border-amber-400/90 dark:border-amber-500/70",
    textColor: "text-amber-900 dark:text-amber-200 font-extrabold",
    iconBg: "bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 text-white shadow-[0_0_16px_rgba(245,158,11,0.5)] border border-amber-300",
    badgeBg: "bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black border border-amber-300 shadow-sm font-display",
    glowShadow: "shadow-[0_4px_25px_rgba(245,158,11,0.25)]",
    description: "Highest conviction — intent + feedback + 3+ chatbot questions on a top-priority tag.",
  },
  SILVER: {
    label: "Silver Lead",
    icon: Gem,
    bgColor: "bg-gradient-to-r from-slate-100 via-slate-200/60 to-slate-100 dark:from-slate-900/60 dark:to-slate-800/40",
    borderColor: "border-slate-400/80 dark:border-slate-600",
    textColor: "text-slate-900 dark:text-slate-200 font-extrabold",
    iconBg: "bg-gradient-to-br from-slate-400 via-slate-500 to-slate-600 text-white shadow-[0_0_14px_rgba(148,163,184,0.4)] border border-slate-300",
    badgeBg: "bg-gradient-to-r from-slate-700 to-slate-900 text-white font-extrabold border border-slate-600 shadow-sm font-sans",
    glowShadow: "shadow-[0_4px_20px_rgba(148,163,184,0.22)]",
    description: "Active lead — explicit intent with feedback or questions on a priority tag.",
  },
  BRONZE: {
    label: "Bronze Lead",
    icon: Medal,
    bgColor: "bg-gradient-to-r from-orange-500/15 via-amber-600/15 to-orange-500/15 dark:from-orange-950/40 dark:to-amber-950/30",
    borderColor: "border-orange-400/90 dark:border-orange-600/70",
    textColor: "text-orange-950 dark:text-orange-200 font-extrabold",
    iconBg: "bg-gradient-to-br from-orange-500 via-amber-600 to-orange-700 text-white shadow-[0_0_14px_rgba(234,88,12,0.4)] border border-orange-300",
    badgeBg: "bg-gradient-to-r from-orange-600 via-amber-700 to-orange-700 text-white font-extrabold border border-orange-400 shadow-sm font-sans",
    glowShadow: "shadow-[0_4px_20px_rgba(234,88,12,0.22)]",
    description: "Basic interest signal — clicked an interest tag or expressed initial curiosity.",
  },
};

const ValidatedBuyersList = ({ buyers, earlyAccessPrice, compact = false, onDecideAccess, onSaveLeadNote, onExportCsv }: ValidatedBuyersListProps) => {
  const [acceptTarget, setAcceptTarget] = useState<ValidatedBuyer | null>(null);
  const [acceptMessage, setAcceptMessage] = useState("");
  const [acceptLink, setAcceptLink] = useState("");
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [submittingAccept, setSubmittingAccept] = useState(false);
  const [leadFilter, setLeadFilter] = useState<"ALL" | "NEW" | "ACCEPTED" | "DECLINED">("ALL");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [openChatId, setOpenChatId] = useState<string | null>(null);

  const handleConfirmAccept = async () => {
    if (!acceptTarget || !onDecideAccess) return;
    const msg = acceptMessage.trim();
    const link = acceptLink.trim();
    if (!msg) {
      setAcceptError("Please enter a private message for the Explorer (1–500 characters).");
      return;
    }
    if (msg.length > 500) {
      setAcceptError("Private message must be 500 characters or fewer.");
      return;
    }
    if (link && !/^https:\/\/\S+$/i.test(link)) {
      setAcceptError("Optional link must start with https://");
      return;
    }
    setAcceptError(null);
    setSubmittingAccept(true);
    try {
      await onDecideAccess(acceptTarget.id, "ACCEPT", {
        message: msg,
        ...(link ? { link } : {}),
      });
      setAcceptTarget(null);
      setAcceptMessage("");
      setAcceptLink("");
    } catch (err: any) {
      setAcceptError(err?.message || "Failed to accept request.");
    } finally {
      setSubmittingAccept(false);
    }
  };

  if (buyers.length === 0) {
    return (
      <div className="text-center py-10 px-4 border border-dashed border-gray-200 rounded-2xl bg-slate-50/20 font-sans">
        <Sparkles className="w-8 h-8 text-cyan-500 mx-auto mb-2 animate-pulse" />
        <p className="text-sm font-bold text-slate-700 font-display">No validated buyers yet</p>
        <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto font-sans">
          Share your Spotlight link to collect customer interest and engagement signals.
        </p>
      </div>
    );
  }

  const filteredByTab = buyers.filter((b) => {
    const acc = b.accessStatus || "NONE";
    if (leadFilter === "ACCEPTED") return acc === "ACCEPTED";
    if (leadFilter === "DECLINED") return acc === "DECLINED";
    if (leadFilter === "NEW") return acc === "NONE" || acc === "REQUESTED";
    return true;
  });

  // Sort by tier priority: Gold -> Silver -> Bronze
  const sorted = [...filteredByTab].sort((a, b) => {
    const order = { GOLD: 0, SILVER: 1, BRONZE: 2 };
    return (order[a.validationTier] ?? 3) - (order[b.validationTier] ?? 3);
  });

  const price = earlyAccessPrice ?? 49;

  return (
    <div className="space-y-3 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", "NEW", "ACCEPTED", "DECLINED"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setLeadFilter(tab)}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                leadFilter === tab
                  ? "bg-slate-950 text-white border-slate-950"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-400"
              }`}
            >
              {tab === "ALL" ? "All" : tab === "NEW" ? "New" : tab === "ACCEPTED" ? "Accepted" : "Declined"}
            </button>
          ))}
        </div>
        {onExportCsv && (
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800"
          >
            <Download className="w-3.5 h-3.5 text-[#0E7C86]" /> Export CSV
          </button>
        )}
      </div>

      {sorted.length === 0 && (
        <div className="text-center py-6 px-4 border border-dashed border-slate-200 rounded-xl bg-slate-50/40 text-xs text-slate-500">
          No leads in this filter.
        </div>
      )}

      {sorted.map((buyer) => {
        const tier = tierConfig[buyer.validationTier];
        if (!tier) return null;
        const TierIcon = tier.icon;

        return (
          <div
            key={buyer.id}
            className={`w-full border-2 rounded-2xl p-4 transition-all duration-200 hover:scale-[1.01] ${tier.bgColor} ${tier.borderColor} ${tier.glowShadow} flex flex-col md:flex-row md:items-center justify-between gap-4`}
          >
            {/* Left: User Avatar Icon & Core details */}
            <div className="flex items-start gap-4 min-w-0 flex-1">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${tier.iconBg}`}>
                <TierIcon className="w-6 h-6 text-white drop-shadow-sm" />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {buyer.explorerUsername ? (
                    <Link
                      to={`/explorer/${buyer.explorerUsername}`}
                      className="font-extrabold text-slate-900 dark:text-white hover:text-[#0E7C86] underline-offset-2 hover:underline text-sm truncate font-display"
                    >
                      {buyer.name}
                    </Link>
                  ) : (
                    <h4 className="font-extrabold text-slate-900 dark:text-white text-sm truncate font-display">
                      {buyer.name}
                    </h4>
                  )}
                  <span className={`text-[10px] font-extrabold px-3 py-0.5 rounded-full ${tier.badgeBg}`}>
                    {tier.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-gray-400 font-sans">
                  {buyer.explorerUsername ? (
                    <Link
                      to={`/explorer/${buyer.explorerUsername}`}
                      className="flex items-center gap-1 text-[#0E7C86] hover:underline font-semibold"
                    >
                      <User className="w-3.5 h-3.5 flex-shrink-0" />
                      View Profile (@{buyer.explorerUsername})
                    </Link>
                  ) : (
                    <span className="flex items-center gap-1 text-slate-500">
                      <User className="w-3.5 h-3.5 flex-shrink-0" />
                      Verified Supporter
                    </span>
                  )}
                  {buyer.occupation && (
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <Briefcase className="w-3.5 h-3.5 flex-shrink-0 text-slate-400" />
                      {buyer.occupation}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Interaction Details & Metrics */}
            <div className="flex flex-wrap items-center gap-4 border-t md:border-t-0 pt-3 md:pt-0 border-gray-200/50 md:justify-end">
              {/* Interest Tag Status */}
              <div className="flex flex-col gap-1 min-w-[140px] max-w-[240px]">
                <span className="text-[10px] uppercase font-bold tracking-wider text-gray-400">Selected Interest</span>
                {buyer.interestOtherText ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#09daed] bg-[#09daed]/10 px-2 py-0.5 rounded-md border border-[#09daed]/30 w-fit">
                      <Sparkles className="w-3 h-3" />
                      Other / Custom
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-lg border border-border/50 text-left line-clamp-3 break-words" title={buyer.interestOtherText}>
                      "{buyer.interestOtherText}"
                    </p>
                  </div>
                ) : buyer.interestTagLabel ? (
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#09daed] bg-[#09daed]/10 px-2.5 py-1 rounded-lg border border-[#09daed]/25">
                    <Sparkles className="w-3.5 h-3.5" />
                    {buyer.interestTagLabel}
                  </div>
                ) : buyer.hasExplicitIntent ? (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle className="w-4 h-4" />
                    Interested
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-400">
                    <HelpCircle className="w-4 h-4" />
                    No tag selected
                  </div>
                )}
              </div>

              {/* Engagement Score */}
              <div className="flex flex-col gap-1 min-w-[100px]">
                <span className="text-[10px] uppercase font-bold tracking-wider text-gray-400">Engagement</span>
                <div className="flex items-center gap-2">
                  <div className="w-16 h-2 bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 rounded-full"
                      style={{ width: `${Math.min(100, buyer.engagementScore || 0)}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    {buyer.engagementScore || 0} pts
                  </span>
                </div>
              </div>

              {/* Access Request Status & Decision Actions (G6) */}
              {buyer.accessStatus && buyer.accessStatus !== "NONE" && (
                <div className="flex flex-col gap-1 min-w-[150px]">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-gray-400">Access Request</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                        buyer.accessStatus === "ACCEPTED"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : buyer.accessStatus === "DECLINED"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {buyer.accessStatus}
                    </span>
                    {onDecideAccess && buyer.accessStatus === "REQUESTED" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAcceptTarget(buyer);
                            setAcceptMessage("");
                            setAcceptLink("");
                            setAcceptError(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#0E7C86] hover:bg-[#0B666E] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => onDecideAccess(buyer.id, "DECLINE")}
                          className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold cursor-pointer"
                        >
                          Decline
                        </button>
                      </>
                    )}
                  </div>
                  {buyer.accessNote && (
                    <span className="text-[11px] text-slate-500 line-clamp-2" title={buyer.accessNote}>
                      "{buyer.accessNote}"
                    </span>
                  )}
                  {buyer.accessStatus === "ACCEPTED" && (buyer.accessMessage || buyer.accessLink) && (
                    <div className="mt-1 p-2 rounded-lg bg-white/90 border border-emerald-200 text-xs text-slate-700 space-y-1 max-w-[260px]">
                      {buyer.accessMessage && <p className="break-words">{buyer.accessMessage}</p>}
                      {buyer.accessLink && (
                        <a
                          href={buyer.accessLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0E7C86] font-semibold hover:underline break-all"
                        >
                          <Link2 className="w-3 h-3 shrink-0" />
                          {buyer.accessLink}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Last interaction date */}
              {buyer.lastInteractionAt && (
                <div className="flex flex-col gap-1 text-right min-w-[110px]">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-gray-400">Last Active</span>
                  <span className="text-xs text-gray-600 dark:text-gray-400 flex items-center md:justify-end gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(buyer.lastInteractionAt).toLocaleDateString()}
                  </span>
                </div>
              )}
                  {/* Private note & 1:1 access chat actions */}
                  <div className="mt-2 pt-2 border-t border-slate-200/70 space-y-2 w-full">
                    {editingNoteId === buyer.id ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Input
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          maxLength={1000}
                          placeholder="Private note (only visible to you)..."
                          className="h-8 text-xs bg-white"
                        />
                        <div className="flex gap-1.5 shrink-0">
                          <Button
                            size="sm"
                            disabled={savingNote || !onSaveLeadNote}
                            onClick={async () => {
                              if (!onSaveLeadNote) return;
                              setSavingNote(true);
                              try {
                                await onSaveLeadNote(buyer.id, noteDraft);
                                setEditingNoteId(null);
                              } finally {
                                setSavingNote(false);
                              }
                            }}
                            className="h-8 text-xs bg-[#0E7C86] text-white"
                          >
                            Save
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingNoteId(null)} className="h-8 text-xs">
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {onSaveLeadNote && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(buyer.id);
                              setNoteDraft(buyer.founderNote || "");
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-[#0E7C86]"
                          >
                            <StickyNote className="w-3 h-3" />
                            {buyer.founderNote ? `Note: ${buyer.founderNote}` : "Add private note"}
                          </button>
                        )}
                        {buyer.accessStatus === "ACCEPTED" && buyer.accessChatId && (
                          <button
                            type="button"
                            onClick={() => setOpenChatId(buyer.accessChatId || null)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold"
                          >
                            <MessageCircle className="w-3 h-3" /> Open Private Chat
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

      <Dialog open={Boolean(openChatId)} onOpenChange={(open) => !open && setOpenChatId(null)}>
        <DialogContent className="sm:max-w-lg p-3">
          {openChatId && <AccessChatPanel chatId={openChatId} />}
        </DialogContent>
      </Dialog>

      {/* H7: Accept Access Modal with required private message & optional https:// link */}
      <Dialog open={Boolean(acceptTarget)} onOpenChange={(open) => !open && setAcceptTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Accept Access Request</DialogTitle>
            <DialogDescription>
              Send a private message (required, max 500 characters) and an optional https:// link for{" "}
              <strong>{acceptTarget?.name}</strong>. Only they can see it on Neesh.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Private Message <span className="text-rose-500">*</span>
              </label>
              <Textarea
                id="accept-access-message"
                rows={4}
                maxLength={500}
                value={acceptMessage}
                onChange={(e) => setAcceptMessage(e.target.value)}
                placeholder="Share their invite instructions, beta code, or next steps..."
              />
              <span className="text-[11px] text-slate-400 block mt-1">
                {acceptMessage.trim().length} / 500 characters
              </span>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Optional HTTPS Link
              </label>
              <Input
                id="accept-access-link"
                type="url"
                value={acceptLink}
                onChange={(e) => setAcceptLink(e.target.value)}
                placeholder="https://..."
              />
            </div>
            {acceptError && (
              <p className="text-xs font-semibold text-rose-600">{acceptError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAcceptTarget(null)} disabled={submittingAccept}>
              Cancel
            </Button>
            <Button
              id="confirm-accept-access-btn"
              onClick={handleConfirmAccept}
              disabled={submittingAccept || !acceptMessage.trim()}
              className="bg-[#0E7C86] hover:bg-[#0B666E] text-white"
            >
              {submittingAccept ? "Sending..." : "Grant Access"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ValidatedBuyersList;
export { tierConfig };
