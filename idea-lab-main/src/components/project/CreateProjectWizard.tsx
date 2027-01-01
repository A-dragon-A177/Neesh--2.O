import { useState, useCallback, useEffect, useRef } from "react";
import { ChevronRight, Layers, Loader2, Send, X } from "lucide-react";
import { BusyLabel, Field } from "@/components/auth/AuthParts";
import { Chip, Eyebrow } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BASIC_DOMAINS, ADVANCED_DOMAINS } from "@/lib/domains";
import { type CreateProjectInput, type Project, type UpdateProjectInput } from "@/hooks/useProjects";
import { type UpdateBlogInput } from "@/hooks/useBlogs";
import { generateBlogCustomFields } from "@/lib/spotlightSections";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import chatbotAvatar from "@/assets/chatbot-avatar.png";

// ─── Constants ────────────────────────────────────────────────
const BASIC_INDUSTRIES = BASIC_DOMAINS.map((d) => d.name);
const ADVANCED_INDUSTRIES = ADVANCED_DOMAINS.map((d) => d.name);

const STARTUP_STAGES = [
  { value: "IDEA", label: "Idea" },
  { value: "PRE_MVP", label: "Pre-MVP" },
  { value: "MVP_PROTOTYPE", label: "MVP / Prototype" },
  { value: "BETA_WITH_USERS", label: "Beta with Users" },
  { value: "LAUNCHED", label: "Launched" },
];

const EARLY_QA_STAGES = new Set(["IDEA", "PRE_MVP"]);

// ─── Spotlight Story Questions (no validation/report math) ────
interface ChatQuestion {
  id: string;
  agentMessage: string;
  placeholder: string;
  sectionTitle: string;
}

const CHAT_QUESTIONS: ChatQuestion[] = [
  {
    id: "problem_story",
    agentMessage:
      "Let's start with the problem you're solving. Describe a real situation where someone had this problem. What went wrong?",
    placeholder:
      "Describe the problem in brief. Paint a real scenario with specific details about who faced it and how it impacted them...",
    sectionTitle: "The Problem",
  },
  {
    id: "our_solution",
    agentMessage:
      "Great insight! Now, what are you building and how does it solve this problem differently?",
    placeholder:
      "Explain your solution and what makes it different. Describe the key features and why existing alternatives fall short...",
    sectionTitle: "What We're Building",
  },
  {
    id: "target_customer",
    agentMessage:
      "Who is your primary target customer? Describe your ideal customer profile.",
    placeholder:
      "Describe your ideal customer: their age, role, industry, pain points, and why they would use your solution...",
    sectionTitle: "Who It's For",
  },
  {
    id: "the_hook",
    agentMessage:
      "What's the one surprising fact or insight that would immediately grab your customer's attention?",
    placeholder:
      "Write a compelling hook: a surprising stat, bold claim, or relatable insight that grabs attention instantly...",
    sectionTitle: "The Hook",
  },
  {
    id: "founder_story",
    agentMessage:
      "What personal experience, observation, or event motivated you to build this startup?",
    placeholder:
      "Share your founder story: the personal experience, frustration, or 'aha moment' that led you to start building this...",
    sectionTitle: "The Founder's Story",
  },
  {
    id: "vision",
    agentMessage:
      "If your startup succeeds, what meaningful change will it create over the next few years?",
    placeholder:
      "Describe your long-term vision: the meaningful change your startup will create in the industry and for your customers...",
    sectionTitle: "Our Vision",
  },
  {
    id: "call_to_action",
    agentMessage:
      "One more thing: what kind of feedback or action do you want from readers? (Waitlist, feedback, etc.)",
    placeholder:
      "Write a clear call to action. Tell readers exactly how they can support, join your waitlist, or give feedback...",
    sectionTitle: "Get Involved",
  },
];

type WizardStep = "basic_info" | "chat";

interface ChatMessage {
  id: string;
  sender: "agent" | "user";
  text: string;
  timestamp: number;
}

