import React, { useEffect, useState } from 'react';
import { Briefcase, CalendarClock, Check, EyeOff, IndianRupee, NotebookPen, Pin, PinOff, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { Field } from '@/components/auth/AuthParts';
import { CardSkeletons, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { panel } from '@/components/PublicPage';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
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
        const found = data.prices?.find((p) => p.durationMinutes === dur);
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
        toast.error(apiErr?.message || 'We could not load your settings.');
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

  if (loading) return <CardSkeletons count={2} label="Loading your settings" />;

  if (notExplorer) {
    return (
      <div className="rounded-3xl border border-border bg-card p-6 text-base text-muted-foreground">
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
      toast.success('Saved.');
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
      toast.error('A PAN looks like ABCDE1234F.');
      return;
    }
    const cleanedPhone = panPhone.replace(/^\+91/, '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      toast.error('Write a 10-digit Indian mobile number.');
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
      toast.success(res.panKycStatus === 'VERIFIED' ? 'Your PAN is checked.' : 'Your PAN is not checked yet.');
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
      toast.success('Prices saved.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'We could not save your prices.');
    } finally {
      setSavingPrices(false);
    }
  };

  const handleSaveRole = async () => {
    if (!roleTitle.trim() || !roleCompany.trim()) {
      toast.error('Add your job title and your company.');
      return;
    }
    setSavingRole(true);
    try {
      const res = await updateExplorerRole({
        title: roleTitle.trim(),
        company: roleCompany.trim(),
      });
      setRoleStatus(res.role.status as 'NONE' | 'SELF_REPORTED' | 'VERIFIED');
      toast.success('Saved. We will check it soon.');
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
      toast.success('Saved.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not save availability.');
    } finally {
      setSavingAvail(false);
    }
  };

  const handleTogglePin = async (note: ExplorerShowcaseNoteSummaryDTO) => {
    const pinnedCount = showcaseNotes.filter((n) => n.pinned).length;
    if (!note.pinned && pinnedCount >= 3) {
      toast.error('You can pin 3 notes. Unpin one first.');
      return;
    }
    setShowcaseBusyId(note.huddleId);
    try {
      await pinShowcaseNote(note.huddleId, !note.pinned);
      setShowcaseNotes((prev) =>
        prev.map((n) => (n.huddleId === note.huddleId ? { ...n, pinned: !note.pinned } : n))
      );
      toast.success(!note.pinned ? 'Pinned.' : 'Unpinned.');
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
      toast.success('Hidden from your profile.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not hide note.');
    } finally {
      setShowcaseBusyId(null);
    }
  };

  const switches = [
    { on: freeEnabled, set: setFreeEnabled, show: true, label: HUDDLE_COPY.freeHuddles, text: 'Earn Signatures. No PAN needed.' },
    { on: paidEnabled, set: setPaidEnabled, show: paidHuddlesOn, label: HUDDLE_COPY.paidHuddles, text: 'You need a checked PAN, a UPI ID and one price.' },
    { on: fixedPriceOnly, set: setFixedPriceOnly, show: paidHuddlesOn, label: HUDDLE_COPY.fixedPriceOnly, text: 'Founders cannot offer another price.' },
    { on: gstRegistered, set: setGstRegistered, show: paidHuddlesOn, label: 'I have a GST number', text: 'We then take 0.5% TCS.' },
  ].filter((x) => x.show);
  const setPrice = (dur: (typeof HUDDLE_DURATIONS)[number], change: Partial<(typeof priceDrafts)[(typeof HUDDLE_DURATIONS)[number]]>) =>
    setPriceDrafts((prev) => ({ ...prev, [dur]: { ...prev[dur], ...change } }));
  const setWindow = (idx: number, change: Partial<(typeof availability)[number]>) => setAvailability((prev) => prev.map((w, i) => (i === idx ? { ...w, ...change } : w)));
  const timeBox = 'h-11 rounded-xl border border-input bg-card px-3 text-base';

  return (
    <div className="space-y-6">
      <section aria-labelledby="huddle-mode" className={panel}>
        <SectionTitle icon={Users} id="huddle-mode">
          Your {HUDDLE_COPY.huddles}
        </SectionTitle>
        <ul className="mt-3 divide-y divide-border">
          {switches.map((x) => (
            <li key={x.label}>
              <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 py-3">
                <span className="min-w-0">
                  <span className="block font-bold">{x.label}</span>
                  <span className="block text-[15px] text-muted-foreground">{x.text}</span>
                </span>
                <Switch aria-label={x.label} checked={x.on} onCheckedChange={x.set} />
              </label>
            </li>
          ))}
        </ul>
        {paidHuddlesOn && (
          <div className="mt-3 max-w-sm">
            <Field label="UPI ID, where we pay you" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@okhdfcbank" autoComplete="off" />
          </div>
        )}
        <Button className="mt-5" onClick={handleSaveToggles} disabled={savingSettings}>
          {savingSettings ? 'Saving...' : 'Save'}
        </Button>
      </section>

      {paidHuddlesOn && (
        <form onSubmit={handleSubmitPan} aria-labelledby="pan-title" className={panel}>
          <SectionTitle icon={ShieldCheck} id="pan-title">
            PAN check
          </SectionTitle>
          <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
            We send your PAN to Cashfree, our payment partner. We keep only the last 4 characters. Paid {HUDDLE_COPY.huddles} open when Cashfree says yes.
          </p>
          {panLast4 && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Tag tone={panVerified ? 'lime' : 'grey'}>
                Ends in {panLast4}: {panVerified ? 'checked' : panKycStatus === 'FAILED' ? 'not accepted' : 'waiting'}
              </Tag>
              {!panVerified && (
                <Button type="button" variant="outline" onClick={handleRecheckPanStatus} disabled={checkingPanStatus}>
                  {checkingPanStatus ? 'Looking...' : 'Look again'}
                </Button>
              )}
            </div>
          )}
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Field label="PAN" type="password" autoComplete="off" maxLength={10} value={panInput} onChange={(e) => setPanInput(e.target.value.toUpperCase())} placeholder="ABCDE1234F" />
            <Field label="Mobile number" type="tel" autoComplete="tel" maxLength={14} value={panPhone} onChange={(e) => setPanPhone(e.target.value)} placeholder="98765 43210" />
          </div>
          <Button type="submit" className="mt-5" disabled={savingPan || !panInput || !panPhone}>
            {savingPan ? 'Sending...' : panLast4 ? 'Change PAN' : 'Check my PAN'}
          </Button>
        </form>
      )}

      {paidHuddlesOn && (
        <section aria-labelledby="price-title" className={panel}>
          <SectionTitle icon={IndianRupee} id="price-title">
            Your prices
          </SectionTitle>
          <p className="mt-2 text-[15px] text-muted-foreground">From ₹199 to ₹10,000. The lowest price is private, and founders cannot offer less.</p>
          <ul className="mt-4 space-y-3">
            {HUDDLE_DURATIONS.map((dur) => {
              const draft = priceDrafts[dur];
              return (
                <li key={dur} className="rounded-2xl border border-border p-4">
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 font-bold">
                    {formatDurationLabel(dur)}
                    <Switch aria-label={formatDurationLabel(dur)} checked={draft.enabled} onCheckedChange={(enabled) => setPrice(dur, { enabled })} />
                  </label>
                  {draft.enabled && (
                    <div className="mt-3 grid grid-cols-2 gap-4">
                      <Field label="Usual price, ₹" type="number" inputMode="numeric" min={199} max={10000} value={draft.usualRupees} onChange={(e) => setPrice(dur, { usualRupees: e.target.value })} />
                      <Field label="Lowest price, ₹" type="number" inputMode="numeric" min={199} max={10000} value={draft.floorRupees} onChange={(e) => setPrice(dur, { floorRupees: e.target.value })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {priceValidationError && (
            <p role="alert" className="mt-4 text-[15px] font-semibold text-destructive">
              {priceValidationError}
            </p>
          )}
          <Button className="mt-5" onClick={handleSavePrices} disabled={savingPrices || Boolean(priceValidationError)}>
            {savingPrices ? 'Saving...' : 'Save prices'}
          </Button>
        </section>
      )}

      <section aria-labelledby="role-title" className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle icon={Briefcase} id="role-title">
            Your job
          </SectionTitle>
          {roleStatus === 'VERIFIED' ? (
            <Tag tone="lime" icon={Check}>
              Checked
            </Tag>
          ) : roleStatus === 'SELF_REPORTED' ? (
            <Tag>Waiting for a check</Tag>
          ) : null}
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field label="Job title" autoComplete="organization-title" maxLength={120} value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="Clinic manager" />
          <Field label="Company" autoComplete="organization" maxLength={120} value={roleCompany} onChange={(e) => setRoleCompany(e.target.value)} placeholder="Where you work" />
        </div>
        <Button className="mt-5" onClick={handleSaveRole} disabled={savingRole}>
          {savingRole ? 'Saving...' : 'Save job'}
        </Button>
      </section>

      <section aria-labelledby="time-title" className={panel}>
        <SectionTitle icon={CalendarClock} id="time-title">
          When you are free
        </SectionTitle>
        <p className="mt-2 text-[15px] text-muted-foreground">Every week, in Indian time.</p>
        {availability.length > 0 && (
          <ul className="mt-4 space-y-3">
            {availability.map((win, idx) => (
              <li key={idx} className="flex flex-wrap items-center gap-2 rounded-2xl border border-border p-3">
                <select aria-label="Day" value={win.weekday} onChange={(e) => setWindow(idx, { weekday: Number(e.target.value) })} className={timeBox}>
                  {WEEKDAYS.map((day, dIdx) => (
                    <option key={dIdx} value={dIdx}>
                      {day}
                    </option>
                  ))}
                </select>
                <input type="time" aria-label="From" value={minutesToTimeInput(win.startMinute)} onChange={(e) => setWindow(idx, { startMinute: timeInputToMinutes(e.target.value) })} className={timeBox} />
                <span className="text-[15px]">to</span>
                <input type="time" aria-label="Until" value={minutesToTimeInput(win.endMinute)} onChange={(e) => setWindow(idx, { endMinute: timeInputToMinutes(e.target.value) })} className={timeBox} />
                <Button type="button" variant="ghost" size="icon" className="ml-auto text-destructive" aria-label="Remove this time" onClick={() => setAvailability((prev) => prev.filter((_, i) => i !== idx))}>
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={() => setAvailability((prev) => [...prev, { weekday: 1, startMinute: 20 * 60, endMinute: 22 * 60 }])}>
            <Plus className="text-icon" aria-hidden="true" /> Add a time
          </Button>
          <Button onClick={handleSaveAvailability} disabled={savingAvail}>
            {savingAvail ? 'Saving...' : 'Save times'}
          </Button>
        </div>
      </section>

      <section aria-labelledby="notes-title" className={panel}>
        <SectionTitle icon={NotebookPen} id="notes-title">
          Notes on your profile
        </SectionTitle>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
          You see a {HUDDLE_COPY.closingNote} here when you and the founder both agree to show it. Pin up to 3.
        </p>
        {showcaseNotes.length === 0 ? (
          <p className="mt-4 text-[15px]">No notes yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {showcaseNotes.map((note) => (
              <li key={note.huddleId} className="rounded-2xl border border-border p-4 text-[15px] leading-relaxed">
                <div className="flex flex-wrap items-center gap-2">
                  {note.domainName && <Tag tone="blue">{note.domainName}</Tag>}
                  {note.pinned && <Tag tone="lime">Pinned</Tag>}
                  <span className="text-muted-foreground">{note.attribution}</span>
                </div>
                {note.found && (
                  <p className="mt-3 break-words">
                    <strong>What we found:</strong> {note.found}
                  </p>
                )}
                {note.nextSteps && (
                  <p className="mt-1 break-words">
                    <strong>Next steps:</strong> {note.nextSteps}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="outline" disabled={showcaseBusyId === note.huddleId} onClick={() => handleTogglePin(note)}>
                    {note.pinned ? <PinOff className="text-icon" aria-hidden="true" /> : <Pin className="text-icon" aria-hidden="true" />} {note.pinned ? 'Unpin' : 'Pin'}
                  </Button>
                  <Button variant="outline" disabled={showcaseBusyId === note.huddleId} onClick={() => handleHideShowcase(note.huddleId)}>
                    <EyeOff className="text-icon" aria-hidden="true" /> Hide
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
