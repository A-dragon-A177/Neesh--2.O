import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Compass, Flame, IdCard, Linkedin, Loader2, PartyPopper, X } from 'lucide-react';
import { BusyLabel, Field } from '@/components/auth/AuthParts';
import { FoundingExplorerBadge } from '@/components/FoundingExplorerBadge';
import { DomainPicker, OnboardingPage, StepButtons } from '@/components/onboarding/OnboardingParts';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { Button } from '@/components/ui/button';
import { useAuthContext } from '@/contexts/AuthContext';
import apiClient from '@/lib/api';
import { mergeWithBackendDomains, type DomainCatalogItem } from '@/lib/domains';

interface PreviewSpark {
  id: string;
  content: string;
  domain: string;
  domain_slug: string;
  founder_label: string;
  startup_label: string;
  interaction_count: number;
}

type DomainOption = DomainCatalogItem;

/**
 * Strictly validates and normalizes ONLY real LinkedIn personal profile URLs:
 *   - https://www.linkedin.com/in/username
 *   - https://in.linkedin.com/in/username?utm_source=...
 *   - linkedin.com/in/username
 * Rejects bare words, non-LinkedIn domains, and non-profile paths (/company/, /jobs/, /feed, etc.).
 */
export function extractAndNormalizeLinkedIn(input: string): {
  valid: boolean;
  normalizedUrl?: string;
  username?: string;
  error?: string;
} {
  const raw = (input || '').trim();
  if (!raw) {
    return { valid: false, error: 'Please enter your LinkedIn profile URL (e.g. https://www.linkedin.com/in/yourname).' };
  }

  if (/\s/.test(raw)) {
    return { valid: false, error: 'LinkedIn profile URL must not contain spaces.' };
  }

  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, error: 'Please enter a valid LinkedIn profile URL (e.g. https://www.linkedin.com/in/yourname).' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'LinkedIn profile URL must use http:// or https://.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isLinkedInHost = host === 'linkedin.com' || /^[a-z0-9-]+\.linkedin\.com$/.test(host);
  if (!isLinkedInHost) {
    return { valid: false, error: 'Only LinkedIn profile links are allowed (e.g. https://www.linkedin.com/in/yourname).' };
  }

  const pathMatch = parsed.pathname.match(/^\/in\/([a-zA-Z0-9][a-zA-Z0-9\-_%]{1,98}[a-zA-Z0-9]|[a-zA-Z0-9]{3,100})\/?$/);
  if (!pathMatch || !pathMatch[1]) {
    return { valid: false, error: 'Enter a personal LinkedIn profile link containing /in/yourname (not a company page or random text).' };
  }

  const handle = pathMatch[1].toLowerCase();
  return {
    valid: true,
    username: handle,
    normalizedUrl: `https://www.linkedin.com/in/${handle}`,
  };
}

const STEPS = ['Field', 'LinkedIn', 'Profile', 'Done'] as const;

