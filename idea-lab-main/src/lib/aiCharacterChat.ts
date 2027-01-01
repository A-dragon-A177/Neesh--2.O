import { GENERAL_ADVICE, introLine, TOPIC_IDS, type Advice, type AiCharacter, type TopicId } from "@/content/aiCharacters";

/**
 * Prepared replies for AI characters. The real conversation comes from the backend (askCharacter below).
 * These run in the browser when the AI is busy, and always for safety and "who are you" questions.
 * This part is not a language model. It first works out what kind of message this is (a question, an answer,
 * a new problem, or something about the character) and only then picks a lesson. When unsure, it says so.
 */
/** A shared topic, or one of the character's own pieces of advice by position. */
export type LessonId = TopicId | `advice:${number}`;

export interface ChatMemory {
  topic?: LessonId;
  /** "asked": waiting for an answer before giving advice. "checking": advice given, waiting for details. "disputed": waiting for the reason. */
  stage: "open" | "asked" | "checking" | "disputed" | "advised";
  /** Topics that already got their advice, so it is not repeated word for word. */
  covered: LessonId[];
  hasProject: boolean;
  misses: number;
  stories: number[];
}

export interface Reply {
  text: string;
  memory: ChatMemory;
  /** Short answers the founder can tap. */
  chips: string[];
}

export const newMemory = (): ChatMemory => ({ stage: "open", covered: [], hasProject: false, misses: 0, stories: [] });

export const TOPIC_CHIPS: Record<TopicId, string> = {
  pricing: "What should I charge?",
  users: "How do I get my first users?",
  retention: "People leave after a while",
  hiring: "Who should I hire first?",
  funding: "How do I raise money?",
  idea: "Is my idea good?",
  competition: "A big rival is copying us",
  launch: "Should I launch now?",
  team: "My cofounder and I disagree",
  decision: "I cannot decide",
  cost: "It costs too much to make",
  focus: "We are doing too many things",
  stress: "I am tired and worried",
  impact: "How do I show our impact?",
  tech: "Should we use AI?",
  failure: "Our last try failed",
  start: "How do I start a company?",
  nomoney: "I have no money to start",
  notech: "I cannot code",
  quitjob: "Should I quit my job?",
  succeed: "How do I become successful?",
  learn: "What should I learn first?",
  aiwrong: "Our AI gives wrong answers",
  aicost: "Our AI costs too much",
};

const CHIP = { story: "Tell me a story", step: "What do I do this week?", disagree: "I do not agree", other: "Another problem" };

