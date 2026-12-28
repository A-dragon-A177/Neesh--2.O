import { useState, useCallback, useEffect, useRef } from "react";
import { X, Loader2, Send, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
      "Let's start with the problem you're solving. Describe a real situation where someone experienced this problem — what went wrong?",
    placeholder:
      "Describe the problem in brief — paint a real scenario with specific details about who faced it and how it impacted them...",
    sectionTitle: "The Problem",
  },
  {
    id: "our_solution",
    agentMessage:
      "Great insight! Now, what are you building and how does it solve this problem differently?",
    placeholder:
      "Explain your solution and what makes it different — describe the key features and why existing alternatives fall short...",
    sectionTitle: "What We're Building",
  },
  {
    id: "target_customer",
    agentMessage:
      "Who is your primary target customer? Describe your ideal customer profile.",
    placeholder:
      "Describe your ideal customer — their age, role, industry, pain points, and why they would use your solution...",
    sectionTitle: "Who It's For",
  },
  {
    id: "the_hook",
    agentMessage:
      "What's the one surprising fact or insight that would immediately grab your customer's attention?",
    placeholder:
      "Write a compelling hook — a surprising stat, bold claim, or relatable insight that grabs attention instantly...",
    sectionTitle: "The Hook",
  },
  {
    id: "founder_story",
    agentMessage:
      "What personal experience, observation, or event motivated you to build this startup?",
    placeholder:
      "Share your founder story — the personal experience, frustration, or 'aha moment' that led you to start building this...",
    sectionTitle: "The Founder's Story",
  },
  {
    id: "vision",
    agentMessage:
      "If your startup succeeds, what meaningful change will it create over the next few years?",
    placeholder:
      "Describe your long-term vision — the meaningful change your startup will create in the industry and for your customers...",
    sectionTitle: "Our Vision",
  },
  {
    id: "call_to_action",
    agentMessage:
      "One more thing — what kind of feedback or action do you want from readers? (Waitlist, feedback, etc.)",
    placeholder:
      "Write a clear call to action — tell readers exactly how they can support, join your waitlist, or give feedback...",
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
  const [showAdvancedIndustries, setShowAdvancedIndustries] = useState(false);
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
        toast.success("Spotlight created! Opening the Spotlight Editor...");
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
      toast.error(project ? "Failed to update Spotlight" : "Failed to create Spotlight");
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
      toast.error("Failed to save answer.");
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

  const renderBasicInfoView = () => (
    <div className="flex flex-col h-full bg-gradient-to-br from-white via-cyan-50/10 to-violet-50/10 px-4 sm:px-8 py-6 sm:py-10 scroll-smooth overflow-y-auto">
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
        <div className="absolute -top-24 -left-24 w-64 h-64 bg-cyan-400/20 rounded-full blur-[80px]" />
        <div className="absolute -bottom-24 -right-24 w-64 h-64 bg-violet-400/20 rounded-full blur-[80px]" />
      </div>

      <div className="relative z-10 flex flex-col h-full max-w-lg mx-auto w-full justify-center space-y-6 sm:space-y-8">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute top-0 right-0 w-9 h-9 rounded-full flex items-center justify-center hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5 text-gray-500" />
        </button>

        <div className="space-y-2 sm:space-y-3 text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 sm:w-24 sm:h-24 rounded-[1.5rem] sm:rounded-[2rem] bg-gradient-to-tr from-cyan-50/50 to-blue-50/50 shadow-xl shadow-cyan-500/20 mb-1 sm:mb-3 border border-white p-1 shrink-0 overflow-hidden mx-auto">
            <img src={chatbotAvatar} alt="Neesh AI Bot" className="w-full h-full object-contain scale-x-[-1]" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-gray-900 to-gray-600 tracking-tight">
            Create Spotlight
          </h1>
          <p className="text-gray-500 text-xs sm:text-sm font-medium">
            Idea &amp; Pre-MVP startups answer guided Spotlight story questions. Prototype, Beta, and Launched startups jump straight into the Spotlight Editor.
          </p>
        </div>

        <div className="space-y-4 sm:space-y-5 bg-white/60 backdrop-blur-xl border border-white/80 p-4 sm:p-6 rounded-2xl sm:rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-700 ml-1 uppercase tracking-wider">Startup Name</label>
            <Input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="e.g., Neesh AI"
              className="h-11 sm:h-12 text-sm text-gray-900 font-medium rounded-xl sm:rounded-2xl border-gray-200 bg-white focus:bg-white transition-all focus:ring-2 focus:ring-cyan-500/20 shadow-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-700 ml-1 uppercase tracking-wider">Description</label>
            <Input
              value={oneLineDesc}
              onChange={(e) => setOneLineDesc(e.target.value)}
              placeholder="Describe what you do in one line..."
              className="h-11 sm:h-12 text-sm text-gray-900 font-medium rounded-xl sm:rounded-2xl border-gray-200 bg-white focus:bg-white transition-all focus:ring-2 focus:ring-cyan-500/20 shadow-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 ml-1 uppercase tracking-wider">Industry</label>
              <Select onValueChange={setIndustry} value={industry}>
                <SelectTrigger className="h-11 sm:h-12 rounded-xl sm:rounded-2xl border-gray-200 bg-white text-gray-900 font-medium focus:bg-white shadow-sm focus:ring-2 focus:ring-cyan-500/20">
                  <SelectValue placeholder="Select industry" />
                </SelectTrigger>
                <SelectContent position="popper" className="z-[9999] max-h-72 bg-white text-gray-900 border border-gray-200 shadow-xl rounded-xl">
                  <SelectGroup>
                    <SelectLabel className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Basic Domains
                    </SelectLabel>
                    {BASIC_INDUSTRIES.map((ind) => (
                      <SelectItem
                        key={ind}
                        value={ind}
                        className="cursor-pointer text-gray-900 hover:bg-cyan-50 focus:bg-cyan-50 focus:text-cyan-900 font-medium"
                      >
                        {ind}
                      </SelectItem>
                    ))}
                  </SelectGroup>

                  <div className="px-2 py-1.5 border-t border-slate-100 mt-1">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setShowAdvancedIndustries((prev) => !prev);
                      }}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setShowAdvancedIndustries((prev) => !prev);
                      }}
                      className="w-full text-left px-2 py-1.5 rounded-md text-xs font-bold text-[#0E7C86] hover:bg-[#85CED1]/15 flex items-center justify-between transition-colors"
                    >
                      <span>{showAdvancedIndustries ? "Hide Advanced Domains" : "+ Advanced Domains (5)"}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#85CED1]/20">
                        {showAdvancedIndustries ? "Open" : "Show"}
                      </span>
                    </button>
                  </div>

                  {showAdvancedIndustries && (
                    <SelectGroup>
                      <SelectLabel className="text-[10px] font-extrabold uppercase tracking-wider text-[#0E7C86]">
                        Advanced &amp; Frontier Domains
                      </SelectLabel>
                      {ADVANCED_INDUSTRIES.map((ind) => (
                        <SelectItem
                          key={ind}
                          value={ind}
                          className="cursor-pointer text-gray-900 hover:bg-cyan-50 focus:bg-cyan-50 focus:text-cyan-900 font-medium"
                        >
                          {ind}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}

                  <SelectGroup>
                    <SelectItem
                      value="Other"
                      className="cursor-pointer text-gray-900 hover:bg-cyan-50 focus:bg-cyan-50 focus:text-cyan-900 font-medium border-t border-slate-100 mt-1"
                    >
                      Other
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 ml-1 uppercase tracking-wider">Stage</label>
              <Select onValueChange={setStartupStage} value={startupStage}>
                <SelectTrigger className="h-11 sm:h-12 rounded-xl sm:rounded-2xl border-gray-200 bg-white text-gray-900 font-medium focus:bg-white shadow-sm focus:ring-2 focus:ring-cyan-500/20">
                  <SelectValue placeholder="Select stage" />
                </SelectTrigger>
                <SelectContent position="popper" className="z-[9999] max-h-64 bg-white text-gray-900 border border-gray-200 shadow-xl rounded-xl">
                  {STARTUP_STAGES.map((s) => (
                    <SelectItem
                      key={s.value}
                      value={s.value}
                      className="cursor-pointer text-gray-900 hover:bg-cyan-50 focus:bg-cyan-50 focus:text-cyan-900 font-medium"
                    >
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            onClick={handleBasicInfoSubmit}
            disabled={isCreating}
            className="w-full h-12 sm:h-14 text-sm sm:text-base font-bold rounded-xl sm:rounded-2xl gap-2 mt-2 bg-gradient-to-r from-[hsl(190,85%,38%)] to-[hsl(186,93%,48%)] hover:opacity-95 text-white shadow-lg shadow-cyan-500/20 hover:-translate-y-0.5 transition-all"
          >
            {isCreating ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" /> Creating...
              </>
            ) : startupStage && !EARLY_QA_STAGES.has(startupStage) ? (
              <>
                Open Spotlight Editor <ChevronRight className="w-5 h-5" />
              </>
            ) : (
              <>
                Continue to Spotlight Questions <ChevronRight className="w-5 h-5" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );

  const renderChatView = () => (
    <>
      <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 bg-white/60 backdrop-blur-md border-b border-gray-100 z-20 shrink-0 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-cyan-50/50 to-blue-50/50 flex items-center justify-center shadow-md border border-white p-0.5 shrink-0">
            <img src={chatbotAvatar} alt="Neesh AI Bot" className="w-full h-full object-contain scale-x-[-1]" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-gray-900 tracking-tight leading-tight">
              Spotlight Story Builder
            </h2>
            <div className="flex items-center gap-1.5 mt-0.5">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[11px] sm:text-xs text-gray-600 font-medium uppercase tracking-wider">
                Question {questionIndex + 1} of {CHAT_QUESTIONS.length}
                {currentQuestion ? ` · ${currentQuestion.sectionTitle}` : ""}
              </span>
            </div>
          </div>
        </div>
        <button
          onClick={handleClose}
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5 text-gray-500" />
        </button>
      </div>

      <div className="w-full h-1 bg-gray-100 shrink-0">
        <motion.div
          className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 shadow-[0_0_10px_rgba(6,182,212,0.5)]"
          initial={{ width: 0 }}
          animate={{ width: `${((questionIndex + 1) / CHAT_QUESTIONS.length) * 100}%` }}
          transition={{ duration: 0.4 }}
        />
      </div>

      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5 scroll-smooth z-10">
        <AnimatePresence mode="popLayout">
          {messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 15, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.25 }}
              className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.sender === "agent" && (
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full flex-shrink-0 flex items-center justify-center mr-2 sm:mr-3 bg-gradient-to-tr from-cyan-50/50 to-blue-50/50 border border-white shadow-sm overflow-hidden p-0.5">
                  <img src={chatbotAvatar} alt="Bot" className="w-full h-full object-contain scale-x-[-1]" />
                </div>
              )}
              <div
                className={`max-w-[88%] sm:max-w-[85%] px-4 sm:px-5 py-3 sm:py-3.5 text-sm sm:text-[15px] leading-relaxed tracking-tight mt-0.5 ${
                  msg.sender === "user"
                    ? "text-white rounded-[18px] sm:rounded-[20px] rounded-br-sm bg-gradient-to-tr from-[hsl(190,85%,38%)] to-[hsl(186,93%,48%)] shadow-md shadow-cyan-500/10"
                    : "text-gray-800 rounded-[18px] sm:rounded-[20px] rounded-bl-sm bg-white/80 backdrop-blur-xl border border-gray-100 shadow-sm"
                }`}
              >
                {msg.text}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {isAgentTyping && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex justify-start">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full flex-shrink-0 flex items-center justify-center mr-2 sm:mr-3 bg-gradient-to-tr from-cyan-50/50 to-blue-50/50 border border-white shadow-sm overflow-hidden p-0.5">
              <img src={chatbotAvatar} alt="Bot" className="w-full h-full object-contain scale-x-[-1]" />
            </div>
            <div className="px-4 py-2.5 rounded-[18px] rounded-bl-sm bg-white/80 backdrop-blur-xl border border-gray-100 shadow-sm mt-0.5">
              <div className="flex gap-1.5">
                <div className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                <div className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                <div className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </motion.div>
        )}
        <div ref={chatEndRef} className="h-2" />
      </div>

      {currentQuestion && !isAgentTyping && (
        <div className="px-3 sm:px-6 pb-3 sm:pb-6 pt-2 z-30 shrink-0 bg-white/80 backdrop-blur-md border-t border-gray-100">
          <div className="flex flex-col gap-0 bg-white backdrop-blur-2xl p-1.5 sm:p-2 rounded-2xl sm:rounded-[1.5rem] border border-gray-200 shadow-md focus-within:border-cyan-400 transition-all duration-300">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={chatInput}
                disabled={isSaving}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={currentQuestion.placeholder}
                rows={2}
                className="flex-1 px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-[14px] text-gray-800 bg-transparent resize-none focus:outline-none placeholder:text-gray-400/70 max-h-28 sm:max-h-40 disabled:opacity-50"
              />
              <button
                onClick={handleTextSubmit}
                disabled={isSaving || !chatInput.trim()}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center flex-shrink-0 bg-gradient-to-tr from-gray-900 to-gray-800 hover:from-cyan-500 hover:to-blue-500 text-white shadow-md transition-all duration-300 disabled:opacity-40 active:scale-95 mb-0.5 mr-0.5"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 ml-0.5" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-0 md:p-6">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={handleClose}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ type: "spring", damping: 25, stiffness: 220 }}
        className="relative w-full md:w-[760px] h-[100dvh] md:h-[88vh] md:max-h-[820px] bg-white backdrop-blur-3xl border-0 md:border md:border-white/80 shadow-2xl rounded-none md:rounded-[2.5rem] flex flex-col overflow-hidden z-10"
      >
        {step === "basic_info" ? renderBasicInfoView() : renderChatView()}
      </motion.div>
    </div>
  );
};

export default CreateProjectWizard;
