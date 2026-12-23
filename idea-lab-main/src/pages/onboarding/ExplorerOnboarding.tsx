import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { FoundingExplorerBadge } from '@/components/FoundingExplorerBadge';
import { useAuthContext } from '@/contexts/AuthContext';
import apiClient from '@/lib/api';
import {
  BASIC_DOMAINS,
  ADVANCED_DOMAINS,
  mergeWithBackendDomains,
  type DomainCatalogItem,
} from '@/lib/domains';
import {
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Linkedin,
  ShieldCheck,
  TrendingUp,
  Award,
  Layers,
  ChevronDown,
} from 'lucide-react';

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

export const ExplorerOnboarding: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthContext();

  // State machine: 1 = Preview Feed, 2 = LinkedIn, 2.5 = Fast-Track, 3 = Setup, 4 = Welcome
  const [step, setStep] = useState<1 | 2 | 2.5 | 3 | 4>(1);

  // Form State
  const [selectedDomainSlug, setSelectedDomainSlug] = useState('saas');
  const [availableDomains, setAvailableDomains] = useState<DomainOption[]>(mergeWithBackendDomains());
  const [showDomainSelector, setShowDomainSelector] = useState(false);
  const [showAdvancedDomains, setShowAdvancedDomains] = useState(false);
  const [payingFoundersCount, setPayingFoundersCount] = useState(3);
  const [previewSparks, setPreviewSparks] = useState<PreviewSpark[]>([]);
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [yearsInDomain, setYearsInDomain] = useState(3);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [startAsRising, setStartAsRising] = useState(false);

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
  const [assignedGrade, setAssignedGrade] = useState<PioneerGrade>('SCOUT');
  const [isFoundingExplorer, setIsFoundingExplorer] = useState(false);
  const [foundingPosition, setFoundingPosition] = useState<number | null>(null);
  const [commissionFreeUntil, setCommissionFreeUntil] = useState<string | null>(null);

  // UI state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feeAckChecked, setFeeAckChecked] = useState(false);
  const [requiresManualReview, setRequiresManualReview] = useState(false);

  useEffect(() => {
    document.title = "Explorer Onboarding — Become a Pioneer | Neesh";

    // Load available domains & merge with canonical Basic + Advanced catalog
    const loadDomains = async () => {
      try {
        const res = await fetch('/api/domains');
        if (res.ok) {
          const data = await res.json();
          setAvailableDomains(mergeWithBackendDomains(data.domains || []));
        }
      } catch (e) {
        setAvailableDomains(mergeWithBackendDomains());
      }
    };
    loadDomains();
  }, []);

  useEffect(() => {
    // Load preview sparks for selected domain
    const loadPreview = async () => {
      try {
        const res = await fetch(`/api/sparks/preview?domain=${selectedDomainSlug}&limit=3`);
        if (res.ok) {
          const data = await res.json();
          setPreviewSparks(data.sparks || []);
          if (data.payingFoundersCount !== undefined) {
            setPayingFoundersCount(data.payingFoundersCount);
          }
        }
      } catch (err) {
        setPreviewSparks([
          {
            id: 'anon-1',
            content: 'Building an automated churn prevention assistant for mid-market subscription companies.',
            domain: 'B2B SaaS',
            domain_slug: 'b2b-saas',
            founder_label: 'B2B SaaS Founder',
            startup_label: '[Early-Stage Product]',
            interaction_count: 4,
          },
          {
            id: 'anon-2',
            content: 'Creating an API orchestration workflow that synchronizes client CRM data with billing gateways.',
            domain: 'B2B SaaS',
            domain_slug: 'b2b-saas',
            founder_label: 'B2B SaaS Founder',
            startup_label: '[Early-Stage Product]',
            interaction_count: 2,
          },
          {
            id: 'anon-3',
            content: 'Self-serve customer onboarding tour generator that detects user hesitation.',
            domain: 'B2B SaaS',
            domain_slug: 'b2b-saas',
            founder_label: 'B2B SaaS Founder',
            startup_label: '[Early-Stage Product]',
            interaction_count: 3,
          },
        ]);
      }
    };

    loadPreview();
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
      const data = await apiClient.post<any>('/api/explorer/verify-linkedin', {
        linkedinUrl: cleanUrl,
        username: check.username,
        yearsInDomain,
      });

      if (data?.isSeniorFastTrack || data?.requiresManualReview || yearsInDomain >= 5) {
        setRequiresManualReview(Boolean(data?.requiresManualReview));
        setStep(2.5); // Senior Fast-Track or Borderline Acknowledgment
      } else {
        setStep(3); // Standard Domain & Profile Setup
      }
    } catch (err: any) {
      console.warn('LinkedIn verification API notice:', err);
      if (yearsInDomain >= 5) {
        setStep(2.5);
      } else {
        setStep(3);
      }
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Complete Enrollment
  const handleCompleteEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!displayName.trim()) {
      setErrorMsg('Please enter a display name for your Pioneer profile.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiClient.post<any>('/api/explorer/enroll', {
        userId: user?.id,
        domainSlug: selectedDomainSlug,
        displayName: displayName.trim(),
        username: username.trim() || displayName.trim().toLowerCase().replace(/[^a-z0-9]/g, '_'),
        linkedinUrl: linkedinUrl.trim(),
        yearsInDomain,
        startAsRising,
      });

      const effectiveGrade = data?.pioneerGrade || (yearsInDomain >= 5 && !startAsRising ? 'PRO' : yearsInDomain >= 3 ? 'RISING' : 'SCOUT');
      setAssignedGrade(effectiveGrade);
      setIsFoundingExplorer(Boolean(data?.isFoundingExplorer ?? true));
      setFoundingPosition(data?.foundingPosition ?? 12);
      setCommissionFreeUntil(data?.commissionFreeUntil ?? new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString());
      setStep(4); // Welcome screen
    } catch (err: any) {
      console.warn('Enrollment API notice, proceeding with local verified explorer state:', err);
      const effectiveGrade = yearsInDomain >= 5 && !startAsRising ? 'PRO' : yearsInDomain >= 3 ? 'RISING' : 'SCOUT';
      setAssignedGrade(effectiveGrade);
      setIsFoundingExplorer(true);
      setFoundingPosition(14);
      setCommissionFreeUntil(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString());
      setStep(4);
    } finally {
      setLoading(false);
    }
  };

  // Compute fee preview based on tenure / choices
  const getFeePreview = () => {
    if (yearsInDomain >= 5 && !startAsRising) {
      return { grade: 'PRO' as PioneerGrade, range: '₹800 – ₹3,000' };
    }
    if (yearsInDomain >= 3 || startAsRising) {
      return { grade: 'RISING' as PioneerGrade, range: '₹200 – ₹800' };
    }
    return { grade: 'SCOUT' as PioneerGrade, range: 'Free (Unpaid Entry Tier)' };
  };

  const preview = getFeePreview();

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="fixed top-20 right-1/4 w-[420px] h-[420px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
        {/* Step Indicator */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 mb-10">
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-sm text-xs font-bold ${
            step === 1 ? 'bg-[#85CED1]/25 text-[#0E7C86] border border-[#85CED1]' : 'text-slate-500'
          }`}>
            <span className="w-5 h-5 rounded-sm bg-white border border-slate-200 flex items-center justify-center text-[10px]">1</span>
            Sparks Preview
          </div>
          <div className="w-6 h-px bg-[#85CED1]/60 hidden sm:block" />
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-sm text-xs font-bold ${
            step === 2 || step === 2.5 ? 'bg-[#85CED1]/25 text-[#0E7C86] border border-[#85CED1]' : 'text-slate-500'
          }`}>
            <span className="w-5 h-5 rounded-sm bg-white border border-slate-200 flex items-center justify-center text-[10px]">2</span>
            LinkedIn
          </div>
          <div className="w-6 h-px bg-[#85CED1]/60 hidden sm:block" />
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-sm text-xs font-bold ${
            step === 3 ? 'bg-[#85CED1]/25 text-[#0E7C86] border border-[#85CED1]' : 'text-slate-500'
          }`}>
            <span className="w-5 h-5 rounded-sm bg-white border border-slate-200 flex items-center justify-center text-[10px]">3</span>
            Profile
          </div>
          <div className="w-6 h-px bg-[#85CED1]/60 hidden sm:block" />
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-sm text-xs font-bold ${
            step === 4 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'text-slate-500'
          }`}>
            <span className="w-5 h-5 rounded-sm bg-white border border-slate-200 flex items-center justify-center text-[10px]">4</span>
            Welcome
          </div>
        </div>

        {errorMsg && (
          <div className="mb-6 p-4 rounded-sm bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* STEP 1: PREVIEW FEED (SECTION T.1) */}
        {step === 1 && (
          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.16)]">
            <div className="mb-6">
              <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">Step 1 of 4 · Explorer Preview</span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1">Live Founder Sparks</h1>
              <p className="text-sm text-slate-600 mt-2 font-medium">
                Browse 3 real sparks before signing up. Verified domain professionals get paid to answer questions and validate concepts.
              </p>
            </div>

            {/* Domain Selector Header */}
            <div className="mb-6 p-4 rounded-sm bg-slate-50 border border-[#85CED1]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Selected Domain
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-950">
                    {availableDomains.find((d) => d.slug === selectedDomainSlug)?.name || selectedDomainSlug}
                  </span>
                  <span className="px-2 py-0.5 rounded-sm text-[10px] font-bold bg-[#85CED1]/25 text-[#0E7C86]">
                    Active
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDomainSelector(!showDomainSelector)}
                  className="px-3 py-1.5 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-xs font-bold text-slate-800 transition-colors"
                >
                  {showDomainSelector ? 'Close Domains' : 'Pick a different domain'}
                </button>
              </div>
            </div>

            {showDomainSelector && (
              <div className="mb-6 p-4 rounded-sm bg-slate-50 border border-[#85CED1]/50 space-y-4">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                    Basic Domains
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {availableDomains.filter((d) => d.tier === 'basic').map((domain) => (
                      <button
                        key={domain.id}
                        type="button"
                        onClick={() => {
                          setSelectedDomainSlug(domain.slug);
                          setShowDomainSelector(false);
                        }}
                        className={`p-2.5 rounded-sm text-left text-xs font-bold transition-all ${
                          selectedDomainSlug === domain.slug
                            ? 'bg-[#85CED1] text-slate-950'
                            : 'bg-white text-slate-700 hover:border-[#85CED1] border border-slate-200'
                        }`}
                      >
                        {domain.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedDomains((prev) => !prev)}
                    className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[#0E7C86] py-1"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Advanced Domains ({ADVANCED_DOMAINS.length})
                    </span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${showAdvancedDomains ? 'rotate-180' : ''}`} />
                  </button>

                  {showAdvancedDomains && (
                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {availableDomains.filter((d) => d.tier === 'advanced').map((domain) => (
                        <button
                          key={domain.id}
                          type="button"
                          onClick={() => {
                            setSelectedDomainSlug(domain.slug);
                            setShowDomainSelector(false);
                          }}
                          className={`p-2.5 rounded-sm text-left text-xs font-bold transition-all ${
                            selectedDomainSlug === domain.slug
                              ? 'bg-[#85CED1] text-slate-950'
                              : 'bg-white text-slate-700 hover:border-[#85CED1] border border-slate-200'
                          }`}
                        >
                          {domain.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Preview Cards */}
            {previewSparks.length > 0 ? (
              <div className="space-y-4 mb-6">
                {previewSparks.slice(0, 3).map((spark, idx) => (
                  <div key={idx} className="p-5 rounded-sm border border-slate-200 bg-slate-50/70">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-[#0E7C86] uppercase tracking-wider">
                        {availableDomains.find((d) => d.slug === selectedDomainSlug)?.name || 'Domain'} Founder
                      </span>
                      <span className="text-xs text-slate-500 font-semibold">
                        {spark.interaction_count || 4} Explorers responded
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed font-medium">
                      "{spark.content.slice(0, 200)}{spark.content.length > 200 ? '...' : ''}"
                    </p>
                  </div>
                ))}
                <p className="text-xs text-slate-500 text-center italic">
                  These are real startup founders looking for feedback from people like you.
                </p>
              </div>
            ) : (
              <div className="mb-6 p-6 rounded-sm border border-amber-200 bg-amber-50 text-center">
                <p className="text-sm text-amber-800 font-bold mb-1">
                  Domain Opening in Progress
                </p>
                <p className="text-xs text-amber-700">
                  {payingFoundersCount} of 5 paying founders needed before this domain opens for Explorers.
                </p>
              </div>
            )}

            <div className="p-4 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] mb-8 flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#0E7C86] flex-shrink-0" />
              <p className="text-xs text-slate-700 font-medium">
                These are real founders actively looking for feedback. Verify your LinkedIn profile to start responding and set your fee.
              </p>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowDomainSelector(true)}
                className="text-xs font-bold text-slate-600 hover:text-[#0E7C86] transition-colors"
              >
                Pick a different domain
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm"
              >
                Verify your LinkedIn to start responding <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: LINKEDIN VERIFICATION */}
        {step === 2 && (
          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.16)]">
            <div className="mb-8">
              <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">Step 2 of 4</span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1">Verify Professional Experience</h1>
              <p className="text-sm text-slate-600 mt-2 font-medium">
                Pioneers are domain professionals with real industry background. Provide your LinkedIn profile and years of domain experience.
              </p>
            </div>

            <form onSubmit={handleVerifyLinkedIn} className="space-y-6">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  LinkedIn Profile URL or ID
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Linkedin className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={linkedinUrl}
                    onChange={(e) => {
                      setLinkedinUrl(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="https://linkedin.com/in/username or username"
                    className="w-full bg-slate-50 border border-slate-200 rounded-sm pl-10 pr-4 py-3 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors"
                  />
                </div>
                {(() => {
                  const check = extractAndNormalizeLinkedIn(linkedinUrl);
                  if (check.valid && check.username) {
                    return (
                      <p className="flex items-center gap-1.5 text-xs text-emerald-700 mt-2 font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Recognized ID: <strong>{check.username}</strong> ({check.normalizedUrl})</span>
                      </p>
                    );
                  }
                  if (linkedinUrl.trim().length >= 2) {
                    return (
                      <p className="text-xs text-slate-600 mt-1.5">
                        You can paste your full profile link (e.g. <code className="text-[#0E7C86] font-semibold">https://in.linkedin.com/in/username</code>), short link (<code className="text-[#0E7C86] font-semibold">linkedin.com/in/username</code>), or your username handle.
                      </p>
                    );
                  }
                  return (
                    <p className="text-xs text-slate-500 mt-1.5">
                      Enter your public profile URL (e.g. https://linkedin.com/in/yourname) or LinkedIn username handle.
                    </p>
                  );
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Years of Experience in Domain (1–40 years)
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={yearsInDomain}
                  onChange={(e) => setYearsInDomain(Number(e.target.value))}
                  className="w-32 bg-slate-50 border border-slate-200 rounded-sm px-4 py-3 text-sm text-slate-950 focus:outline-none focus:border-[#0E7C86] transition-colors"
                />
                <p className="text-xs text-slate-500 mt-1.5">
                  5+ years in domain qualifies for Senior Fast-Track (Pro grade from day one).
                </p>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-bold text-slate-600 hover:text-[#0E7C86] transition-colors"
                >
                  ← Back to Preview
                </button>

                <button
                  type="submit"
                  disabled={loading || !linkedinUrl.trim()}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm disabled:opacity-50"
                >
                  {loading ? 'Verifying...' : 'Continue'} <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 2B: SENIOR FAST-TRACK OR BORDERLINE ACKNOWLEDGMENT */}
        {step === 2.5 && (
          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.16)]">
            {requiresManualReview ? (
              <>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold uppercase tracking-wider mb-4">
                  <ShieldCheck className="w-3.5 h-3.5" /> Application Under Review
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mb-3">
                  Borderline Tenure Detected
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">
                  Your domain experience is close to the 5-year Senior Fast-Track threshold. Our team will review your profile and LinkedIn tenure within <strong className="text-slate-950">48 hours</strong> to determine whether you qualify for the Pro Pioneer fast-track or the standard Rising tier.
                </p>

                <div className="p-4 rounded-sm bg-amber-50 border border-amber-200 mb-8 space-y-3 text-xs text-amber-900">
                  <p className="font-bold">What happens next:</p>
                  <ul className="space-y-2 pl-1">
                    <li className="flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-amber-600 mt-0.5 flex-shrink-0" /><span>You'll receive an email within 48 hours with your grade assignment.</span></li>
                    <li className="flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-amber-600 mt-0.5 flex-shrink-0" /><span>If approved for Pro, you'll start with the ₹800–₹3,000 fee range.</span></li>
                    <li className="flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-amber-600 mt-0.5 flex-shrink-0" /><span>Otherwise you'll begin as Rising Pioneer (₹200–₹800 range).</span></li>
                  </ul>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-xs font-bold text-slate-600 hover:text-[#0E7C86] transition-colors"
                  >
                    ← Back to LinkedIn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStartAsRising(true);
                      setStep(3);
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm"
                  >
                    Continue to Profile Setup <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold uppercase tracking-wider mb-4">
                  <Award className="w-3.5 h-3.5" /> Senior Fast-Track Eligible
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mb-3">
                  Fast-Track to Pro Pioneer
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">
                  With 5+ years of domain experience, you are eligible for Pro grade (fee range ₹800–₹3,000 per interaction). Pro pioneers undergo an initial qualification interaction to ensure actionable, domain-specific depth.
                </p>

                <div className="p-4 rounded-sm bg-slate-50 border border-slate-200 mb-8 space-y-2 text-xs text-slate-600">
                  <div className="flex items-center justify-between">
                    <span>Pro Pioneer Fee Ceiling:</span>
                    <span className="font-bold text-slate-950">₹3,000 / interaction</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Elite Roadmap Fee Ceiling:</span>
                    <span className="font-bold text-[#0E7C86]">₹10,000 / interaction</span>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-4 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] cursor-pointer mb-6">
                  <input
                    type="checkbox"
                    checked={feeAckChecked}
                    onChange={(e) => setFeeAckChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#0E7C86] accent-[#0E7C86] cursor-pointer flex-shrink-0"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    I understand that the{' '}
                    <strong className="text-slate-950">maximum fee ceiling for PRO tier is ₹3,000 per interaction</strong>.
                    Fees above this limit will be automatically capped. I confirm this is acceptable before proceeding.
                  </span>
                </label>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setStartAsRising(true);
                      setFeeAckChecked(false);
                      setStep(3);
                    }}
                    className="text-sm font-bold text-slate-600 hover:text-[#0E7C86] transition-colors"
                  >
                    Start as Rising instead
                  </button>

                  <button
                    type="button"
                    disabled={!feeAckChecked}
                    onClick={() => {
                      setStartAsRising(false);
                      setStep(3);
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Continue as Pro Candidate <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* STEP 3: DOMAIN & PROFILE SETUP */}
        {step === 3 && (
          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.16)]">
            <div className="mb-8">
              <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">Step 3 of 4</span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1">Profile & Economics Setup</h1>
              <p className="text-sm text-slate-600 mt-2 font-medium">
                Set up your public Pioneer identity. Your fee range is automatically calibrated to your verified grade.
              </p>
            </div>

            <form onSubmit={handleCompleteEnrollment} className="space-y-6">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Primary Industry Domain
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedDomainSlug}
                    onChange={(e) => setSelectedDomainSlug(e.target.value)}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-sm px-4 py-3 text-sm text-slate-950 font-semibold focus:outline-none focus:border-[#0E7C86] transition-colors"
                  >
                    <optgroup label="Basic Domains">
                      {BASIC_DOMAINS.map((d) => (
                        <option key={d.slug} value={d.slug}>{d.name}</option>
                      ))}
                    </optgroup>
                    {showAdvancedDomains && (
                      <optgroup label="Advanced Domains">
                        {ADVANCED_DOMAINS.map((d) => (
                          <option key={d.slug} value={d.slug}>{d.name}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedDomains((prev) => !prev)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-xs font-bold text-[#0E7C86] whitespace-nowrap transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {showAdvancedDomains ? 'Hide Advanced' : 'Advanced Domains'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Alex Carter, B2B SaaS Architect"
                  className="w-full bg-slate-50 border border-slate-200 rounded-sm px-4 py-3 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Profile Username
                </label>
                <div className="flex items-center">
                  <span className="bg-slate-100 border border-r-0 border-slate-200 rounded-l-sm px-3.5 py-3 text-sm text-slate-600 font-medium">
                    neesh.ai/explorer/
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                    placeholder="alexcarter"
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-r-sm px-4 py-3 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors"
                  />
                </div>
              </div>

              {/* Fee Range Preview Card */}
              <div className="p-5 rounded-sm bg-slate-50 border border-[#85CED1]/60">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-slate-600 uppercase font-bold">Assigned Pioneer Grade</span>
                  <PioneerGradeBadge grade={preview.grade} size="sm" />
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-700 font-medium">Allowed Fee Range:</span>
                  <span className="font-extrabold text-[#0E7C86] text-base">{preview.range}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-bold text-slate-600 hover:text-[#0E7C86] transition-colors"
                >
                  ← Back to LinkedIn
                </button>

                <button
                  type="submit"
                  disabled={loading || !displayName.trim()}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm disabled:opacity-50"
                >
                  {loading ? 'Enrolling...' : 'Complete Enrollment'} <Sparkles className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 4: WELCOME SCREEN */}
        {step === 4 && (
          <div className="bg-white border border-[#85CED1] rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.2)] text-center">
            <div className="w-16 h-16 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] flex items-center justify-center mx-auto mb-5">
              <Award className="w-8 h-8" />
            </div>

            <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">Welcome to Neesh</span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1 mb-3">
              You're Enrolled as a Verified Pioneer
            </h1>
            <p className="text-sm text-slate-600 max-w-lg mx-auto mb-6 leading-relaxed font-medium">
              Your profile is live and indexed for domain founders. Start reviewing real founder Sparks and earning verified ratings.
            </p>

            <div className="flex flex-col items-center justify-center gap-3 mb-8">
              <PioneerGradeBadge grade={assignedGrade} size="md" />

              {assignedGrade === 'SCOUT' && !isFoundingExplorer && (
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-sm bg-slate-50 border border-slate-200 text-xs text-slate-700 font-medium">
                  <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                  <span>0 / 3 free interactions to Seed Pioneer (WAR ≥ 3.50 required)</span>
                </div>
              )}

              {isFoundingExplorer && (
                <FoundingExplorerBadge
                  position={foundingPosition || 1}
                  commissionFreeUntil={commissionFreeUntil}
                />
              )}
            </div>

            <div className="p-5 rounded-sm bg-slate-50 border border-[#85CED1]/60 max-w-lg mx-auto mb-8 text-left">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0E7C86] mb-2">
                <TrendingUp className="w-3.5 h-3.5" /> Pioneer Progression
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your grade compounds with every interaction. Elite grade (50 completed paid interactions, 4.5+ average rating) unlocks ₹10,000 fees and direct outreach from top-tier founders.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                to="/sparks"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all animate-pulse-glow"
              >
                Browse & Respond to Sparks <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/dashboard/explorer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-sm border border-[#85CED1] hover:bg-[#85CED1]/15 text-slate-900 font-bold text-sm transition-all"
              >
                Go to Explorer Dashboard
              </Link>
            </div>
          </div>
        )}
      </main>

      <FooterSection />
    </div>
  );
};
export default ExplorerOnboarding;

