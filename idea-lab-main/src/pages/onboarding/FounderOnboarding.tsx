import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Flame, HelpCircle, Layers, Lightbulb, MessageSquare, PartyPopper, Plus, Wand2, X } from 'lucide-react';
import { BusyLabel, Field } from '@/components/auth/AuthParts';
import { ChoiceTick, choiceClass } from '@/components/feed/FeedParts';
import { DomainPicker, OnboardingPage, StepButtons } from '@/components/onboarding/OnboardingParts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import apiClient from '@/lib/api';
import { mergeWithBackendDomains, type DomainCatalogItem } from '@/lib/domains';
import { cn } from '@/lib/utils';

type DomainItem = DomainCatalogItem;

const DEFAULT_FOCUS_TAGS = [
  'Market Feasibility',
  'Pricing & WTP',
  'Competitor Moat',
  'GTM Strategy',
  'Technical Architecture',
];

const STEPS = ['Field', 'Your Spark', 'Done'] as const;

const SPARK_TYPES = [
  { value: 'idea', icon: Lightbulb, label: 'Idea', text: 'Something you want to build' },
  { value: 'problem', icon: HelpCircle, label: 'Problem', text: 'Something you want to check' },
  { value: 'discussion', icon: MessageSquare, label: 'Question', text: 'Something you want to ask' },
] as const;

const EXAMPLE = {
  title: 'Clinic visits that book themselves',
  body: 'Small clinics lose patients because nobody answers the phone. We answer on WhatsApp and book the visit. Would a clinic with two doctors pay for this each month?',
};

