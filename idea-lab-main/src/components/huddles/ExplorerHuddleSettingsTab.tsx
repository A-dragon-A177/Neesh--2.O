import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  CalendarClock,
  Check,
  EyeOff,
  Loader2,
  Pin,
  PinOff,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { isHuddlesEnabled, isPaidHuddlesEnabled } from '@/lib/featureFlags';
import {
  getExplorerHuddleSettings,
  getExplorerPanStatus,
  pinShowcaseNote,
  submitExplorerPan,
  updateExplorerAvailability,
  updateExplorerHuddlePrices,
  updateExplorerHuddleSettings,
  updateExplorerRole,
  updateShowcaseConsent,
  type ExplorerCardPrice,
  type ExplorerShowcaseNoteSummaryDTO,
} from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';
import {
  formatDurationLabel,
  HUDDLE_DURATIONS,
  HUDDLE_MAX_PAISE,
  HUDDLE_MIN_PAID_PAISE,
} from './money';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function minutesToTimeInput(mins: number): string {
  const h = Math.floor(mins / 60)
    .toString()
    .padStart(2, '0');
  const m = (mins % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

function timeInputToMinutes(val: string): number {
  const [hStr, mStr] = val.split(':');
  return Number(hStr || 0) * 60 + Number(mStr || 0);
}

interface PriceDraft {
  enabled: boolean;
  usualRupees: string;
  floorRupees: string;
}

export const ExplorerHuddleSettingsTab: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [notExplorer, setNotExplorer] = useState(false);

  const [paidEnabled, setPaidEnabled] = useState(false);
  const [freeEnabled, setFreeEnabled] = useState(false);
  const [fixedPriceOnly, setFixedPriceOnly] = useState(false);
  const [upiId, setUpiId] = useState('');
  const [gstRegistered, setGstRegistered] = useState(false);
  const [panLast4, setPanLast4] = useState<string | null>(null);
  const [panVerified, setPanVerified] = useState(false);
  const [panKycStatus, setPanKycStatus] = useState<'NONE' | 'PENDING' | 'VERIFIED' | 'FAILED'>('NONE');
  const [panInput, setPanInput] = useState('');
  const [panPhone, setPanPhone] = useState('');
  const [savingPan, setSavingPan] = useState(false);
  const [checkingPanStatus, setCheckingPanStatus] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [roleTitle, setRoleTitle] = useState('');
  const [roleCompany, setRoleCompany] = useState('');
  const [roleStatus, setRoleStatus] = useState<'NONE' | 'SELF_REPORTED' | 'VERIFIED'>('NONE');
  const [savingRole, setSavingRole] = useState(false);

  const [priceDrafts, setPriceDrafts] = useState<Record<number, PriceDraft>>(() => {
    const init: Record<number, PriceDraft> = {};
    for (const dur of HUDDLE_DURATIONS) {
      init[dur] = { enabled: false, usualRupees: '999', floorRupees: '499' };
    }
    return init;
  });
  const [savingPrices, setSavingPrices] = useState(false);

  const [availability, setAvailability] = useState<
    Array<{ weekday: number; startMinute: number; endMinute: number }>
  >([]);
  const [savingAvail, setSavingAvail] = useState(false);

  const [showcaseNotes, setShowcaseNotes] = useState<ExplorerShowcaseNoteSummaryDTO[]>([]);
  const [showcaseBusyId, setShowcaseBusyId] = useState<string | null>(null);

  const loadSettings = async () => {
    setLoading(true);
    setNotExplorer(false);
    try {
      const data = await getExplorerHuddleSettings();
      setPaidEnabled(data.paidEnabled);
      setFreeEnabled(data.freeEnabled);
      setFixedPriceOnly(data.fixedPriceOnly);
      setUpiId(data.upiId || '');
      setGstRegistered(data.gstRegistered);
      setPanLast4(data.panLast4);
      setPanVerified(data.panVerified);
      setPanKycStatus(data.panKycStatus || (data.panVerified ? 'VERIFIED' : data.panLast4 ? 'PENDING' : 'NONE'));
      if (data.phone) setPanPhone(data.phone);
      setRoleTitle(data.role?.title || '');
      setRoleCompany(data.role?.company || '');
      setRoleStatus(data.role?.status || 'NONE');
      setAvailability(data.availability || []);
      setShowcaseNotes(data.showcaseNotes || []);

      const nextDrafts: Record<number, PriceDraft> = {};
      for (const dur of HUDDLE_DURATIONS) {
        const found = data.prices.find((p) => p.durationMinutes === dur);
        nextDrafts[dur] = found
          ? {
              enabled: true,
              usualRupees: String(Math.round(found.usualPricePaise / 100)),
              floorRupees: String(Math.round(found.floorPaise / 100)),
            }
          : { enabled: false, usualRupees: '999', floorRupees: '499' };
      }
      setPriceDrafts(nextDrafts);
    } catch (err: unknown) {
      const apiErr = err as { status?: number; message?: string };
      if (apiErr?.status === 404 || apiErr?.status === 403) {
        setNotExplorer(true);
      } else {
        toast.error(apiErr?.message || `Failed to load ${HUDDLE_COPY.huddle} settings`);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isHuddlesEnabled()) {
      void loadSettings();
    }
  }, []);

  const paidHuddlesOn = isPaidHuddlesEnabled();

  if (!isHuddlesEnabled()) return null;

  if (loading) {
    return (
      <div className="p-8 bg-card border border-border/30 rounded-lg flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading {HUDDLE_COPY.huddles} settings...
      </div>
    );
  }

  if (notExplorer) {
    return (
      <div className="p-6 bg-card border border-border/30 rounded-lg text-sm text-muted-foreground">
        {HUDDLE_COPY.huddles} settings are available once your verified Explorer profile is active.
      </div>
    );
  }

  const priceValidationError = (() => {
    const enabledRows = HUDDLE_DURATIONS.filter((d) => priceDrafts[d]?.enabled);
    if ((paidEnabled || fixedPriceOnly) && enabledRows.length === 0) {
      return `Enable at least one duration when ${HUDDLE_COPY.paidHuddles} or ${HUDDLE_COPY.fixedPriceOnly} is on.`;
    }
    for (const dur of enabledRows) {
      const floorPaise = Math.round(Number(priceDrafts[dur].floorRupees) * 100);
      const usualPaise = Math.round(Number(priceDrafts[dur].usualRupees) * 100);
      if (!Number.isFinite(floorPaise) || !Number.isFinite(usualPaise)) {
        return `Enter valid numeric prices for ${formatDurationLabel(dur)}.`;
      }
      if (floorPaise < HUDDLE_MIN_PAID_PAISE) {
        return `${formatDurationLabel(dur)}: floor must be at least ₹199.`;
      }
      if (floorPaise > usualPaise) {
        return `${formatDurationLabel(dur)}: floor cannot exceed usual price.`;
      }
      if (usualPaise > HUDDLE_MAX_PAISE) {
        return `${formatDurationLabel(dur)}: usual price cannot exceed ₹10,000.`;
      }
    }
    return null;
  })();

  const handleSaveToggles = async () => {
    setSavingSettings(true);
    try {
      const updated = await updateExplorerHuddleSettings(
        paidHuddlesOn
          ? {
              paidEnabled,
              freeEnabled,
              fixedPriceOnly,
              upiId: upiId.trim() || null,
              gstRegistered,
            }
          : {
              // Preserve hidden paid values untouched while paid Huddles are off
              paidEnabled,
              freeEnabled,
              fixedPriceOnly,
              upiId: upiId.trim() || null,
              gstRegistered,
            }
      );
      setPaidEnabled(updated.paidEnabled);
      setFreeEnabled(updated.freeEnabled);
      setFixedPriceOnly(updated.fixedPriceOnly);
      toast.success(`${HUDDLE_COPY.huddles} preferences saved.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSubmitPan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = panInput.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleaned)) {
      toast.error('PAN must match format ABCDE1234F');
      return;
    }
    const cleanedPhone = panPhone.replace(/^\+91/, '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      toast.error('Enter a valid 10-digit Indian mobile number for Cashfree KYC');
      return;
    }
    setSavingPan(true);
    try {
      const res = await submitExplorerPan(cleaned, cleanedPhone);
      setPanLast4(res.panLast4);
      setPanVerified(res.panVerified);
      setPanKycStatus(res.panKycStatus);
      setPanInput('');
      toast.success(
        res.panVerified
          ? 'PAN verified via Cashfree vendor KYC.'
          : 'PAN submitted to Cashfree KYC (status: Pending).'
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'PAN KYC submission failed.');
    } finally {
      setSavingPan(false);
    }
  };

  const handleRecheckPanStatus = async () => {
    setCheckingPanStatus(true);
    try {
      const res = await getExplorerPanStatus();
      setPanLast4(res.panLast4);
      setPanVerified(res.panVerified);
      setPanKycStatus(res.panKycStatus);
      toast.success(`Cashfree KYC status: ${res.panKycStatus}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not check KYC status.');
    } finally {
      setCheckingPanStatus(false);
    }
  };

  const handleSavePrices = async () => {
    if (priceValidationError) {
      toast.error(priceValidationError);
      return;
    }
    setSavingPrices(true);
    try {
      const rows: ExplorerCardPrice[] = HUDDLE_DURATIONS.filter((d) => priceDrafts[d]?.enabled).map(
        (dur) => ({
          durationMinutes: dur,
          usualPricePaise: Math.round(Number(priceDrafts[dur].usualRupees) * 100),
          floorPaise: Math.round(Number(priceDrafts[dur].floorRupees) * 100),
        })
      );
      await updateExplorerHuddlePrices(rows);
      toast.success('Huddle price table saved.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save prices.');
    } finally {
      setSavingPrices(false);
    }
  };

  const handleSaveRole = async () => {
    if (!roleTitle.trim() || !roleCompany.trim()) {
      toast.error('Both role title and company are required.');
      return;
    }
    setSavingRole(true);
    try {
      const res = await updateExplorerRole({
        title: roleTitle.trim(),
        company: roleCompany.trim(),
      });
      setRoleStatus(res.role.status as 'NONE' | 'SELF_REPORTED' | 'VERIFIED');
      toast.success('Role updated (queued for admin verification).');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not update role.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleSaveAvailability = async () => {
    setSavingAvail(true);
    try {
      const res = await updateExplorerAvailability(availability);
      setAvailability(res.availability);
      toast.success('Weekly IST availability saved.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not save availability.');
    } finally {
      setSavingAvail(false);
    }
  };

  const handleTogglePin = async (note: ExplorerShowcaseNoteSummaryDTO) => {
    const pinnedCount = showcaseNotes.filter((n) => n.pinned).length;
    if (!note.pinned && pinnedCount >= 3) {
      toast.error('You can pin at most 3 showcase notes.');
      return;
    }
    setShowcaseBusyId(note.huddleId);
    try {
      await pinShowcaseNote(note.huddleId, !note.pinned);
      setShowcaseNotes((prev) =>
        prev.map((n) => (n.huddleId === note.huddleId ? { ...n, pinned: !note.pinned } : n))
      );
      toast.success(!note.pinned ? 'Pinned to top of your card.' : 'Unpinned.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not update pin.');
    } finally {
      setShowcaseBusyId(null);
    }
  };

  const handleHideShowcase = async (huddleId: string) => {
    setShowcaseBusyId(huddleId);
    try {
      await updateShowcaseConsent(huddleId, { consent: false });
      setShowcaseNotes((prev) => prev.filter((n) => n.huddleId !== huddleId));
      toast.success('Note hidden from your public showcase.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not hide note.');
    } finally {
      setShowcaseBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toggles, UPI & GST */}
      <div className="bg-card border border-border/30 rounded-lg p-6 shadow-sm space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground">
          {paidHuddlesOn ? `${HUDDLE_COPY.huddles} Mode & Payouts` : `${HUDDLE_COPY.huddles} Mode`}
        </h3>

        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          {paidHuddlesOn && (
            <label className="flex items-center justify-between p-3 rounded border border-border/50">
              <div>
                <div className="font-semibold">{HUDDLE_COPY.paidHuddles}</div>
                <div className="text-xs text-muted-foreground">Requires PAN + UPI + at least 1 price</div>
              </div>
              <input
                type="checkbox"
                checked={paidEnabled}
                onChange={(e) => setPaidEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#0E7C86]"
              />
            </label>
          )}

          <label className="flex items-center justify-between p-3 rounded border border-border/50">
            <div>
              <div className="font-semibold">{HUDDLE_COPY.freeHuddles}</div>
              <div className="text-xs text-muted-foreground">Builds {HUDDLE_COPY.assists} &amp; domain count without PAN</div>
            </div>
            <input
              type="checkbox"
              checked={freeEnabled}
              onChange={(e) => setFreeEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#0E7C86]"
            />
          </label>

          {paidHuddlesOn && (
            <>
              <label className="flex items-center justify-between p-3 rounded border border-border/50">
                <div>
                  <div className="font-semibold">{HUDDLE_COPY.fixedPriceOnly}</div>
                  <div className="text-xs text-muted-foreground">Disable bargaining & custom offers</div>
                </div>
                <input
                  type="checkbox"
                  checked={fixedPriceOnly}
                  onChange={(e) => setFixedPriceOnly(e.target.checked)}
                  className="h-4 w-4 accent-[#0E7C86]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded border border-border/50">
                <div>
                  <div className="font-semibold">GST Registered</div>
                  <div className="text-xs text-muted-foreground">Applies 0.5% TCS when registered</div>
                </div>
                <input
                  type="checkbox"
                  checked={gstRegistered}
                  onChange={(e) => setGstRegistered(e.target.checked)}
                  className="h-4 w-4 accent-[#0E7C86]"
                />
              </label>
            </>
          )}
        </div>

        {paidHuddlesOn && (
          <div className="max-w-sm space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">UPI ID for Payouts</label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="name@okhdfcbank"
              className="w-full px-3 py-2 text-sm rounded border border-border bg-background"
            />
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveToggles}
          disabled={savingSettings}
          className="px-4 py-2 rounded bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-bold disabled:opacity-50"
        >
          {savingSettings ? 'Saving...' : 'Save Preferences'}
        </button>
      </div>

      {/* PAN KYC (masked) — hidden when paid Huddles are off */}
      {paidHuddlesOn && (
      <form
        onSubmit={handleSubmitPan}
        className="bg-card border border-border/30 rounded-lg p-6 shadow-sm space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0E7C86]" /> PAN Verification (Cashfree KYC)
          </h3>
          {panLast4 && (
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-mono px-2 py-0.5 rounded border ${
                  panVerified
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : panKycStatus === 'FAILED'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                }`}
              >
                ••••••{panLast4} · {panVerified ? 'Verified' : panKycStatus === 'FAILED' ? 'Failed' : 'Pending'}
              </span>
              {!panVerified && (
                <button
                  type="button"
                  onClick={handleRecheckPanStatus}
                  disabled={checkingPanStatus}
                  className="text-xs font-semibold text-[#0E7C86] hover:underline disabled:opacity-50"
                >
                  {checkingPanStatus ? 'Checking...' : 'Check Status'}
                </button>
              )}
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Full PAN is sent directly to Cashfree vendor onboarding and is never stored here (only last 4 digits are retained). Paid Huddles unlock once Cashfree confirms ACTIVE status.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            maxLength={10}
            value={panInput}
            onChange={(e) => setPanInput(e.target.value.toUpperCase())}
            placeholder="PAN (ABCDE1234F)"
            className="px-3 py-2 text-sm rounded border border-border bg-background font-mono uppercase w-48"
          />
          <input
            type="tel"
            maxLength={14}
            value={panPhone}
            onChange={(e) => setPanPhone(e.target.value)}
            placeholder="10-digit mobile"
            className="px-3 py-2 text-sm rounded border border-border bg-background font-mono w-44"
          />
          <button
            type="submit"
            disabled={savingPan || !panInput || !panPhone}
            className="px-4 py-2 rounded bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
          >
            {savingPan ? 'Submitting...' : panLast4 ? 'Update PAN' : 'Verify PAN'}
          </button>
        </div>
      </form>
      )}

      {/* Price Table — hidden when paid Huddles are off */}
      {paidHuddlesOn && (
      <div className="bg-card border border-border/30 rounded-lg p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground">
            Prices & Floor per Length
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Rules: ₹199 ≤ floor ≤ usual price ≤ ₹10,000.
          </p>
        </div>

        <div className="space-y-2.5">
          {HUDDLE_DURATIONS.map((dur) => {
            const draft = priceDrafts[dur];
            return (
              <div
                key={dur}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 rounded border border-border/50"
              >
                <label className="sm:col-span-4 flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) =>
                      setPriceDrafts((prev) => ({
                        ...prev,
                        [dur]: { ...prev[dur], enabled: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#0E7C86]"
                  />
                  {formatDurationLabel(dur)}
                </label>
                <div className="sm:col-span-4 flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Usual ₹</span>
                  <input
                    type="number"
                    min={199}
                    max={10000}
                    disabled={!draft.enabled}
                    value={draft.usualRupees}
                    onChange={(e) =>
                      setPriceDrafts((prev) => ({
                        ...prev,
                        [dur]: { ...prev[dur], usualRupees: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-border bg-background disabled:opacity-50"
                  />
                </div>
                <div className="sm:col-span-4 flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Floor ₹</span>
                  <input
                    type="number"
                    min={199}
                    max={10000}
                    disabled={!draft.enabled}
                    value={draft.floorRupees}
                    onChange={(e) =>
                      setPriceDrafts((prev) => ({
                        ...prev,
                        [dur]: { ...prev[dur], floorRupees: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-border bg-background disabled:opacity-50"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {priceValidationError && (
          <p className="text-xs font-semibold text-rose-700">{priceValidationError}</p>
        )}

        <button
          type="button"
          onClick={handleSavePrices}
          disabled={savingPrices || Boolean(priceValidationError)}
          className="px-4 py-2 rounded bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-bold disabled:opacity-50"
        >
          {savingPrices ? 'Saving Prices...' : 'Save Prices'}
        </button>
      </div>
      )}

      {/* Role Verification */}
      <div className="bg-card border border-border/30 rounded-lg p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#0E7C86]" /> Public Role
          </h3>
          {roleStatus === 'VERIFIED' ? (
            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
              <Check className="w-3 h-3" /> Verified
            </span>
          ) : roleStatus === 'SELF_REPORTED' ? (
            <span className="text-xs px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
              Self-reported (pending admin check)
            </span>
          ) : null}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            placeholder="Role title (e.g. Senior PM)"
            maxLength={120}
            className="px-3 py-2 text-sm rounded border border-border bg-background"
          />
          <input
            type="text"
            value={roleCompany}
            onChange={(e) => setRoleCompany(e.target.value)}
            placeholder="Company (e.g. Razorpay)"
            maxLength={120}
            className="px-3 py-2 text-sm rounded border border-border bg-background"
          />
        </div>
        <button
          type="button"
          onClick={handleSaveRole}
          disabled={savingRole}
          className="px-4 py-2 rounded bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
        >
          {savingRole ? 'Saving Role...' : 'Save Role'}
        </button>
      </div>

      {/* Weekly Availability (IST) */}
      <div className="bg-card border border-border/30 rounded-lg p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#0E7C86]" /> Weekly Availability (IST)
          </h3>
          <button
            type="button"
            onClick={() =>
              setAvailability((prev) => [
                ...prev,
                { weekday: 1, startMinute: 20 * 60, endMinute: 22 * 60 },
              ])
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border text-xs font-semibold hover:bg-muted"
          >
            <Plus className="w-3.5 h-3.5" /> Add Window
          </button>
        </div>

        {availability.length === 0 ? (
          <p className="text-xs text-muted-foreground">No weekly availability windows set.</p>
        ) : (
          <div className="space-y-2">
            {availability.map((win, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <select
                  value={win.weekday}
                  onChange={(e) =>
                    setAvailability((prev) =>
                      prev.map((w, i) => (i === idx ? { ...w, weekday: Number(e.target.value) } : w))
                    )
                  }
                  className="px-2.5 py-1.5 text-xs rounded border border-border bg-background"
                >
                  {WEEKDAYS.map((day, dIdx) => (
                    <option key={dIdx} value={dIdx}>
                      {day}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  value={minutesToTimeInput(win.startMinute)}
                  onChange={(e) =>
                    setAvailability((prev) =>
                      prev.map((w, i) =>
                        i === idx ? { ...w, startMinute: timeInputToMinutes(e.target.value) } : w
                      )
                    )
                  }
                  className="px-2.5 py-1.5 text-xs rounded border border-border bg-background"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <input
                  type="time"
                  value={minutesToTimeInput(win.endMinute)}
                  onChange={(e) =>
                    setAvailability((prev) =>
                      prev.map((w, i) =>
                        i === idx ? { ...w, endMinute: timeInputToMinutes(e.target.value) } : w
                      )
                    )
                  }
                  className="px-2.5 py-1.5 text-xs rounded border border-border bg-background"
                />
                <button
                  type="button"
                  onClick={() => setAvailability((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
                  aria-label="Remove availability window"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveAvailability}
          disabled={savingAvail}
          className="px-4 py-2 rounded bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-bold disabled:opacity-50"
        >
          {savingAvail ? 'Saving...' : 'Save Availability'}
        </button>
      </div>

      {/* S13: Showcase Manager */}
      <div className="bg-card border border-border/30 rounded-lg p-6 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground">
            Showcase Notes Manager (max 3 pinned)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Only {HUDDLE_COPY.closingNote}s consented by both you and the founder appear here. Pin up to 3 or hide any note anytime.
          </p>
        </div>

        {showcaseNotes.length === 0 ? (
          <p className="text-xs text-muted-foreground">No mutually consented closing notes yet.</p>
        ) : (
          <div className="space-y-3">
            {showcaseNotes.map((note) => (
              <div
                key={note.huddleId}
                className="p-4 rounded border border-border/50 bg-muted/20 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {note.domainName || 'Domain'}
                    </span>
                    <span className="text-muted-foreground">· {note.attribution}</span>
                    {note.pinned && (
                      <span className="px-1.5 py-0.5 rounded bg-[#85CED1]/20 text-[#0E7C86] font-bold text-[10px]">
                        Pinned
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={showcaseBusyId === note.huddleId}
                      onClick={() => handleTogglePin(note)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border text-xs font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      {note.pinned ? (
                        <>
                          <PinOff className="w-3 h-3" /> Unpin
                        </>
                      ) : (
                        <>
                          <Pin className="w-3 h-3" /> Pin
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={showcaseBusyId === note.huddleId}
                      onClick={() => handleHideShowcase(note.huddleId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold disabled:opacity-50"
                    >
                      <EyeOff className="w-3 h-3" /> Hide
                    </button>
                  </div>
                </div>
                {note.found && (
                  <p className="text-xs text-foreground">
                    <strong>What we found:</strong> {note.found}
                  </p>
                )}
                {note.nextSteps && (
                  <p className="text-xs text-foreground">
                    <strong>Next steps:</strong> {note.nextSteps}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
