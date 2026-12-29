import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

export interface TourStep {
  id: string;
  tab: "overview" | "blog" | "knowledge" | "audience" | "elevator-pitch" | "chatbot";
  title: string;
  description: string;
}

export const TOUR_STEPS: TourStep[] = [
  { id: "stage1_overview", tab: "overview", title: "Overview", description: "See who opened your page, who is interested and what they did." },
  { id: "stage2_spotlight", tab: "blog", title: "Spotlight page", description: "Write the page people see when they open your startup." },
  { id: "stage2_knowledge", tab: "knowledge", title: "Teach your chatbot", description: "Add your files and answers, so the chatbot can reply to visitors for you." },
  { id: "stage3_audience", tab: "audience", title: "Audience", description: "Everyone who visited or replied is here. Save the best ones and answer them." },
];

interface GuidedProductTourProps {
  isOpen: boolean;
  onClose: () => void;
  currentTab?: string;
  onSelectTab: (tab: "overview" | "blog" | "knowledge" | "audience" | "elevator-pitch" | "chatbot") => void;
  onOpenStage3?: () => void;
}

export default function GuidedProductTour({
  isOpen,
  onClose,
  currentTab,
  onSelectTab,
  onOpenStage3,
}: GuidedProductTourProps) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const wasOpenRef = useRef(false);

  // When tour opens, initialize step index to match current tab once
  useEffect(() => {
    if (isOpen && !wasOpenRef.current && currentTab) {
      const matchIdx = TOUR_STEPS.findIndex((s) => s.tab === currentTab);
      if (matchIdx !== -1) {
        setCurrentStepIndex(matchIdx);
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, currentTab]);

  const step = TOUR_STEPS[currentStepIndex];

  // Auto-switch tabs only when user advances step to a different tab
  useEffect(() => {
    if (isOpen && step && currentTab !== step.tab) {
      onSelectTab(step.tab);
      if (step.id === "stage3_pilot" && onOpenStage3) {
        onOpenStage3();
      }
    }
  }, [isOpen, currentStepIndex, step?.tab]);

  if (!isOpen || !step) return null;

  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === TOUR_STEPS.length - 1;

  const handleNext = () => {
    if (isLastStep) {
      onClose();
    } else {
      setCurrentStepIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (!isFirstStep) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Show me around"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed inset-x-3 bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px))] z-50 rounded-3xl border border-border bg-card p-5 shadow-xl motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 md:inset-x-auto md:bottom-6 md:right-6 md:w-96"
    >
      <p className="text-sm font-semibold text-link">
        {currentStepIndex + 1} of {TOUR_STEPS.length}
      </p>
      <div aria-live="polite">
        <h2 className="mt-1 text-xl font-bold tracking-tight">{step.title}</h2>
        <p className="mt-1 text-base text-muted-foreground">{step.description}</p>
      </div>
      <div className="mt-4 flex gap-2">
        <Button onClick={handleNext}>{isLastStep ? "Done" : "Next"}</Button>
        {!isFirstStep && (
          <Button variant="secondary" onClick={handlePrev}>
            Back
          </Button>
        )}
        {!isLastStep && (
          <Button variant="ghost" className="ml-auto" onClick={onClose}>
            Skip
          </Button>
        )}
      </div>
    </div>
  );
}
