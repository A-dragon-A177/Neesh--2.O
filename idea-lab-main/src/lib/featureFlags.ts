import { isStoreApp } from './platform';

export const HUDDLES_ENABLED: boolean =
  import.meta.env.VITE_HUDDLES_ENABLED === 'true';

export function isHuddlesEnabled(): boolean {
  return import.meta.env.VITE_HUDDLES_ENABLED === 'true';
}

export const PAID_HUDDLES_ENABLED: boolean =
  import.meta.env.VITE_PAID_HUDDLES_ENABLED === 'true';

/** The store apps do not sell anything, so every Huddle there is free. */
export function isPaidHuddlesEnabled(): boolean {
  return !isStoreApp() && import.meta.env.VITE_PAID_HUDDLES_ENABLED === 'true';
}

/**
 * AI characters are only for trying on a computer that runs the code.
 * They stay out of the live site until a lawyer has checked them. See ai-mentors/_team-only/README.md.
 */
export const AI_CHARACTERS_ENABLED: boolean =
  import.meta.env.DEV || import.meta.env.VITE_AI_CHARACTERS_ENABLED === 'true';