interface CreateProjectWizardProps {
  project?: Project | null;
  fromSpark?: boolean;
  onClose: () => void;
  createProject: (input: CreateProjectInput) => Promise<Project | null>;
  updateProject: (id: string, input: UpdateProjectInput) => Promise<Project | null>;
  upsertBlog: (projectId: string, input: UpdateBlogInput) => Promise<any>;
  onProjectCreated: (project: Project, options?: { openEditor?: boolean }) => void;
  canCreateProject: boolean;
}

const CreateProjectWizard = ({
  project = null,
  fromSpark = false,
  onClose,
  createProject,
  updateProject,
  upsertBlog,
  onProjectCreated,
}: CreateProjectWizardProps) => {
  const [step, setStep] = useState<WizardStep>(project || fromSpark ? "chat" : "basic_info");
  const [questionIndex, setQuestionIndex] = useState(0);

  const [projectName, setProjectName] = useState("");
  const [oneLineDesc, setOneLineDesc] = useState("");
  const [industry, setIndustry] = useState("");
  const [startupStage, setStartupStage] = useState("");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const answersRef = useRef<Record<string, any>>({});
  const latestSaveSeq = useRef(0);
  const [chatInput, setChatInput] = useState("");
  const [isAgentTyping, setIsAgentTyping] = useState(false);

  const [createdProject, setCreatedProject] = useState<Project | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAgentTyping]);

  useEffect(() => {
    if (step === "chat" && !isAgentTyping) {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [step, isAgentTyping, questionIndex]);

  useEffect(() => {
    if (!project) return;
    setCreatedProject(project);
    setProjectName(project.title);
    setOneLineDesc(project.one_line_summary || "");
    setIndustry(project.industry || "");
    setStartupStage(project.startup_stage || "");

    // Spark conversions and existing projects start directly at the Spotlight Q&A questions
    let parsed: Record<string, any> = {};
    if (project.validation_answers) {
      try {
        parsed = JSON.parse(project.validation_answers) || {};
      } catch {
        parsed = {};
      }
    }

    // Map Spark fields into Spotlight story keys if they aren't populated yet
    if (!parsed.problem_story && typeof parsed.problem === "string" && parsed.problem.trim()) {
      parsed.problem_story = parsed.problem.trim();
    }
    if (!parsed.our_solution && typeof parsed.solution === "string" && parsed.solution.trim()) {
      parsed.our_solution = parsed.solution.trim();
    }

    answersRef.current = parsed;
    setAnswers(parsed);

    let firstUnanswered = CHAT_QUESTIONS.length;
    for (let i = 0; i < CHAT_QUESTIONS.length; i++) {
      const val = parsed[CHAT_QUESTIONS[i].id];
      if (val === undefined || val === null || String(val).trim() === "") {
        firstUnanswered = i;
        break;
      }
    }

    const allAnswered = firstUnanswered >= CHAT_QUESTIONS.length;
    const displayIndex = allAnswered ? CHAT_QUESTIONS.length - 1 : firstUnanswered;
    setQuestionIndex(displayIndex);

    const priorMessages: ChatMessage[] = [];
    const numHistoryQuestions = allAnswered ? CHAT_QUESTIONS.length : firstUnanswered;
    for (let i = 0; i < numHistoryQuestions; i++) {
      const q = CHAT_QUESTIONS[i];
      priorMessages.push({
        id: `agent-${i}`,
        sender: "agent",
        text: q.agentMessage,
        timestamp: Date.now() - (numHistoryQuestions - i) * 1000,
      });
      priorMessages.push({
        id: `user-${i}`,
        sender: "user",
        text: String(parsed[q.id] || ""),
        timestamp: Date.now() - (numHistoryQuestions - i) * 1000 + 500,
      });
    }

    if (allAnswered) {
      priorMessages.push({
        id: "agent-complete",
        sender: "agent",
        text: "Your Spotlight is ready! You can continue refining any section in the Spotlight Editor.",
        timestamp: Date.now(),
      });
    } else {
      priorMessages.push({
        id: `agent-${firstUnanswered}`,
        sender: "agent",
        text: CHAT_QUESTIONS[firstUnanswered].agentMessage,
        timestamp: Date.now(),
      });
    }

    setMessages(priorMessages);
    setStep("chat");
  }, [project]);

  const currentQuestion = CHAT_QUESTIONS[questionIndex] || null;
  const isLastQuestion = questionIndex === CHAT_QUESTIONS.length - 1;

  const saveBlog = useCallback(
    async (proj: Project, currentAnswers: Record<string, any>) => {
      const seq = ++latestSaveSeq.current;
      const customFields = generateBlogCustomFields(currentAnswers);
      const res = await upsertBlog(proj.id, {
        heading: proj.title,
        introduction: oneLineDesc || proj.one_line_summary || "",
        content: "",
        custom_fields: customFields,
      });
      if (seq < latestSaveSeq.current) return null;
      return res;
    },
    [upsertBlog, oneLineDesc]
  );

  const handleClose = () => {
    if (createdProject && Object.keys(answersRef.current).length > 0) {
      saveBlog(createdProject, answersRef.current).catch((err) => {
        console.warn("[CreateProjectWizard] Error saving on close:", err);
      });
    }
    onClose();
  };

  const addAgentMessage = useCallback((text: string) => {
    setIsAgentTyping(true);
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        { id: `agent-${Date.now()}`, sender: "agent", text, timestamp: Date.now() },
      ]);
      setIsAgentTyping(false);
    }, 450);
  }, []);

  const addUserMessage = useCallback((text: string) => {
    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, sender: "user", text, timestamp: Date.now() },
    ]);
  }, []);

  const handleBasicInfoSubmit = async () => {
    if (!projectName.trim()) {
      toast.error("Please enter a startup name");
      return;
    }
    if (!oneLineDesc.trim()) {
      toast.error("Please enter a summary");
      return;
    }
    if (!industry) {
      toast.error("Please select an industry");
      return;
    }
    if (!startupStage) {
      toast.error("Please select a startup stage");
      return;
    }

    const isEarlyStage = EARLY_QA_STAGES.has(startupStage);

    setIsCreating(true);
    try {
      let proj: Project | null;
      if (project) {
        proj = await updateProject(project.id, {
          title: projectName.trim(),
          one_line_summary: oneLineDesc.trim(),
          introduction: oneLineDesc.trim(),
          industry,
          startup_stage: startupStage,
          ...(isEarlyStage ? {} : { onboarding_completed: true }),
        });
      } else {
        proj = await createProject({
          title: projectName.trim(),
          one_line_summary: oneLineDesc.trim(),
          introduction: oneLineDesc.trim(),
          description: "",
          industry,
          startup_stage: startupStage,
          ...(isEarlyStage ? {} : { onboarding_completed: true }),
        });
      }

      if (!proj) {
        setIsCreating(false);
        return;
      }

      setCreatedProject(proj);

      // Direct creation at Prototype / Beta with Users / Launched -> skip Q&A and open Spotlight Editor directly
      if (!fromSpark && !isEarlyStage) {
        toast.success("Spotlight ready. Opening it now.");
        onProjectCreated(proj, { openEditor: true });
        return;
      }

      // Idea or Pre-MVP -> proceed with the Spotlight Q&A questions
      const currentAnswers = proj.validation_answers ? JSON.parse(proj.validation_answers) : {};
      answersRef.current = currentAnswers;
      setAnswers(currentAnswers);
      setQuestionIndex(0);
      setMessages([
        {
          id: "agent-0",
          sender: "agent",
          text: CHAT_QUESTIONS[0].agentMessage,
          timestamp: Date.now(),
        },
      ]);
      setStep("chat");
    } catch {
      toast.error(project ? "We could not save it. Please try again." : "We could not make your Spotlight. Please try again.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleAnswer = async (text: string) => {
    if (!createdProject || !currentQuestion || isSaving) return;
    const q = currentQuestion;

    addUserMessage(text);
    setIsSaving(true);
    try {
      const updatedAnswers = { ...answers, [q.id]: text };
      answersRef.current = updatedAnswers;
      setAnswers(updatedAnswers);
      const answersJson = JSON.stringify(updatedAnswers);

      // Keep Spotlight draft updated in real time
      saveBlog(createdProject, updatedAnswers).catch((err) => {
        console.warn("[CreateProjectWizard] Intermediate blog save error:", err);
      });

      if (isLastQuestion) {
        const [updated] = await Promise.all([
          updateProject(createdProject.id, {
            validation_answers: answersJson,
            onboarding_completed: true,
          }),
          saveBlog(createdProject, updatedAnswers),
        ]);
        if (updated) setCreatedProject(updated);
        addAgentMessage(
          "Your Spotlight is ready! Opening the Spotlight Editor so you can review and polish everything."
        );
        setTimeout(() => {
          onProjectCreated(updated || createdProject, { openEditor: true });
        }, 700);
      } else {
        const updated = await updateProject(createdProject.id, {
          validation_answers: answersJson,
          onboarding_completed: false,
        });
        if (updated) setCreatedProject(updated);
        const nextIndex = questionIndex + 1;
        setQuestionIndex(nextIndex);
        setTimeout(() => {
          addAgentMessage(CHAT_QUESTIONS[nextIndex].agentMessage);
        }, 200);
      }
    } catch (err) {
      console.error("[CreateProjectWizard] Save error:", err);
      toast.error("We could not save your answer.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTextSubmit = () => {
    if (isSaving || !chatInput.trim()) return;
    handleAnswer(chatInput.trim());
    setChatInput("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleTextSubmit();
    }
  };

  const newLabel = (
    <Eyebrow icon={Layers} boxed>
      New Spotlight
    </Eyebrow>
  );

  const closeButton = (
    <button type="button" onClick={handleClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted">
      <X className="h-5 w-5" aria-hidden="true" />
    </button>
  );

  const renderBasicInfoView = () => (
    <>
      <header className="hero-card flex items-start justify-between gap-4 border-b border-border px-5 py-5 sm:px-8 sm:py-6">
        <div>
          {newLabel}
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Add Your <span className="text-link">Startup</span>
          </h1>
          <p className="mt-1 text-[15px] text-muted-foreground">Early ideas get a few questions. Others go straight to the editor.</p>
        </div>
        {closeButton}
      </header>
      <form
        className="flex flex-1 flex-col gap-5 overflow-y-auto p-5 sm:p-8"
        onSubmit={(e) => {
          e.preventDefault();
          handleBasicInfoSubmit();
        }}
      >
        <Field label="Name" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Your startup" />
        <Field label="One line about it" value={oneLineDesc} onChange={(e) => setOneLineDesc(e.target.value)} placeholder="What do you do, and for whom?" />
        <div>
          <p id="wizard-field" className="mb-2 text-sm font-semibold">
            Field
          </p>
          <Select onValueChange={setIndustry} value={industry}>
            <SelectTrigger aria-labelledby="wizard-field" className="h-12 rounded-xl text-base">
              <SelectValue placeholder="Choose a field" />
            </SelectTrigger>
            <SelectContent position="popper" className="z-[9999] max-h-72">
              <SelectGroup>
                <SelectLabel>Main</SelectLabel>
                {BASIC_INDUSTRIES.map((ind) => (
                  <SelectItem key={ind} value={ind}>
                    {ind}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>Advanced</SelectLabel>
                {ADVANCED_INDUSTRIES.map((ind) => (
                  <SelectItem key={ind} value={ind}>
                    {ind}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectItem value="Other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">How far are you?</legend>
          <div className="flex flex-wrap gap-2">
            {STARTUP_STAGES.map((s) => (
              <Chip key={s.value} tone="lime" selected={startupStage === s.value} onClick={() => setStartupStage(s.value)}>
                {s.label}
              </Chip>
            ))}
          </div>
        </fieldset>
        <Button type="submit" size="lg" disabled={isCreating} className="mt-auto w-full">
          <BusyLabel busy={isCreating} busyText="Creating...">
            {startupStage && !EARLY_QA_STAGES.has(startupStage) ? "Open the editor" : "Next"} <ChevronRight aria-hidden="true" />
          </BusyLabel>
        </Button>
      </form>
    </>
  );

  const botFace = (
    <img src={chatbotAvatar} alt="" className="h-10 w-10 shrink-0 rounded-full border border-link/25 bg-tint object-contain p-0.5" />
  );

  const renderChatView = () => (
    <>
      <header className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold tracking-tight">Tell your story</h2>
          <p className="text-sm text-muted-foreground">
            Question {questionIndex + 1} of {CHAT_QUESTIONS.length}
            {currentQuestion ? `, ${currentQuestion.sectionTitle}` : ""}
          </p>
        </div>
        {closeButton}
      </header>
      <div className="h-1.5 w-full shrink-0 bg-muted">
        <div className="h-full rounded-r-full bg-brand transition-[width] duration-300" style={{ width: `${((questionIndex + 1) / CHAT_QUESTIONS.length) * 100}%` }} />
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
        <AnimatePresence mode="popLayout">
          {messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className={cn("flex gap-3", msg.sender === "user" ? "justify-end" : "justify-start")}
            >
              {msg.sender === "agent" && botFace}
              <p
                className={cn(
                  "max-w-[85%] whitespace-pre-line break-words rounded-2xl px-4 py-3 text-base leading-relaxed",
                  msg.sender === "user" ? "rounded-br-sm bg-foreground text-background" : "rounded-bl-sm border border-border bg-tint/60",
                )}
              >
                {msg.text}
              </p>
            </motion.div>
          ))}
        </AnimatePresence>
        {isAgentTyping && (
          <div role="status" className="flex items-center gap-3">
            {botFace}
            <span className="flex gap-1.5 rounded-2xl border border-border bg-tint/60 px-4 py-4">
              <span className="sr-only">Writing</span>
              {[0, 150, 300].map((d) => (
                <span key={d} aria-hidden="true" className="h-2 w-2 animate-bounce rounded-full bg-icon" style={{ animationDelay: `${d}ms` }} />
              ))}
            </span>
          </div>
        )}
        <div ref={chatEndRef} className="h-2" />
      </div>

      {currentQuestion && !isAgentTyping && (
        <div className="shrink-0 space-y-2 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <p className="text-xs leading-relaxed text-muted-foreground">
            {currentQuestion.placeholder}
          </p>
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              aria-label="Your answer"
              value={chatInput}
              disabled={isSaving}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={currentQuestion.placeholder}
              rows={2}
              className="max-h-40 min-h-[72px] flex-1 resize-none rounded-xl border border-input bg-card px-4 py-2.5 text-base leading-relaxed placeholder:text-muted-foreground disabled:opacity-50"
            />
            <Button size="icon" aria-label="Send" onClick={handleTextSubmit} disabled={isSaving || !chatInput.trim()}>
              {isSaving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
            </Button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-0 md:p-6">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/50" onClick={handleClose} />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="New Spotlight"
        onKeyDown={(e) => e.key === "Escape" && handleClose()}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-card text-foreground shadow-2xl md:h-[88vh] md:max-h-[760px] md:w-[680px] md:rounded-3xl md:border md:border-border"
      >
        {step === "basic_info" ? renderBasicInfoView() : renderChatView()}
      </motion.div>
    </div>
  );
};

export default CreateProjectWizard;
