/** Only what the Explorers page shows, so it does not load every story. */
export interface AiCharacterCard {
  slug: string;
  name: string;
  focus: string;
  domains: string[];
  /** Useful in every domain, so a domain filter never hides it. */
  allDomains: boolean;
  /** Who inspired the character, described without a name. */
  inspiredBy: string;
  expertise: string[];
}

/** The file stays off GitHub (see .gitignore). Without it the group does not show. */
const files = import.meta.glob<AiCharacterCard[]>("./cards.json", { eager: true, import: "default" });
export const AI_CHARACTER_CARDS: AiCharacterCard[] = Object.values(files)[0] ?? [];

/** The board: the first three in the list. The Explorers page shows only these until someone asks for all. */
export const BOARD_SIZE = 3;