export const ExplorerOnboarding = () => {
  const { user } = useAuthContext();

  // State machine: 1 = Field, 2 = LinkedIn (check-only), 3 = Full Profile, 4 = Done
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Form state
  const [selectedDomainSlug, setSelectedDomainSlug] = useState('saas');
  const [availableDomains, setAvailableDomains] = useState<DomainOption[]>(mergeWithBackendDomains());
  const [previewSparks, setPreviewSparks] = useState<PreviewSpark[]>([]);
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [roleCompany, setRoleCompany] = useState('');
  const [bio, setBio] = useState('');
  const accountEmail = user?.email || '';

  // Autofill display name/username if authenticated
  useEffect(() => {
    if (user && !displayName) {
      const initialName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || '';
      if (initialName) {
        setDisplayName(initialName);
        setUsername(initialName.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
      }
    }
  }, [user]);

  // Result state
  const [assignedGrade, setAssignedGrade] = useState<PioneerGrade>('NEW');
  const [isFoundingExplorer, setIsFoundingExplorer] = useState(false);
  const [foundingPosition, setFoundingPosition] = useState<number | null>(null);
  const [commissionFreeUntil, setCommissionFreeUntil] = useState<string | null>(null);

  // UI state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [usernameReason, setUsernameReason] = useState<string | null>(null);
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);
  const usernameReqIdRef = useRef(0);

  // Live Instagram-style username availability check (debounced)
  useEffect(() => {
    if (!user || step !== 3) return;
    const clean = username.trim().toLowerCase();
    if (!clean) {
      setUsernameStatus('idle');
      setUsernameReason(null);
      setUsernameSuggestions([]);
      return;
    }
    if (!/^[a-z0-9_-]{2,64}$/.test(clean)) {
      setUsernameStatus('invalid');
      setUsernameReason('Use 2 to 64 lowercase letters, numbers, _ or -.');
      setUsernameSuggestions([]);
      return;
    }

    const reqId = ++usernameReqIdRef.current;
    setUsernameStatus('checking');
    setUsernameReason(null);
    setUsernameSuggestions([]);

    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get<{
          valid: boolean;
          available: boolean;
          username: string;
          reason?: string;
          suggestions?: string[];
        }>(`/api/explorer/check-username?username=${encodeURIComponent(clean)}`);
        if (usernameReqIdRef.current !== reqId) return;
        if (res.available) {
          setUsernameStatus('available');
          setUsernameReason(null);
          setUsernameSuggestions([]);
        } else {
          setUsernameStatus(res.valid ? 'taken' : 'invalid');
          setUsernameReason(res.reason || `@${clean} is already taken.`);
          setUsernameSuggestions(Array.isArray(res.suggestions) ? res.suggestions : []);
        }
      } catch {
        if (usernameReqIdRef.current !== reqId) return;
        setUsernameStatus('idle');
        setUsernameReason('Could not check availability right now. We will check again when you join.');
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [username, user, step]);

  useEffect(() => {
    document.title = 'Join as an Explorer | Neesh AI';

    const loadDomains = async () => {
      try {
        const data = await apiClient.get<any>('/api/domains', { skipAuth: true });
        setAvailableDomains(mergeWithBackendDomains(data?.domains || []));
      } catch {
        setAvailableDomains(mergeWithBackendDomains());
      }
    };
    loadDomains();
  }, []);

  useEffect(() => {
    let live = true;
    const loadPreview = async () => {
      setPreviewSparks([]);
      try {
        const data = await apiClient.get<any>(`/api/sparks/preview?domain=${selectedDomainSlug}&limit=3`, { skipAuth: true });
        if (!live) return;
        setPreviewSparks(data?.sparks || []);
      } catch (err) {
        console.warn('Could not load example Sparks:', err);
      }
    };

    loadPreview();
    return () => {
      live = false;
    };
  }, [selectedDomainSlug]);

  // Step 2: Check LinkedIn format & uniqueness ONLY (never inserts a partial DB row)
  const handleVerifyLinkedIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const check = extractAndNormalizeLinkedIn(linkedinUrl);
    if (!check.valid || !check.normalizedUrl) {
      setErrorMsg(check.error || 'Please enter a valid LinkedIn URL (e.g. linkedin.com/in/username) or your LinkedIn profile ID');
      return;
    }

    const cleanUrl = check.normalizedUrl;
    setLinkedinUrl(cleanUrl);
    if (!username && check.username) {
      setUsername(check.username.toLowerCase());
    }

    setLoading(true);
    try {
      await apiClient.post<any>('/api/explorer/verify-linkedin', {
        linkedinUrl: cleanUrl,
        username: check.username,
      });
      setStep(3);
    } catch (err: any) {
      setErrorMsg(err?.message || 'We could not validate your LinkedIn link. Check that you are signed in.');
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Complete Enrollment (creates the Explorer profile row ONLY after all required fields pass)
  const handleCompleteEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanDisplayName = displayName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanRoleTitle = roleTitle.trim();
    const cleanRoleCompany = roleCompany.trim();
    const cleanBio = bio.trim();

    if (!cleanDisplayName || cleanDisplayName.length < 2) {
      setErrorMsg('Enter the name founders will see (at least 2 characters).');
      return;
    }
    if (!/^[a-z0-9_-]{2,64}$/.test(cleanUsername)) {
      setErrorMsg('Enter a username (2 to 64 characters: lowercase letters, numbers, _ or -).');
      return;
    }
    if (!cleanRoleTitle || cleanRoleTitle.length < 2) {
      setErrorMsg('Enter your current role title.');
      return;
    }
    if (!cleanRoleCompany || cleanRoleCompany.length < 2) {
      setErrorMsg('Enter your current company.');
      return;
    }
    if (cleanBio.length < 50) {
      setErrorMsg(`Write a detailed bio (at least 50 characters, you have ${cleanBio.length}).`);
      return;
    }
    if (cleanBio.length > 1000) {
      setErrorMsg('Bio must be 1000 characters or fewer.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiClient.post<any>('/api/explorer/enroll', {
        domainSlug: selectedDomainSlug,
        displayName: cleanDisplayName,
        username: cleanUsername,
        linkedinUrl: linkedinUrl.trim(),
        roleTitle: cleanRoleTitle,
        roleCompany: cleanRoleCompany,
        bio: cleanBio,
      });

      setAssignedGrade(data?.pioneerGrade || 'NEW');
      setIsFoundingExplorer(Boolean(data?.isFoundingExplorer));
      setFoundingPosition(data?.foundingPosition ?? null);
      setCommissionFreeUntil(data?.commissionFreeUntil ?? null);
      setStep(4);
    } catch (err: any) {
      const msg = err?.message || 'We could not finish. Check that you are signed in and try again.';
      setErrorMsg(msg);
      if (err?.data?.code === 'USERNAME_TAKEN' || /username.*taken/i.test(msg)) {
        setUsernameStatus('taken');
        setUsernameReason(msg);
        if (Array.isArray(err?.data?.suggestions)) {
          setUsernameSuggestions(err.data.suggestions);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const domainName = availableDomains.find((d) => d.slug === selectedDomainSlug)?.name || selectedDomainSlug;
  const page = {
    steps: STEPS,
    error: errorMsg,
  };

  if (!user) {
    return (
      <OnboardingPage
        steps={STEPS}
        current={0}
        icon={Compass}
        label="Explorer application"
        title="Sign In to Join as an"
        accent="Explorer"
        text="Create your account or sign in first so your email is verified before you submit your Explorer application."
      >
        <div className="rounded-2xl border border-link/25 bg-tint/50 p-5 text-[15px] leading-relaxed text-muted-foreground">
          Anyone can browse and comment once signed in. Registering as an Explorer unlocks graded Spark Signals, Signatures, grades, and Huddles.
        </div>
        <StepButtons>
          <Button asChild size="lg" variant="outline">
            <Link to="/login?returnTo=/onboarding/explorer">Sign in</Link>
          </Button>
          <Button asChild size="lg">
            <Link to="/signup?role=explorer&returnTo=/onboarding/explorer">
              Create account <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </StepButtons>
      </OnboardingPage>
    );
  }

  if (step === 1) {
    return (
      <OnboardingPage
        {...page}
        current={0}
        icon={Compass}
        label="Step 1 of 4"
        title="Which Field Do You"
        accent="Know Best"
        text="Pick one and read what founders are asking right now."
      >
        <DomainPicker domains={availableDomains} value={selectedDomainSlug} onChange={(d) => setSelectedDomainSlug(d.slug)} />
        <section aria-live="polite" className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <Flame className="h-5 w-5 text-icon" aria-hidden="true" /> {domainName}
          </h2>
          {previewSparks.length > 0 ? (
            previewSparks.slice(0, 3).map((spark) => (
              <article key={spark.id} className="rounded-2xl border border-border p-4">
                <p className="break-words text-base leading-relaxed">
                  {spark.content.slice(0, 200)}
                  {spark.content.length > 200 && '...'}
                </p>
                {spark.interaction_count > 0 && (
                  <p className="mt-2 text-sm font-semibold text-link">
                    {spark.interaction_count} {spark.interaction_count === 1 ? 'Explorer has' : 'Explorers have'} answered
                  </p>
                )}
              </article>
            ))
          ) : (
            <p className="rounded-2xl border border-dashed border-link/30 bg-tint/50 p-4 text-[15px] text-muted-foreground">
              No Sparks to show in this field yet. You can still register in {domainName} right away.
            </p>
          )}
        </section>
        <StepButtons>
          <Button asChild size="lg" variant="outline">
            <Link to="/sparks">Read all Sparks</Link>
          </Button>
          <Button size="lg" onClick={() => setStep(2)}>
            Next <ArrowRight aria-hidden="true" />
          </Button>
        </StepButtons>
      </OnboardingPage>
    );
  }

  if (step === 2) {
    const check = extractAndNormalizeLinkedIn(linkedinUrl);
    return (
      <OnboardingPage
        {...page}
        current={1}
        icon={Linkedin}
        label="Step 2 of 4"
        title="Add Your"
        accent="LinkedIn"
        text="It shows founders that you work in this field."
      >
        <form onSubmit={handleVerifyLinkedIn} className="space-y-6">
          <div>
            <Field
              label={
                <>
                  LinkedIn profile URL
                  <span className="text-destructive" aria-hidden="true"> *</span>
                </>
              }
              autoComplete="url"
              required
              value={linkedinUrl}
              onChange={(e) => {
                setLinkedinUrl(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="https://www.linkedin.com/in/yourname"
            />
            <p role="status" className="mt-2 flex items-start gap-1.5 break-all text-sm">
              {!linkedinUrl.trim() ? (
                <span className="text-muted-foreground">Paste your full LinkedIn profile link (https://www.linkedin.com/in/yourname).</span>
              ) : check.valid ? (
                <span className="flex items-start gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {check.normalizedUrl}
                </span>
              ) : (
                <span className="flex items-start gap-1.5 font-medium text-destructive">
                  <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {check.error}
                </span>
              )}
            </p>
          </div>
          <StepButtons>
            <Button type="button" size="lg" variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
            <Button type="submit" size="lg" disabled={loading || !check.valid}>
              <BusyLabel busy={loading} busyText="Checking...">
                Next <ArrowRight aria-hidden="true" />
              </BusyLabel>
            </Button>
          </StepButtons>
        </form>
      </OnboardingPage>
    );
  }

  if (step === 3) {
    const cleanName = displayName.trim();
    const cleanUser = username.trim().toLowerCase();
    const cleanTitle = roleTitle.trim();
    const cleanCompany = roleCompany.trim();
    const bioLen = bio.trim().length;

    const missingFields: string[] = [];
    if (!accountEmail) missingFields.push('Account email');
    if (cleanName.length < 2) missingFields.push('Name');
    if (!/^[a-z0-9_-]{2,64}$/.test(cleanUser)) missingFields.push('Username');
    else if (usernameStatus === 'taken') missingFields.push('An available username');
    else if (usernameStatus === 'checking') missingFields.push('Username check');
    if (cleanTitle.length < 2) missingFields.push('Current role title');
    if (cleanCompany.length < 2) missingFields.push('Current company');
    if (bioLen < 50) missingFields.push(`Detailed bio (${50 - bioLen} more chars)`);
    else if (bioLen > 1000) missingFields.push('Detailed bio (under 1000 chars)');

    const canSubmit = !loading && missingFields.length === 0;
    const reqMark = <span className="text-destructive" aria-hidden="true"> *</span>;

    return (
      <OnboardingPage
        {...page}
        current={2}
        icon={IdCard}
        label="Step 3 of 4"
        title="Set Up Your"
        accent="Profile"
        text={`All fields marked * are mandatory so founders in ${domainName} know your expertise.`}
      >
        <form onSubmit={handleCompleteEnrollment} className="space-y-5">
          <div>
            <Field label={<>Account email{reqMark}</>} type="email" readOnly disabled value={accountEmail} />
            <p className="mt-1.5 text-xs text-muted-foreground">Verified from your signed-in account.</p>
          </div>
          <Field
            label={<>Name{reqMark}</>}
            autoComplete="name"
            required
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Your full name"
          />
          <div>
            <Field
              label={<>Username{reqMark}</>}
              autoComplete="username"
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="yourname"
            />
            <div className="mt-2 space-y-1.5" role="status" aria-live="polite">
              {usernameStatus === 'checking' && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Checking username availability...
                </p>
              )}
              {usernameStatus === 'available' && cleanUser && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> @{cleanUser} is available
                </p>
              )}
              {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> {usernameReason || `@${cleanUser} is already taken.`}
                </p>
              )}
              {usernameSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-xs text-muted-foreground">Try available:</span>
                  {usernameSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => {
                        setUsername(sug);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      className="rounded-full border border-link/40 bg-tint px-2.5 py-0.5 text-xs font-semibold text-link transition-colors hover:bg-link hover:text-white"
                    >
                      @{sug}
                    </button>
                  ))}
                </div>
              )}
              {usernameStatus === 'idle' && usernameReason && (
                <p className="text-xs text-muted-foreground">{usernameReason}</p>
              )}
              <p className="break-all text-xs text-muted-foreground">Your page: neeshglobal.com/explorer/{cleanUser || 'yourname'}</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={<>Current role title{reqMark}</>}
              required
              value={roleTitle}
              onChange={(e) => {
                setRoleTitle(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="e.g. Head of Product"
            />
            <Field
              label={<>Current company{reqMark}</>}
              required
              value={roleCompany}
              onChange={(e) => {
                setRoleCompany(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="e.g. Acme SaaS"
            />
          </div>
          <div>
            <label htmlFor="explorer-bio" className="mb-1.5 block text-sm font-bold text-foreground">
              Detailed bio{reqMark}
            </label>
            <textarea
              id="explorer-bio"
              required
              minLength={50}
              maxLength={1000}
              rows={5}
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Share your domain experience, companies/products you have built or scaled, and what founders can ask you about..."
              className="w-full resize-y rounded-2xl border border-input bg-card px-4 py-3 text-base text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>{bioLen < 50 ? `${50 - bioLen} more characters needed` : 'Looks good'}</span>
              <span>{bioLen} / 1000</span>
            </p>
          </div>
          <p className="text-xs text-muted-foreground">Your role is shown as self-reported until verified.</p>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-link/25 bg-tint p-4">
            <div>
              <p className="font-bold">Your first grade</p>
              <p className="text-sm text-muted-foreground">Activated immediately at NEW. Higher grades go through manual admin review.</p>
            </div>
            <PioneerGradeBadge grade="NEW" size="sm" />
          </div>
          {missingFields.length > 0 && (
            <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              Complete required {missingFields.length === 1 ? 'field' : 'fields'} to continue: {missingFields.join(', ')}
            </p>
          )}
          <StepButtons>
            <Button type="button" size="lg" variant="outline" onClick={() => setStep(2)}>
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
            <Button type="submit" size="lg" disabled={!canSubmit}>
              <BusyLabel busy={loading} icon={Compass} busyText="Joining...">
                Join as an Explorer
              </BusyLabel>
            </Button>
          </StepButtons>
        </form>
      </OnboardingPage>
    );
  }

  return (
    <OnboardingPage
      {...page}
      current={4}
      icon={PartyPopper}
      label="Done"
      title="You Are an"
      accent="Explorer"
      text="Founders can find your profile now. Start by answering a Spark."
    >
      <div className="flex flex-wrap items-center gap-3">
        <PioneerGradeBadge grade={assignedGrade} size="md" />
        {isFoundingExplorer && <FoundingExplorerBadge position={foundingPosition} commissionFreeUntil={commissionFreeUntil} />}
      </div>
      <p className="text-base leading-relaxed text-muted-foreground">
        Useful answers earn Signatures from founders. Signatures and Huddles move you up to Scout, Seed and beyond through manual admin review.
      </p>
      <StepButtons>
        <Button asChild size="lg" variant="outline">
          <Link to="/dashboard/explorer">My space</Link>
        </Button>
        <Button asChild size="lg">
          <Link to="/sparks">
            Answer a Spark <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </StepButtons>
    </OnboardingPage>
  );
};

export default ExplorerOnboarding;