export const FounderOnboarding = () => {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  // State machine: 1 = Domain Selection, 2 = Post Spark, 3 = Confirmation
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Form state
  const [domains, setDomains] = useState<DomainItem[]>(mergeWithBackendDomains());
  const [selectedDomain, setSelectedDomain] = useState<DomainItem | null>(mergeWithBackendDomains()[0] || null);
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
    document.title = "Post your Spark | Neesh AI";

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

  const addTag = () => {
    const next = customTagInput.trim();
    if (next && focusTags.length < 8 && !focusTags.some((t) => t.toLowerCase() === next.toLowerCase())) {
      setFocusTags((prev) => [...prev, next]);
      setCustomTagInput('');
    }
  };

  const handlePostSpark = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedDomain) {
      setErrorMsg('Choose a field for your Spark first.');
      setStep(1);
      return;
    }

    if (!sparkTitle.trim()) {
      setErrorMsg('Give your Spark a title.');
      return;
    }

    if (sparkBody.trim().length < 50) {
      setErrorMsg(`Write a little more. You have ${sparkBody.trim().length} of 50 characters.`);
      return;
    }

    if (sentenceCount > 4) {
      setErrorMsg('Keep it to 4 sentences or fewer.');
      return;
    }

    if (!user) {
      setErrorMsg('Sign in first, so the Spark is yours.');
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
      setErrorMsg(err.message || 'We could not post your Spark. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const signIn = !user && (
    <Button asChild variant="outline">
      <Link to="/login?returnTo=/onboarding/founder">Sign in</Link>
    </Button>
  );

  if (step === 1) {
    return (
      <OnboardingPage steps={STEPS} current={0} icon={Layers} label="Step 1 of 3" title="Choose Your" accent="Field" text="We show your Spark to Explorers who know this field." error={errorMsg} errorAction={signIn}>
        <DomainPicker domains={domains} value={selectedDomain?.slug} onChange={setSelectedDomain} />
        <StepButtons>
          <p className="text-[15px] text-muted-foreground">
            Chosen: <strong className="text-foreground">{selectedDomain?.name || 'none yet'}</strong>
          </p>
          <Button size="lg" disabled={!selectedDomain} onClick={() => setStep(2)}>
            Next <ArrowRight aria-hidden="true" />
          </Button>
        </StepButtons>
      </OnboardingPage>
    );
  }

  if (step === 3) {
    return (
      <OnboardingPage steps={STEPS} current={3} icon={PartyPopper} label="Done" title="Your Spark Is" accent="Live" text={`Explorers in ${selectedDomain?.name || 'your field'} can read it now.`}>
        <ol className="space-y-4">
          {[
            ['First 48 hours', 'Any Explorer can answer for free.'],
            ['Rate each answer', 'Your ratings count towards your Spotlight.'],
            ['5 Explorers', 'Your Spotlight page opens and people can find you.'],
          ].map(([title, text], i) => (
            <li key={title} className="flex gap-4">
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-brand-foreground">
                {i + 1}
              </span>
              <span>
                <span className="block text-base font-bold">{title}</span>
                <span className="block text-[15px] text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        <StepButtons>
          <Button asChild size="lg" variant="outline">
            <Link to="/dashboard/founder">My space</Link>
          </Button>
          <Button asChild size="lg">
            <Link to={createdSparkId ? `/spark/${createdSparkId}?manage=1` : '/dashboard/founder'}>
              See My Spark <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </StepButtons>
      </OnboardingPage>
    );
  }

  const checks = [
    { ok: Boolean(sparkTitle.trim()), label: 'A title' },
    { ok: isContentLengthValid, label: '50 characters or more' },
    { ok: Boolean(sparkBody.trim()) && isSentenceCountValid, label: '4 sentences or fewer' },
  ];

  return (
    <OnboardingPage steps={STEPS} current={1} icon={Flame} label="Step 2 of 3" title="Write Your" accent="Spark" text={`Posting in ${selectedDomain?.name}. A few short sentences are enough.`} error={errorMsg} errorAction={signIn}>
      <form onSubmit={handlePostSpark} className="space-y-6">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">What is it?</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {SPARK_TYPES.map((t) => (
              <label key={t.value} className={cn(choiceClass(sparkType === t.value), 'relative flex cursor-pointer items-start gap-3 p-4 sm:flex-col')}>
                <input type="radio" name="spark-type" className="sr-only" checked={sparkType === t.value} onChange={() => setSparkType(t.value)} />
                <t.icon className="h-5 w-5 shrink-0 text-icon" aria-hidden="true" />
                <span className="flex-1">
                  <span className="block font-bold">{t.label}</span>
                  <span className="block text-sm text-muted-foreground">{t.text}</span>
                </span>
                <span className="sm:absolute sm:right-3 sm:top-3">
                  <ChoiceTick on={sparkType === t.value} />
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Title" value={sparkTitle} onChange={(e) => setSparkTitle(e.target.value)} placeholder={EXAMPLE.title} />

        <div>
          <div className="mb-1 flex items-center justify-between gap-3">
            <label htmlFor="spark-body" className="text-sm font-semibold">
              Your Spark
            </label>
            <button
              type="button"
              onClick={() => {
                setSparkTitle(EXAMPLE.title);
                setSparkBody(EXAMPLE.body);
                setErrorMsg(null);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link hover:underline"
            >
              <Wand2 className="h-4 w-4" aria-hidden="true" /> Use an example
            </button>
          </div>
          <Textarea
            id="spark-body"
            rows={5}
            value={sparkBody}
            onChange={(e) => setSparkBody(e.target.value)}
            placeholder="What is the problem? What is your idea? What do you want to know?"
            className="text-base leading-relaxed"
            aria-describedby="spark-checks"
          />
          <ul id="spark-checks" className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {checks.map((k) => (
              <li key={k.label} className={cn('flex items-center gap-1.5', k.ok ? 'font-semibold' : 'text-muted-foreground')}>
                <span aria-hidden="true" className={cn('flex h-5 w-5 items-center justify-center rounded-full border', k.ok ? 'border-brand bg-brand text-brand-foreground' : 'border-input')}>
                  {k.ok && <Check className="h-3.5 w-3.5" />}
                </span>
                {k.label}
                {k.ok && <span className="sr-only">, done</span>}
              </li>
            ))}
          </ul>
        </div>

        <details className="rounded-2xl border border-border">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-2 text-[15px] font-bold">What should Explorers look at? ({focusTags.length})</summary>
          <div className="space-y-4 px-4 pb-4">
            <div className="flex flex-wrap gap-2">
              {focusTags.map((tag) => (
                <span key={tag} className={cn('inline-flex min-h-11 items-center rounded-lg border border-link/25 bg-tint text-sm font-semibold text-link', focusTags.length > 1 ? 'pl-3' : 'px-3')}>
                  {tag}
                  {focusTags.length > 1 && (
                    <button type="button" onClick={() => setFocusTags((prev) => prev.filter((t) => t !== tag))} aria-label={`Remove ${tag}`} className="flex h-11 w-10 items-center justify-center rounded-lg hover:bg-card">
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            {focusTags.length < 8 && (
              <div className="flex gap-2">
                <Input
                  aria-label="Add your own topic"
                  maxLength={32}
                  value={customTagInput}
                  onChange={(e) => setCustomTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="Add your own topic"
                />
                <Button type="button" variant="outline" onClick={addTag}>
                  <Plus aria-hidden="true" /> Add
                </Button>
              </div>
            )}
            <button type="button" onClick={() => setFocusTags(DEFAULT_FOCUS_TAGS)} className="min-h-11 text-sm font-semibold text-link hover:underline">
              Go back to the usual topics
            </button>
          </div>
        </details>

        <StepButtons>
          <Button type="button" size="lg" variant="outline" onClick={() => setStep(1)}>
            <ArrowLeft aria-hidden="true" /> Back
          </Button>
          <Button type="submit" size="lg" disabled={loading}>
            <BusyLabel busy={loading} icon={Flame} busyText="Posting...">
              Post for Free
            </BusyLabel>
          </Button>
        </StepButtons>
      </form>
    </OnboardingPage>
  );
};

export default FounderOnboarding;
