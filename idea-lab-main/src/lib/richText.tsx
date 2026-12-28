import React from 'react';

const URL_REGEX = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;
const TRAILING_PUNCT_REGEX = /[.,;:!?)]+$/;

function normalizeSafeUrl(raw: string): string | null {
  const candidate = raw.startsWith('www.') ? `https://${raw}` : raw;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidHttpUrl(raw: string): boolean {
  return normalizeSafeUrl(raw.trim()) !== null;
}

export const RichFeedbackText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = '' }) => {
  if (!text) return null;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  URL_REGEX.lastIndex = 0;
  while ((match = URL_REGEX.exec(text)) !== null) {
    const start = match.index;
    const rawMatch = match[0];

    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }

    const trailingMatch = rawMatch.match(TRAILING_PUNCT_REGEX);
    const trailing = trailingMatch ? trailingMatch[0] : '';
    const cleanUrlText = trailing ? rawMatch.slice(0, -trailing.length) : rawMatch;
    const safeHref = normalizeSafeUrl(cleanUrlText);

    if (safeHref) {
      parts.push(
        <a
          key={`${start}-${cleanUrlText}`}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#0E7C86] underline decoration-[#85CED1] underline-offset-2 hover:text-[#095961] break-all"
        >
          {cleanUrlText}
        </a>
      );
      if (trailing) {
        parts.push(trailing);
      }
    } else {
      parts.push(rawMatch);
    }

    lastIndex = start + rawMatch.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return <p className={`whitespace-pre-wrap break-words ${className}`}>{parts}</p>;
};
