/**
 * Client-side defense-in-depth sanitizer (Item 18).
 * Strips <script>, <iframe>, <object>, <embed>, event handlers (on*=), and javascript: links.
 */
export function sanitizeSpotlightText(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  let text = String(raw);
  text = text.replace(/<\s*(script|style|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  text = text.replace(/<\s*\/?\s*(script|style|iframe|object|embed|svg|math|form|meta|link|base)\b[^>]*\/?>/gi, "");
  text = text.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  text = text.replace(/(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, "blocked:");
  text = text.replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/gi, "");
  return text;
}
