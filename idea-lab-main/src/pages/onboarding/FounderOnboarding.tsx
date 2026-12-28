import React, { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { DomainProofWidget } from '@/components/DomainProofWidget';
import apiClient from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { Sparkles, ArrowRight, CheckCircle2, AlertCircle, Rocket, Layers, ChevronDown, Plus, X } from 'lucide-react';
import {
  BASIC_DOMAINS,
  ADVANCED_DOMAINS,
  mergeWithBackendDomains,
  type DomainCatalogItem,
} from '@/lib/domains';

type DomainItem = DomainCatalogItem;

const DEFAULT_FOCUS_TAGS = [
  'Market Feasibility',
  'Pricing & WTP',
  'Competitor Moat',
  'GTM Strategy',
  'Technical Architecture',
];

export const FounderOnboarding: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  // State machine: 1 = Domain Selection, 2 = Post Spark, 3 = Confirmation
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Form state
  const [domains, setDomains] = useState<DomainItem[]>(mergeWithBackendDomains());
  const [selectedDomain, setSelectedDomain] = useState<DomainItem | null>(mergeWithBackendDomains()[0] || null);
  const [showAdvancedDomains, setShowAdvancedDomains] = useState(false);
  const [sparkTitle, setSparkTitle] = useState('');
  const [sparkType, setSparkType] = useState<'idea' | 'problem' | 'discussion'>('idea');
  const [sparkBody, setSparkBody] = useState(() => searchParams.get('q') || '');
  const [focusTags, setFocusTags] = useState<string[]>(DEFAULT_FOCUS_TAGS);
  const [customTagInput, setCustomTagInput] = useState('');
  const [createdSparkId, setCreatedSparkId] = useState<string | null>(null);

  // Validation & UI state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Founder Onboarding — Post Your Spark | Neesh";

    // Fetch active domains and merge with canonical Basic + Advanced catalog
    const fetchDomains = async () => {
      try {
        const data = await apiClient.get<any>('/api/domains');
        const merged = mergeWithBackendDomains(data.domains || data || []);
        setDomains(merged);
        if (merged.length > 0) setSelectedDomain((prev) => prev || merged[0]);
      } catch (err) {
        const defaults = mergeWithBackendDomains();
        setDomains(defaults);
        setSelectedDomain((prev) => prev || defaults[0]);
      }
    };

    fetchDomains();
  }, []);

  // Sentence count calculation: matches ending punctuation (. ? !) or line breaks
  const countSentences = (text: string): number => {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    // Normalize by ensuring final punctuation if long enough
    const normalized = /[.!?]$/.test(trimmed) ? trimmed : trimmed + '.';
    const matches = normalized.match(/[^.!?\n]+[.!?]+(\s|$)/g);
    return matches ? matches.length : (trimmed.length >= 80 ? 2 : 1);
  };

  const sentenceCount = countSentences(sparkBody);
  const isContentLengthValid = sparkBody.trim().length >= 50;
  const isSentenceCountValid = sentenceCount <= 4;

  const handlePostSpark = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedDomain) {
      setErrorMsg('Please select a domain for your startup idea in Step 1.');
      setStep(1);
      return;
    }

    if (!sparkTitle.trim()) {
      setErrorMsg('Please enter a startup title / project name.');
      return;
    }

    if (sparkBody.trim().length < 50) {
      setErrorMsg(`Spark content must be at least 50 characters (currently ${sparkBody.trim().length} characters). Add a bit more detail about your customer problem and proposed solution.`);
      return;
    }

    if (sentenceCount > 4) {
      setErrorMsg('Please keep your spark concise (maximum 4 sentences).');
      return;
    }

    if (!user) {
      setErrorMsg('Please sign in first so your Spark is linked to your Founder account.');
      return;
    }

    setLoading(true);
    try {
      const data = await apiClient.post<any>('/api/sparks', {
        domain_id: selectedDomain.id,
        domain: selectedDomain.slug,
        title: sparkTitle.trim(),
        content: sparkBody.trim(),
        spark_type: sparkType,
        feedback_tags: focusTags.length > 0 ? focusTags : DEFAULT_FOCUS_TAGS,
      });

      setCreatedSparkId(data.id || data.spark?.id || 'spark-dev');
      setStep(3); // Advance to confirmation
    } catch (err: any) {
      setErrorMsg(err.message || 'Error creating spark. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="fixed top-20 left-1/4 w-[420px] h-[420px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
        {/* Step Indicator */}
        <div className="flex items-center justify-center gap-2 sm:gap-4 mb-10">
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-sm text-xs font-bold ${
            step === 1 ? 'bg-[#85CED1]/25 text-[#0E7C86] border border-[#85CED1]' : 'text-slate-500'
          }`}>
            <span className="w-5 h-5 rounded-sm bg-white border border-slate-200 flex items-center justify-center text-[10px]">1</span>
            Domain
          </div>
          <div className="w-6 h-px bg-[#85CED1]/60" />
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-sm text-xs font-bold ${
            step === 2 ? 'bg-[#85CED1]/25 text-[#0E7C86] border border-[#85CED1]' : 'text-slate-500'
          }`}>
            <span className="w-5 h-5 rounded-sm bg-white border border-slate-200 flex items-center justify-center text-[10px]">2</span>
            Post Spark
          </div>
          <div className="w-6 h-px bg-[#85CED1]/60" />
          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-sm text-xs font-bold ${
            step === 3 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'text-slate-500'
          }`}>
            <span className="w-5 h-5 rounded-sm bg-white border border-slate-200 flex items-center justify-center text-[10px]">3</span>
            Confirmation
          </div>
        </div>

        {errorMsg && (
          <div className="mb-6 p-4 rounded-sm bg-red-50 border border-red-200 text-red-700 text-sm flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {!user && (
              <Link
                to="/login?returnTo=/onboarding/founder"
                className="px-3.5 py-1.5 rounded-sm bg-red-600 hover:bg-red-700 text-white text-xs font-bold shrink-0"
              >
                Sign in to Continue →
              </Link>
            )}
          </div>
        )}

        {/* STEP 1: DOMAIN SELECTION */}
        {step === 1 && (
          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.16)]">
            <div className="mb-8">
              <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">Step 1 of 3</span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1">Select Your Industry Domain</h1>
              <p className="text-sm text-slate-600 mt-2 font-medium">
                Pioneers evaluate your startup inside focused domain pools. Choose the domain that best represents your core customer.
              </p>
            </div>

            {/* Basic Domains Upfront */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Core & Basic Domains
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  {(domains.filter((d) => d.tier === 'basic').length || BASIC_DOMAINS.length)} industries
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(domains.some((d) => d.tier === 'basic') ? domains.filter((d) => d.tier === 'basic') : BASIC_DOMAINS).map((dom) => {
                  const isSelected = selectedDomain?.id === dom.id;
                  return (
                    <button
                      key={dom.id}
                      type="button"
                      onClick={() => setSelectedDomain(dom)}
                      className={`text-left p-4 rounded-sm border transition-all ${
                        isSelected
                          ? 'border-[#85CED1] bg-[#85CED1]/15 shadow-[0_0_16px_rgba(133,206,209,0.28)]'
                          : 'border-slate-200 bg-slate-50/70 hover:border-[#85CED1]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-extrabold text-sm text-slate-950">{dom.name}</span>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-[#0E7C86] shrink-0" />}
                      </div>

                      <div className="text-[11px]">
                        {dom.isOpen ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Explorer signup open
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            {dom.activeFounderCount || 2} of 5 founders
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Advanced Domains Option Inside */}
            <div className="mb-8 border border-[#85CED1]/60 rounded-sm bg-slate-50/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvancedDomains((prev) => !prev)}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#85CED1]/10 transition-colors"
              >
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Sparkles className="w-4 h-4 text-[#0E7C86]" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                    Advanced Domains
                  </span>
                  <span className="px-2 py-0.5 rounded-sm bg-[#85CED1]/25 text-[#0E7C86] text-[10px] font-bold">
                    Specialized & Deep-Tech ({(domains.filter((d) => d.tier === 'advanced').length || ADVANCED_DOMAINS.length)})
                  </span>
                  {selectedDomain?.tier === 'advanced' && (
                    <span className="text-xs font-bold text-[#0E7C86]">
                      · Selected: {selectedDomain.name}
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E7C86]">
                  {showAdvancedDomains ? 'Hide' : 'Explore'}
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showAdvancedDomains ? 'rotate-180' : ''}`}
                  />
                </span>
              </button>

              {showAdvancedDomains && (
                <div className="p-4 pt-2 border-t border-[#85CED1]/40 bg-white">
                  <p className="text-xs text-slate-500 mb-3">
                    Built for frontier, technical, and specialized vertical startups.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(domains.some((d) => d.tier === 'advanced') ? domains.filter((d) => d.tier === 'advanced') : ADVANCED_DOMAINS).map((dom) => {
                      const isSelected = selectedDomain?.id === dom.id;
                      return (
                        <button
                          key={dom.id}
                          type="button"
                          onClick={() => setSelectedDomain(dom)}
                          className={`text-left p-4 rounded-sm border transition-all ${
                            isSelected
                              ? 'border-[#85CED1] bg-[#85CED1]/15 shadow-[0_0_16px_rgba(133,206,209,0.28)]'
                              : 'border-slate-200 bg-slate-50/70 hover:border-[#85CED1]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-extrabold text-sm text-slate-950">{dom.name}</span>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-[#0E7C86] shrink-0" />}
                          </div>
                          {dom.subtitle && (
                            <p className="text-[11px] text-slate-500 mb-2 line-clamp-2">{dom.subtitle}</p>
                          )}
                          <div className="text-[11px]">
                            {dom.isOpen ? (
                              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Explorer signup open
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                {dom.activeFounderCount || 2} of 5 founders
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!selectedDomain}
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm disabled:opacity-50"
              >
                Continue to Step 2 <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: POST YOUR SPARK */}
        {step === 2 && (
          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.16)]">
            <div className="mb-8">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">Step 2 of 3</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSparkTitle('NexaFlow — Real-time B2B Churn Prevention Co-pilot');
                      setSparkBody('We are building an AI co-pilot that detects churn risk from product telemetry in real time. The platform triggers proactive retention playbooks automatically before customers cancel. We want domain experts to validate whether customer success teams will pay $199/month for this automation.');
                      setErrorMsg(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#85CED1]/20 hover:bg-[#85CED1]/35 text-[#0E7C86] border border-[#85CED1] text-xs font-bold transition-all"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Fill Sample Spark
                  </button>
                  <span className="text-xs text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-sm font-semibold">
                    Domain: {selectedDomain?.name}
                  </span>
                </div>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1">Post Your Startup Spark</h1>
              <p className="text-sm text-slate-600 mt-2 font-medium">
                A Spark is a concise 3-sentence summary of your startup concept. Verified Pioneers review it to provide targeted feedback.
              </p>
            </div>

            <form onSubmit={handlePostSpark} className="space-y-6">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Spark Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 'idea' as const, label: 'Idea', desc: 'Solution or startup concept' },
                    { value: 'problem' as const, label: 'Problem', desc: 'Pain point to validate' },
                    { value: 'discussion' as const, label: 'Discussion', desc: 'Open question or trade-off' },
                  ].map((opt) => {
                    const active = sparkType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setSparkType(opt.value)}
                        className={`text-left p-3 rounded-sm border transition-all ${
                          active
                            ? 'border-[#0E7C86] bg-[#85CED1]/20 text-slate-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#85CED1]'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{opt.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Startup Title / Project Name
                  </label>
                  <span className="text-xs text-slate-500">({sparkTitle.length} chars)</span>
                </div>
                <input
                  type="text"
                  value={sparkTitle}
                  onChange={(e) => setSparkTitle(e.target.value)}
                  placeholder="e.g., NexaFlow — Real-time Churn Automation"
                  className="w-full bg-slate-50 border border-slate-200 rounded-sm px-4 py-3 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Your 3-Sentence Spark Body
                  </label>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-2 py-0.5 rounded-sm font-semibold ${
                      isContentLengthValid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {sparkBody.trim().length} chars (min 50)
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-sm font-semibold ${
                      isSentenceCountValid ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {sentenceCount} sentences (max 4)
                    </span>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={sparkBody}
                  onChange={(e) => setSparkBody(e.target.value)}
                  placeholder="Sentence 1: What problem are you solving? Sentence 2: How does your solution work? Sentence 3: What is your primary hypothesis or biggest question for domain experts?"
                  className="w-full bg-slate-50 border border-slate-200 rounded-sm p-4 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors leading-relaxed"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-200 text-xs">
                  <div className={`flex items-center gap-1.5 ${sparkTitle.trim() ? 'text-emerald-700 font-semibold' : 'text-slate-500'}`}>
                    <CheckCircle2 className={`w-3.5 h-3.5 ${sparkTitle.trim() ? 'text-emerald-600' : 'text-slate-400'}`} />
                    <span>Title entered</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${isContentLengthValid ? 'text-emerald-700 font-semibold' : 'text-slate-500'}`}>
                    <CheckCircle2 className={`w-3.5 h-3.5 ${isContentLengthValid ? 'text-emerald-600' : 'text-slate-400'}`} />
                    <span>At least 50 characters</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${isSentenceCountValid ? 'text-emerald-700 font-semibold' : 'text-slate-500'}`}>
                    <CheckCircle2 className={`w-3.5 h-3.5 ${isSentenceCountValid ? 'text-emerald-600' : 'text-slate-400'}`} />
                    <span>Up to 4 sentences</span>
                  </div>
                </div>
              </div>

              {/* Customizable Pioneer Review Focus Areas */}
              <div className="p-4 rounded-sm bg-slate-50 border border-[#85CED1]/60 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Review Focus Areas for Pioneers (Customizable)
                    </label>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Choose up to 8 feedback categories Pioneers can tag when reviewing your Spark.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFocusTags(DEFAULT_FOCUS_TAGS)}
                    className="text-[11px] font-bold text-[#0E7C86] hover:underline"
                  >
                    Reset defaults
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {focusTags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-white border border-[#85CED1] text-xs font-semibold text-slate-800"
                    >
                      {tag}
                      {focusTags.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setFocusTags((prev) => prev.filter((t) => t !== tag))}
                          className="text-slate-400 hover:text-red-500"
                          aria-label={`Remove ${tag}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>

                {focusTags.length < 8 && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={32}
                      value={customTagInput}
                      onChange={(e) => setCustomTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const next = customTagInput.trim();
                          if (next && !focusTags.some((t) => t.toLowerCase() === next.toLowerCase())) {
                            setFocusTags((prev) => [...prev, next]);
                            setCustomTagInput('');
                          }
                        }
                      }}
                      placeholder="Add custom topic (e.g., Unit Economics, Compliance)..."
                      className="flex-1 bg-white border border-slate-200 rounded-sm px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = customTagInput.trim();
                        if (next && !focusTags.some((t) => t.toLowerCase() === next.toLowerCase())) {
                          setFocusTags((prev) => [...prev, next]);
                          setCustomTagInput('');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3.5 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="flex items-center gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                  {!user && (
                    <Link
                      to="/login?returnTo=/onboarding/founder"
                      className="px-3 py-1.5 rounded-sm bg-red-600 hover:bg-red-700 text-white text-xs font-bold shrink-0"
                    >
                      Sign in to Continue →
                    </Link>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-bold text-slate-600 hover:text-[#0E7C86] transition-colors"
                >
                  ← Back to Domain Selection
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Posting...' : 'Post Spark (Free)'} <Sparkles className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 3: CONFIRMATION & NEXT STEPS */}
        {step === 3 && (
          <div className="bg-white border border-[#85CED1] rounded-sm p-6 sm:p-8 shadow-[0_12px_32px_rgba(133,206,209,0.2)] text-center">
            <div className="w-16 h-16 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] flex items-center justify-center mx-auto mb-5">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">Spark Activated</span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1 mb-3">
              Your Spark is Live!
            </h1>
            <p className="text-sm text-slate-600 max-w-lg mx-auto mb-8 leading-relaxed">
              Your startup is now published to the <strong className="text-slate-950">{selectedDomain?.name}</strong> domain pool. Verified Explorers and Pioneers will review your concept and provide structured signals.
            </p>

            <div className="max-w-md mx-auto mb-8 text-left">
              <div className="text-xs font-bold text-[#0E7C86] mb-2 uppercase tracking-wider text-center">
                Live Domain Activity
              </div>
              <DomainProofWidget slug={selectedDomain?.slug} />
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4 border-t border-slate-200">
              <Link
                to={createdSparkId ? `/spark/${createdSparkId}` : `/dashboard/founder`}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all"
              >
                View Your Spark <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/dashboard/founder"
                className="w-full sm:w-auto px-6 py-3 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-slate-900 font-bold text-sm transition-all"
              >
                Go to Dashboard
              </Link>
            </div>
            <p className="text-[11px] text-slate-500 mt-4">
              Your Spark is open for 48 hours (2 days) for free Explorer feedback. If it does not reach 5 Explorer interactions by then, Invite Passes ($1 = 24 hrs & 10 invites) unlock on your Spark page.
            </p>
          </div>
        )}
      </main>

      <FooterSection />
    </div>
  );
};
export default FounderOnboarding;

