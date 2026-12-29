import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Compass, Flame, IdCard, Linkedin, PartyPopper } from 'lucide-react';
import { BusyLabel, Field } from '@/components/auth/AuthParts';
import { FoundingExplorerBadge } from '@/components/FoundingExplorerBadge';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { DomainPicker, OnboardingPage, StepButtons } from '@/components/onboarding/OnboardingParts';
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
 * Normalizes any LinkedIn input:
 * - https://www.linkedin.com/in/username
 * - https://in.linkedin.com/in/username?utm_source=...
 * - linkedin.com/in/username
 * - in/username
 * - username or @username
 */
export function extractAndNormalizeLinkedIn(input: string): { valid: boolean; normalizedUrl?: string; username?: string; error?: string } {
  let raw = (input || '').trim();
  if (!raw) {
    return { valid: false, error: 'Please enter your LinkedIn profile link or username' };
  }

  // Remove leading @ or trailing slash
  if (raw.startsWith('@')) raw = raw.slice(1).trim();

  // Strip query strings (?utm_...) and hashes (#...)
  const cleaned = raw.split(/[?#]/)[0].replace(/\/+$/, '');

  // Check if it matches linkedin.com/in/...
  const urlRegex = /(?:https?:\/\/)?(?:[a-zA-Z0-9_\-]+\.)?linkedin\.com\/in\/([a-zA-Z0-9_\-\.\%]+)/i;
  const match = cleaned.match(urlRegex);

  if (match && match[1]) {
    const handle = match[1].replace(/[^a-zA-Z0-9_\-\.\%]/g, '');
    if (handle.length >= 2) {
      return {
        valid: true,
        username: handle,
        normalizedUrl: `https://www.linkedin.com/in/${handle}`,
      };
    }
  }

  // Check if it is a bare username or in/username
  const handleRegex = /^(?:in\/)?([a-zA-Z0-9_\-\.\%]{2,100})$/i;
  const handleMatch = cleaned.match(handleRegex);
  if (handleMatch && handleMatch[1]) {
    const handle = handleMatch[1].replace(/[^a-zA-Z0-9_\-\.\%]/g, '');
    if (handle.length >= 2) {
      return {
        valid: true,
        username: handle,
        normalizedUrl: `https://www.linkedin.com/in/${handle}`,
      };
    }
  }

  return {
    valid: false,
    error: 'Please enter a valid LinkedIn URL (e.g. linkedin.com/in/username) or your LinkedIn profile ID',
  };
}

const STEPS = ['Field', 'LinkedIn', 'Profile', 'Done'] as const;

export const ExplorerOnboarding = () => {
  const { user } = useAuthContext();

  // State machine: 1 = Preview Feed, 2 = LinkedIn, 3 = Setup, 4 = Welcome
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Form State
  const [selectedDomainSlug, setSelectedDomainSlug] = useState('saas');
  const [availableDomains, setAvailableDomains] = useState<DomainOption[]>(mergeWithBackendDomains());
  const [payingFoundersCount, setPayingFoundersCount] = useState<number | null>(null);
  const [previewSparks, setPreviewSparks] = useState<PreviewSpark[]>([]);
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');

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

  useEffect(() => {
    document.title = "Join as an Explorer | Neesh AI";

    // Load available domains & merge with canonical Basic + Advanced catalog
    const loadDomains = async () => {
      try {
        const data = await apiClient.get<any>('/api/domains', { skipAuth: true });
        setAvailableDomains(mergeWithBackendDomains(data?.domains || []));
      } catch (e) {
        setAvailableDomains(mergeWithBackendDomains());
      }
    };
    loadDomains();
  }, []);

  useEffect(() => {
    // Load preview sparks for selected domain
    let live = true;
    const loadPreview = async () => {
      setPreviewSparks([]);
      setPayingFoundersCount(null);
      try {
        const data = await apiClient.get<any>(`/api/sparks/preview?domain=${selectedDomainSlug}&limit=3`, { skipAuth: true });
        if (!live) return;
        setPreviewSparks(data?.sparks || []);
        if (data?.payingFoundersCount !== undefined) setPayingFoundersCount(data.payingFoundersCount);
      } catch (err) {
        console.warn('Could not load example Sparks:', err);
      }
    };

    loadPreview();
    return () => {
      live = false;
    };
  }, [selectedDomainSlug]);

  // Step 2: Validate LinkedIn URL or ID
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
      setErrorMsg(err?.message || 'We could not save your LinkedIn link. Check that you are signed in.');
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Complete Enrollment
  const handleCompleteEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!displayName.trim()) {
      setErrorMsg('Enter the name founders will see.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiClient.post<any>('/api/explorer/enroll', {
        domainSlug: selectedDomainSlug,
        displayName: displayName.trim(),
        username: username.trim() || displayName.trim().toLowerCase().replace(/[^a-z0-9]/g, '_'),
        linkedinUrl: linkedinUrl.trim(),
      });

      setAssignedGrade(data?.pioneerGrade || 'NEW');
      setIsFoundingExplorer(Boolean(data?.isFoundingExplorer));
      setFoundingPosition(data?.foundingPosition ?? null);
      setCommissionFreeUntil(data?.commissionFreeUntil ?? null);
      setStep(4); // Welcome screen
    } catch (err: any) {
      setErrorMsg(err?.message || 'We could not finish. Check that you are signed in and try again.');
    } finally {
      setLoading(false);
    }
  };

  const domainName = availableDomains.find((d) => d.slug === selectedDomainSlug)?.name || selectedDomainSlug;
  const page = {
    steps: STEPS,
    error: errorMsg,
    errorAction: !user && (
      <Button asChild variant="outline">
        <Link to="/login?returnTo=/onboarding/explorer">Sign in</Link>
      </Button>
    ),
  };

  if (step === 1) {
    return (
      <OnboardingPage {...page} current={0} icon={Compass} label="Step 1 of 4" title="Which Field Do You" accent="Know Best" text="Pick one and read what founders are asking right now.">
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
              No Sparks to show in this field yet.
              {payingFoundersCount !== null && payingFoundersCount < 5 && ` It opens for Explorers when 5 founders are active. There are ${payingFoundersCount} now.`}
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
      <OnboardingPage {...page} current={1} icon={Linkedin} label="Step 2 of 4" title="Add Your" accent="LinkedIn" text="It shows founders that you work in this field.">
        <form onSubmit={handleVerifyLinkedIn} className="space-y-6">
          <div>
            <Field
              label="LinkedIn link or username"
              autoComplete="url"
              required
              value={linkedinUrl}
              onChange={(e) => {
                setLinkedinUrl(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="linkedin.com/in/yourname"
            />
            <p role="status" className="mt-2 flex items-start gap-1.5 break-all text-sm text-muted-foreground">
              {check.valid ? (
                <>
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-link" aria-hidden="true" /> {check.normalizedUrl}
                </>
              ) : (
                'Paste the link to your profile, or type only your username.'
              )}
            </p>
          </div>
          <StepButtons>
            <Button type="button" size="lg" variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
            <Button type="submit" size="lg" disabled={loading || !linkedinUrl.trim()}>
              <BusyLabel busy={loading} busyText="Saving...">
                Next <ArrowRight aria-hidden="true" />
              </BusyLabel>
            </Button>
          </StepButtons>
        </form>
      </OnboardingPage>
    );
  }

  if (step === 3) {
    return (
      <OnboardingPage {...page} current={2} icon={IdCard} label="Step 3 of 4" title="Set Up Your" accent="Profile" text={`Founders in ${domainName} will see this.`}>
        <form onSubmit={handleCompleteEnrollment} className="space-y-6">
          <Field label="Name" autoComplete="name" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" />
          <div>
            <Field
              label="Username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
              placeholder="yourname"
            />
            <p className="mt-2 break-all text-sm text-muted-foreground">Your page: neeshglobal.com/explorer/{username || 'yourname'}</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-link/25 bg-tint p-4">
            <div>
              <p className="font-bold">Your first grade</p>
              <p className="text-sm text-muted-foreground">Free Huddles only, until you move up.</p>
            </div>
            <PioneerGradeBadge grade="NEW" size="sm" />
          </div>
          <StepButtons>
            <Button type="button" size="lg" variant="outline" onClick={() => setStep(2)}>
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
            <Button type="submit" size="lg" disabled={loading || !displayName.trim()}>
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
    <OnboardingPage {...page} current={4} icon={PartyPopper} label="Done" title="You Are an" accent="Explorer" text="Founders can find your profile now. Start by answering a Spark.">
      <div className="flex flex-wrap items-center gap-3">
        <PioneerGradeBadge grade={assignedGrade} size="md" />
        {isFoundingExplorer && <FoundingExplorerBadge position={foundingPosition} commissionFreeUntil={commissionFreeUntil} />}
      </div>
      <p className="text-base leading-relaxed text-muted-foreground">Useful answers earn Signatures from founders. Signatures and Huddles move you up to Scout, Seed and beyond.</p>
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
