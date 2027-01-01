import type { SectionId } from "./navConfig";

/** Solid shapes, one set for the whole menu. */
const PATHS: Record<SectionId, React.ReactNode> = {
  home: <path d="M12 2.6 2.8 10.2a2 2 0 0 0-.8 1.6V20a2 2 0 0 0 2 2h5v-6h6v6h5a2 2 0 0 0 2-2v-8.2a2 2 0 0 0-.8-1.6z" />,
  pitches: <path fillRule="evenodd" d="M6 2h12a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4zm4 6v8l6.500-4z" />,
  explore: <path fillRule="evenodd" d="M10.500 3a7.500 7.500 0 1 0 4.600 13.400l4.700 4.700 1.500-1.500-4.700-4.700A7.500 7.500 0 0 0 10.500 3zm0 2.200a5.300 5.300 0 1 1 0 10.600 5.300 5.300 0 0 1 0-10.600z" />,
  space: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="2.500" />
      <rect x="13" y="3" width="8" height="8" rx="2.500" />
      <rect x="3" y="13" width="8" height="8" rx="2.500" />
      <rect x="13" y="13" width="8" height="8" rx="2.500" />
    </>
  ),
  profile: <path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7zm0 14a8 8 0 0 1-6-2.700c1.200-1.700 3.400-2.800 6-2.800s4.800 1.100 6 2.800A8 8 0 0 1 12 20z" />,
};

export function NavIcon({ id, className = "h-[22px] w-[22px]" }: { id: SectionId; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={`shrink-0 ${className}`}>
      {PATHS[id]}
    </svg>
  );
}
