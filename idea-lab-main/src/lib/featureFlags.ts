export const HUDDLES_ENABLED: boolean =
  import.meta.env.VITE_HUDDLES_ENABLED === 'true';

export function isHuddlesEnabled(): boolean {
  return import.meta.env.VITE_HUDDLES_ENABLED === 'true';
}

export const PAID_HUDDLES_ENABLED: boolean =
  import.meta.env.VITE_PAID_HUDDLES_ENABLED === 'true';

export function isPaidHuddlesEnabled(): boolean {
  return import.meta.env.VITE_PAID_HUDDLES_ENABLED === 'true';
}
