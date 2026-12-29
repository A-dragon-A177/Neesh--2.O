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