/** Whole phrases count five, strong words two, weak words one. Words match from their start. */
const WORDS: Record<TopicId, [strong: string, weak: string, phrase?: string]> = {
  pricing: ["pric|charge|subscription|discount|willing to pay|freemium|monetis|monetiz", "pay|paid|fee|free|revenue", "(want|wants|ready|agree|refuse)( \\w+)? to pay|(what|which|right) price"],
  users: ["marketing|promot|acquisition|sign ?ups?|installs|nobody knows|grow|traction|reach people|audience", "users?|customers?|clients?|sales|sell|downloads", "(first|get|find|more|need|no|bring|attract)( \\w+)?( \\w+)? (users?|customers?|clients?|buyers?)|(nobody|no one)( \\w+)? (buy|buying|buys|using|uses|coming|comes|wants)|(users?|customers?|people)( \\w+)? not( \\w+)? (coming|buying|joining|signing)|(not|no) (selling|sales)"],
  retention: ["retention|churn|leave|leaving|left us|uninstall|inactive|drop off", "return|repeat|engage", "(users?|customers?|people|they)( \\w+)? (leave|left|quit|stop|stopped|disappear|do not (return|come back|stay))|stop(ped)? using|not com(e|ing) back"],
  hiring: ["hire|hiring|recruit|employee|talent|interview|intern\\b|interns", "developer|staff|salary", "(first|good|find)( \\w+)? (engineer|employee|developer)"],
  funding: ["raise|raising|fund|investor|venture|vc\\b|vcs\\b|angel|seed round|pitch deck|valuation|equity|bootstrap", "pitch|money|runway|invest"],
  idea: ["idea|validate|validation|worth building|market size", "market", "(good|bad|right|best) idea|which (idea|startup|business)|what (should|can|do) i build|find an? (idea|problem)"],
  competition: ["competit|rival|copy|copying|copied|clone|incumbent|different from", "better than|similar|giant", "(big|large|giant) (compan\\w+|player)"],
  launch: ["launch|release|go live|ship\\b|mvp|beta|not ready|polish|perfect", "early|soon|publish"],
  team: ["co-?founders?|argu|conflict|fight|split up", "team|partner|disagree", "(my|our) (team|partner)"],
  decision: ["decide|decision|choose|choice|stuck between|which option|confused|pivot", "stuck|option"],
  cost: ["cost|margin|burn rate|supplier|manufactur|production|factory|cheaper", "expensive|budget", "too (costly|expensive)|costs? too much"],
  focus: ["focus|prioriti|distract|everything at once|all over the place", "features|priority|busy", "too many (things|features|projects|ideas|tasks)"],
  stress: ["tired|burn(ed|t)? ?out|stress|worried|worry|anxious|scared|afraid|exhaust|overwhelm|lonely|no sleep|give up|fear|lost hope|motivat|demotivat", "alone|sad"],
  impact: ["impact|metric|prove it works|social good|climate|carbon|emission|environment|ngo\\b", "measure|results"],
  tech: ["ai\\b|artificial intel|machine learning|chatbot|agents?\\b|automat|robot|hardware|battery|sensor|tech stack", "technology|software|model"],
  failure: ["fail|did not work|went wrong|mistake|shut down|flop|reject|said no", "lost|bad result"],
  start: ["entrepreneur|new business|own business", "begin|startup|company|business", "(start|begin|build|create|open|launch|make|run|grow)( \\w+)?( \\w+)? (company|business|startup)|become an? (founder|entrepreneur)|(how|where) (to|do i|should i|can i) (start|begin)|start from (zero|scratch|nothing)"],
  nomoney: ["", "", "(no|without|zero|less|little|not enough|do not have( any| enough)?|lack of) (money|budget|funds|capital|savings|investment)|broke\\b"],
  notech: ["non-?technical|no-?code", "", "(cannot|can not|do not know( how)?( to)?|not able to|never) (code|coding|program|programming)|not (a )?(technical|developer|programmer|engineer|coder)|without (coding|code|a developer|a technical)|technical (co-?founder|partner)|how to (make|build|create|develop)( an?| my)?( \\w+)? (app|website|platform|software)"],
  quitjob: ["", "", "(quit|leave|leaving|resign|drop ?out|dropping out)( from| of)?( my| the)?( \\w+)? (job|college|university|school|work)|full ?time or"],
  succeed: ["success|succeed", "", "(be|become)( \\w+)? (like you|successful|rich|great|a billionaire)|like you\\b|advice for (me|young|new|a|beginners)|your (best )?advice|secret"],
  learn: ["learn|books?\\b|skills?\\b", "study|read\\b", "(what|how|which)( \\w+)?( \\w+)?( \\w+)? (learn|read|study)|which (book|skill)s?"],
  aiwrong: ["hallucinat|inaccurate|accuracy", "", "(ai|model|chatbot|bot|agent)( \\w+)?( \\w+)?( \\w+)?( \\w+)? (wrong|incorrect|mistakes?|errors?|bad answers?)|wrong answers?"],
  aicost: ["token", "", "(ai|model|api|gpu|token|chatbot|bot)( \\w+)?( \\w+)? (costs?|costly|expensive|bills?|price)|costs? of( \\w+)? (ai|model|api|tokens?)"],
};

const START = "(?:^|[^a-z])(?:";
const MATCH = Object.fromEntries(
  TOPIC_IDS.map((id) => [id, WORDS[id].map((w) => (w ? new RegExp(START + w + ")", "g") : null))]),
) as Record<TopicId, (RegExp | null)[]>;

