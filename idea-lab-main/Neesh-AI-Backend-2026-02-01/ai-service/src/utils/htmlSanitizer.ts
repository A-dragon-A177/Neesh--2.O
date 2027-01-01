/**
 * Strict XSS & unsafe HTML sanitizer for Spotlight editor content and display (Item 18).
 * Strips script/iframe/object/embed/style/svg tags, inline event handlers (on*=),
 * and dangerous URI schemes (javascript:, vbscript:, data:text/html).
 * Preserves safe markdown formatting and plain text without HTML-entity corrupting
 * normal quotes/Markdown headings.
 */

export function sanitizeRichTextInput(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);

  // Strip entire dangerous blocks including inner content
  text = text.replace(/<\s*(script|style|iframe|object|embed|svg|math|form)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  // Strip self-closing or unclosed dangerous tags
  text = text.replace(/<\s*\/?\s*(script|style|iframe|object|embed|svg|math|form|meta|link|base)\b[^>]*\/?>/gi, '');

  // Strip inline event handlers on any remaining HTML tags (onerror=, onload=, onclick=, etc.)
  text = text.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Neutralize dangerous URI schemes inside markdown links or HTML attributes
  text = text.replace(/(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, 'blocked:');

  // Strip any remaining generic HTML tags while leaving markdown/plain text intact
  text = text.replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/gi, '');

  return text.trim();
}

export function sanitizeCustomFields(customFields: unknown): any[] {
  if (!Array.isArray(customFields)) return [];
  return customFields.map((field) => {
    if (!field || typeof field !== 'object') return field;
    const f: any = { ...field };
    if (typeof f.sectionTitle === 'string') f.sectionTitle = sanitizeRichTextInput(f.sectionTitle);
    if (typeof f.title === 'string') f.title = sanitizeRichTextInput(f.title);
    if (typeof f.description === 'string') f.description = sanitizeRichTextInput(f.description);
    if (typeof f.value === 'string') f.value = sanitizeRichTextInput(f.value);
    if (typeof f.content === 'string') f.content = sanitizeRichTextInput(f.content);
    if (Array.isArray(f.fields)) {
      f.fields = f.fields.map((sub: any) => {
        if (!sub || typeof sub !== 'object') return sub;
        return {
          ...sub,
          label: typeof sub.label === 'string' ? sanitizeRichTextInput(sub.label) : sub.label,
          placeholder: typeof sub.placeholder === 'string' ? sanitizeRichTextInput(sub.placeholder) : sub.placeholder,
        };
      });
    }
    return f;
  });
}

export function countVideoSections(customFields: unknown): number {
  if (!Array.isArray(customFields)) return 0;
  return customFields.filter((f) => f && typeof f === 'object' && String((f as any).type || '').toLowerCase() === 'video').length;
}
