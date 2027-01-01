import type { AiCharacterCard } from "./cards";
import general from "./general.json";

export const TOPIC_IDS = [
  "pricing", "users", "retention", "hiring", "funding", "idea", "competition", "launch",
  "team", "decision", "cost", "focus", "stress", "impact", "tech", "failure",
  "start", "nomoney", "notech", "quitjob", "succeed", "learn", "aiwrong", "aicost",
] as const;
export type TopicId = (typeof TOPIC_IDS)[number];

/** One piece of advice: what to ask, what to say, and one small step. */
export interface Advice {
  ask: string;
  advise: string;
  step: string;
  /** The belief behind it, and the position of the story that fits best. Only hand-written lessons have these. */
  why?: string;
  story?: number;
}

/** Built from the skill files in ai-mentors by build-ai-character-prompts.cjs. Change it there, not here. */
export interface AiCharacter extends AiCharacterCard {
  /** The real founder's story, without any name. */
  story: string;
  path: { when: string; what: string }[];
  works: string[];
  clues: string[];
  mind: string;
  greeting: string;
  /** How it judges an idea. The three board members use the lenses of the founder board. */
  lens: { name: string; lead: string; points: { title: string; text: string }[]; questions: string[] };
  /** What it knows about its field. General knowledge, not from the real founder. */
  knowledge: { title: string; text: string }[];
  beliefs: string[];
  stories: { title: string; text: string }[];
  /** Problems this character knows best. */
  advice: (Advice & { title: string })[];
  topics: Partial<Record<TopicId, Advice>>;
}

/** Simple advice for a topic the character has no lesson on. Always marked as general. */
export const GENERAL_ADVICE = general as Record<TopicId, Advice>;

/** The file stays off GitHub (see .gitignore). Without it there are no characters. */
const files = import.meta.glob<AiCharacter[]>("./characters.json", { eager: true, import: "default" });
export const AI_CHARACTERS: AiCharacter[] = Object.values(files)[0] ?? [];

export const findCharacter = (slug?: string) => AI_CHARACTERS.find((c) => c.slug === slug);

export const introLine = (c: AiCharacter) => `Hi, I am ${c.name}, an AI character made by Neesh. I am not a real person.`;