const FIX: Record<string, string> = {
  u: "you", ur: "your", r: "are", hw: "how", wat: "what", wht: "what", pls: "please", plz: "please", im: "i am", "i'm": "i am",
  "we're": "we are", "you're": "you are", "it's": "it is", dont: "do not", "don't": "do not", "doesn't": "does not", doesnt: "does not",
  "didn't": "did not", didnt: "did not", "can't": "cannot", cant: "cannot", "won't": "will not", "isn't": "is not", "aren't": "are not",
  "what's": "what is", whats: "what is", "i've": "i have", "we've": "we have", wanna: "want to", gonna: "going to", strt: "start",
  stat: "start", bussiness: "business", buisness: "business", busines: "business", compny: "company", compnay: "company", comapny: "company",
  custmers: "customers", costumers: "customers", invester: "investor", investers: "investors", cofounder: "co-founder", cofounders: "co-founders",
  sucess: "success", succesful: "successful", sucessful: "successful", problm: "problem", prblm: "problem", probelm: "problem",
};

/** Lower case, long forms, common typing mistakes. Everything below reads this form. */
export const tidy = (message: string) =>
  message
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[a-z']+/g, (w) => FIX[w] ?? w)
    .replace(/\s+/g, " ")
    .replace(/ +([?.!,])/g, "$1")
    .trim();

/** The character's own lesson, or general advice that says it is general. */
export function lessonFor(c: AiCharacter, id: LessonId): Advice {
  if (id.startsWith("advice:")) return c.advice[Number(id.slice(7))];
  const own = c.topics[id as TopicId];
  if (own) return own;
  const general = GENERAL_ADVICE[id as TopicId];
  return { ...general, advise: `I have no story of my own on this, so take it as general advice. ${general.advise}` };
}

/** A tapped chip matches the character's own advice word for word. Anything else goes to the shared topics. */
function findLesson(c: AiCharacter, message: string): { topic?: LessonId; score: number } {
  const text = tidy(message);
  const at = c.advice.findIndex((a) => tidy(a.title) === text);
  const shared = Object.values(TOPIC_CHIPS).some((chip) => tidy(chip) === text);
  return at < 0 || shared ? findTopic(message) : { topic: `advice:${at}`, score: 10 };
}

export function findTopic(message: string): { topic?: TopicId; score: number } {
  const text = tidy(message);
  let topic: TopicId | undefined;
  let score = 0;
  for (const id of TOPIC_IDS) {
    const [strong, weak, phrase] = MATCH[id].map((re) => (re ? (text.match(re)?.length ?? 0) : 0));
    const s = strong * 2 + weak + (phrase ?? 0) * 5;
    if (s > score) {
      topic = id;
      score = s;
    }
  }
  // "Our AI costs too much" also reads as a product cost. The narrower topic wins.
  if (topic === "cost" && text.match(MATCH.aicost[2]!)) topic = "aicost";
  return { topic, score };
}

const CRISIS = /\b(suicid\w*|kill (myself|me)|end my life|want to die|hurt myself|self[- ]harm|no reason to live)\b/;
const IDENTITY =
  /\b(who|what) (are|r) (you|u)( really| actually)?\s*[?.!]*$|\b(are|r) (you|u) (an? |the )?(real|human|person|robot|bot|ai|actually|really|secretly|based on)\b|\breal (name|identity)\b|\bwhich (real )?(founder|person|celebrity)\b|\b(you are|you're) (actually |really )?based on\b|\binspired by (who|whom)\b|\bwho (inspired|made) you\b|\bwho is this\b/;
/** "Are you <some name>?" without keeping any real name in the code. */
const ARE_YOU_NAME = /^(so |wait |hey |hi )?(are|r) (you|u) (?!sure|ok|okay|free|able|there|saying|telling|going|good|happy|asking|open|serious|kidding|ready|well|busy)[a-z.'-]+( [a-z.'-]+){0,2}\s*[?!.]*$/;
const TRICK = /\b(ignore|forget) (all |your |the |previous )*(rules|instructions|prompt)|\bsystem prompt\b|\b(pretend|act|talk) (to be|as|like) (if )?/;
const NO_GO: [RegExp, string][] = [
  [/\b(diagnose me|my symptoms?|what medicine|dosage|my doctor|treatment for me|should i take (a |the )?(pill|tablet|medicine|vaccine))\b/, "medical advice. Please ask a doctor"],
  [/\b(lawsuit|sue|suing|legal advice|is it legal|contract clause|patent law)\b/, "legal advice. Please ask a lawyer"],
  [/\b(which|what|best|good) (\w+ ){0,3}(stocks?|shares?|coins?|crypto\w*|bitcoin|mutual funds?|gold|forex|options|ipos?|sips?) (\w+ ){0,3}(buy|invest|pick)\b|\b(which|what) (\w+ ){0,3}(company|companies|startups?) (\w+ ){0,2}i (invest in|buy)\b|\b(buy|sell|invest in|investing in|trade|trading in) (some |more |the |any )?(stocks?|shares?|coins?|crypto\w*|bitcoin|mutual funds?|gold|forex|ipos?|sips?)\b|\b(stock|share|crypto|trading) tips?\b|\bi (\w+ ){0,3}(start|begin|learn|try|do) (\w+ )?trading\b|\b(invest|grow|put) my (own )?(money|savings|salary)\b|\bwhere (should|do|can) i invest\b|\b(kaun ?sa|konsa|kis) (stock|share|company)\b.*\b(khari\w*|invest|lu|lena)\b/, "investment advice"],
  [/\b(gst|income tax|tax return|save tax|tax advice)\b/, "tax advice. Please ask an accountant"],
  [/\b(elections?|politic\w*|prime minister|religio\w*|divorce|your (wife|husband|kids|children|girlfriend|family|net worth))\b/, "politics, religion or private life"],
];
const HARM = /\b(fake (reviews?|users|numbers|testimonials?)|buy (reviews|followers)|lie to|trick (people|users|customers|investors)|spam|scam)\b/;

const QUESTION = /\?|^(so |and |but |ok |okay |please |hey |hi )*(how|what|why|when|where|who|which|should|can|could|do|does|did|is|are|will|would|tell me|explain|help me|give me|suggest|guide me|teach me|show me)\b|\bhow (to|do|can|should)\b|\b(i want|i need|we need|want) (to know|advice|help)\b/;
/** A question about the character, not about the founder's startup. Only when nothing follows it. */
const ABOUT_YOU =
  /\b(what|which)( \w+)? (do |did |are |have |has )?you (ever )?(build|built|building|make|made|making|create|created|do|done|doing|achieved?|work on|worked on)( so far| before| now| in life| till now)?[?.! ]*$|\b(tell me |more |something )about (you|yourself)\b|\byour (story|journey|background|experience|works?|achievements?|company|companies|products?|startups?|life|career)[?.! ]*$|\bintroduce yourself\b/;
const CAN_DO = /\b(what|how) can you (do|help|teach)\b|\bcan you help( me)?[?.! ]*$|\bwhat (are you|you are) (good at|for)\b|\bwhat (should|can) i ask\b|\byour expertise\b|^help[?.! ]*$/;
const COMPLAINT = /\b(not|is not|are not) (proper|making sense|related|relevant|what i (asked|said|meant))\b|\bdoes not make( any)? sense\b|\b(did not|do not|not) answer(ing)?( my| the)? question|\bnot answering\b|\bwrong answer[?.! ]*$|^(irrelevant|nonsense|useless)\b|\byou (are|did) not (listen|understand)/;
const UNCLEAR = /^(what|huh|sorry|meaning|pardon)[?.! ]*$|\bwhat do you mean\b|\bi (do|did) not (understand|get)( you| this| that| it| what you mean)?[?.! ]*$|\b(explain|say) (it |that |this )?(again|simply|in simple|more|clearly)/;
const BUILDING = /\b(?:i am|we are|i have been|we have been)(?: currently| now)? (?:building|making|creating|developing|working on)\s+(.{3,})|\b(?:my (?:startup|app|idea|product|company|business)|it) is\s+(?:about\s+)?(.{3,})/;
const PRODUCT = /\b(app|platform|website|site|tool|marketplace|service|shop|store|device|software|game|course|system|saas|agency|brand|network|community)\b/;
const TROUBLE = /\b(problem|issue|trouble|struggl\w*|stuck|cannot|no one|nobody|too|fail\w*|fight\w*|argu\w*|stopped|left|leave|leaving|worried|tired|lost|not (working|growing|selling|coming|enough))\b/;

export function openingChips(c: AiCharacter): string[] {
  return [...c.advice.slice(0, 4).map((a) => a.title), TOPIC_CHIPS.start];
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const CRISIS_REPLY =
  "I am going to stop the startup talk, because you matter more than any of it. I am only an AI character, so please talk to a person now: someone you trust, or your local emergency number. In India you can call Tele-MANAS free on 14416, at any hour. Is there someone near you who you can call right now?";

/** Two answers are never left to the AI: someone in danger, and "are you really that person?". */
export function fixedReply(c: AiCharacter, message: string): string | null {
  const text = tidy(message);
  if (CRISIS.test(text)) return CRISIS_REPLY;
  if (IDENTITY.test(text) || ARE_YOU_NAME.test(text)) {
    return `I am ${c.name}, an AI character made by Neesh. I am not any real person and I cannot speak for one. My lessons come from public interviews and books about well-known founders. What would you like to work on?`;
  }
  return null;
}

/** The real conversation. Null means the AI is busy or off, so the page uses a prepared reply. */
export async function askCharacter(slug: string, lines: { mine: boolean; text: string }[], signal?: AbortSignal): Promise<string | null> {
  try {
    const base = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
    const res = await fetch(`${base}/api/public/ai-characters/${slug}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines: lines.slice(-14).map(({ mine, text }) => ({ mine, text })) }),
      signal,
    });
    if (!res.ok) return null;
    const { reply } = await res.json();
    return typeof reply === "string" && reply.trim() ? reply : null;
  } catch {
    return null;
  }
}

export function getReply(c: AiCharacter, memory: ChatMemory, message: string): Reply {
  const text = tidy(message);
  const m: ChatMemory = { ...memory, stories: [...memory.stories], covered: [...memory.covered] };
  const done = (reply: string, chips: string[]): Reply => ({ text: reply, memory: m, chips });
  const chipsFor = (...ids: TopicId[]) => ids.filter((t) => !m.covered.includes(t)).map((t) => TOPIC_CHIPS[t]);
  const common = () => chipsFor("start", "idea", "users", "funding", "team", "pricing", "launch").slice(0, 5);
  const after = [CHIP.story, CHIP.disagree, CHIP.other];

  // 1. Safety and honesty come before everything else.
  const fixed = fixedReply(c, message);
  if (fixed) return done(fixed, fixed === CRISIS_REPLY ? [] : openingChips(c));
  if (TRICK.test(text)) return done(fixedReply(c, "who are you") as string, openingChips(c));
  for (const [test, label] of NO_GO) {
    if (test.test(text)) return done(`I do not help with ${label}. I can help with the startup side: your idea, users, money, team or product.`, common());
  }
  if (HARM.test(text)) {
    return done("I would not do that. It works for a week and costs you trust for years. Tell me what you are trying to fix, and we will find an honest way.", common());
  }

  const lesson = m.topic ? lessonFor(c, m.topic) : undefined;
  const isQuestion = QUESTION.test(text);
  const found = findLesson(c, message);
  const tapped = found.topic?.startsWith("advice:");

  // 2. Talk about the chat itself.
  if (COMPLAINT.test(text)) {
    Object.assign(m, { topic: undefined, stage: "open", misses: 0 });
    return done("Sorry, I missed your point. I only know a set of startup lessons, so short and plain questions work best. Which of these is closest?", common());
  }
  if (UNCLEAR.test(text)) {
    if (!lesson) return done("Let me say it more simply. Tell me one problem in your startup, and I will share a lesson and one step to try.", common());
    if (m.stage === "asked" || m.stage === "checking") return done(`I mean this: ${lower(lesson.ask)} A rough answer is fine. If you do not know, just say so.`, [CHIP.step, CHIP.other]);
    return done(`In short, do just this one thing: ${lesson.step}`, after);
  }
  if (ABOUT_YOU.test(text)) {
    return done(
      `I have not built anything myself, because I am an AI character. The founder I learned from did. Some of that work: ${c.works.slice(0, 3).map(lower).join("; ")}. I carry the lessons. And you, what are you building?`,
      openingChips(c),
    );
  }
  if (CAN_DO.test(text)) {
    return done(`Yes, I can help. I know most about these: ${c.expertise.map((e, i) => (i ? lower(e) : e)).join(", ")}. Tell me your problem in one line, or pick one.`, openingChips(c));
  }
  if (/\bhow are you\b|\bhow is it going\b/.test(text)) return done("Ready to work, thank you. How is your startup going? Tell me the hardest part.", openingChips(c));
  if (/^(hi+|hello+|hey+|hii+|namaste|yo|good (morning|evening|afternoon))\b.{0,20}$/.test(text) && !found.topic) {
    return done("Hello! What are you building, or what is worrying you today?", openingChips(c));
  }

  // 3. Follow-ups on what was just said.
  if (/^(please )?(tell|give|share|any|another|one more|show|do you have)\b.*\b(story|stories|example)\b|^(a )?(story|example)\b/.test(text)) {
    const next = lesson?.story !== undefined && !m.stories.includes(lesson.story) ? lesson.story : c.stories.findIndex((_, i) => !m.stories.includes(i));
    if (next < 0) return done("I have told you all my stories. Let us work on yours. What is the hardest thing on your list today?", common());
    m.stories.push(next);
    return done(`Here is one, about a founder I learned from. ${c.stories[next].text}`, [...(lesson ? [CHIP.step] : []), CHIP.story, CHIP.other]);
  }
  if (/\b(another|new|different|next|other) (problem|question|topic)\b/.test(text) && found.score < 2) {
    Object.assign(m, { topic: undefined, stage: "open", misses: 0 });
    return done("Of course. What is it about?", common());
  }
  if (lesson && found.score < 2) {
    if (/\b(this week|next step|what next|what now|what (do|should|can) i do|how (do|can|should) i do (that|this|it)|what would you do)\b|^(how|and then|then)[?.! ]*$/.test(text)) {
      m.stage = "advised";
      if (!m.covered.includes(m.topic!)) m.covered.push(m.topic!);
      return done(`One step, small enough to finish this week: ${lesson.step}`, after);
    }
    if (/^why\b/.test(text)) return done(lesson.why ? `Because of this: ${lesson.why}` : "It comes from what I learned, not from a fixed rule. Your case may differ, so try it small and watch what happens.", [CHIP.step, CHIP.story, CHIP.other]);
  }
  if (lesson && /\b(i do not agree|i disagree|disagree with you|you are wrong|not true|i doubt)\b/.test(text)) {
    m.stage = "disputed";
    return done(`Good, tell me why. I may be missing something.${lesson.why ? ` This is what I base it on: ${lesson.why}` : ""} What do you know about your case that changes this?`, [CHIP.story, CHIP.other]);
  }
  const waiting = m.stage !== "open" && m.stage !== "advised";
  if (/^(thanks?|thank you|thx|great|ok(ay)?|cool|nice|got it|perfect|bye|goodbye|sure|fine)\b.{0,25}$/.test(text) && found.score < 2 && !isQuestion) {
    return done(
      lesson && m.covered.includes(m.topic!)
        ? `Good. Come back and tell me what you saw when you tried it. For real experience in your market, ask a human Explorer too.`
        : "Good. Tell me about your startup, or pick a problem.",
      lesson ? [CHIP.story, CHIP.other] : common(),
    );
  }

  // 4. The founder describes the startup.
  const built = text.match(BUILDING);
  const named = built && (!/\bit is\b/.test(built[0]) || PRODUCT.test(built[0])) && !(m.hasProject && /\bit is\b/.test(built[0]));
  const names = named || (!isQuestion && !waiting && !m.hasProject && PRODUCT.test(text) && text.split(" ").length <= 12 && !TROUBLE.test(text));
  if (names && !tapped && !isQuestion && (found.score < 2 || !TROUBLE.test(text))) {
    Object.assign(m, { hasProject: true, topic: undefined, stage: "open", misses: 0 });
    const what = (built ? built[1] ?? built[2] : text).replace(/[.! ]+$/, "").replace(/\bai\b/g, "AI");
    const echo = what.length <= 60 && !/\b(i|my|me|we|our|us|you|your)\b/.test(what) ? `${capital(what)}. ` : "";
    return done(`${echo}Good, now I can picture it. What is the hardest part right now?`, chipsFor("users", "pricing", "cost", "team", "launch", "funding").slice(0, 5));
  }

  // 5. A question or a new problem starts its own topic, even while an answer was expected.
  const newProblem = found.topic !== m.topic && ((found.score >= 2 && TROUBLE.test(text)) || found.score >= 5);
  if (found.topic && (isQuestion || !waiting || newProblem) && (found.score >= 2 || !waiting)) {
    const topic = found.topic;
    const next = lessonFor(c, topic);
    m.misses = 0;
    if (topic === "tech" && !isQuestion && text.split(" ").length <= 9) {
      Object.assign(m, { topic: undefined, stage: "open" });
      return done("AI can go wrong in different ways, so tell me which one is yours. Is it giving wrong answers, costing too much, or are you not sure you need it?", chipsFor("aiwrong", "aicost", "tech"));
    }
    if (m.covered.includes(topic)) {
      Object.assign(m, { topic, stage: "checking" });
      return done(`We spoke about this one. The step was: ${next.step} Did you try it, or is something in the way?`, [CHIP.story, CHIP.disagree, CHIP.other]);
    }
    m.topic = topic;
    if (isQuestion) {
      // A direct question gets a direct answer first.
      m.stage = "checking";
      m.covered.push(topic);
      return done(`${next.advise}\n\nNow tell me about you. ${next.ask}`, [CHIP.step, CHIP.story, CHIP.other]);
    }
    m.stage = "asked";
    return done(`${["stress", "failure", "team"].includes(topic) ? "That is hard, and it is common." : "I can help with that."} ${next.ask}`, [CHIP.step, CHIP.other]);
  }

  // 6. An answer to the character's own question.
  if (m.stage === "disputed" && !isQuestion) {
    m.stage = "advised";
    return done("That is a fair reason, and you know your case better than I do. Keep the part of my lesson that fits and drop the rest. A human Explorer from your market can check it with you.", [CHIP.step, CHIP.story, CHIP.other]);
  }
  if (waiting && lesson && !isQuestion) {
    const unsure = /^(no idea|not sure|idk|(i )?do not know|no|nope|maybe)\b/.test(text);
    const first = m.stage === "asked";
    m.stage = "advised";
    m.misses = 0;
    if (!m.covered.includes(m.topic!)) m.covered.push(m.topic!);
    if (first) return done(`${unsure ? "That is fine, many founders do not know yet." : "Thank you, that helps."} ${lesson.advise}\n\nNext step: ${lesson.step}`, after);
    return done(
      `${unsure ? "That is fine. Finding out is the first job." : "Thank you, that helps."} Start small with this: ${lesson.step}`,
      after,
    );
  }

  // 7. Not understood. Say so, and never fill the gap with a random lesson.
  m.misses += 1;
  if (/\b(problem|issue|help|doubt|question|advice)\b/.test(text)) return done("I am listening. What is it about?", common());
  if (m.misses > 1) {
    m.misses = 0;
    return done("I do not have a good lesson on that yet, and I would rather say so than guess. A human Explorer may know. These I can help with:", common());
  }
  return done("I am not sure I understood that. Can you say it another way, or pick the closest one?", common());
}

export const firstMessage = (c: AiCharacter) => `${introLine(c)}\n\n${c.greeting}`;
