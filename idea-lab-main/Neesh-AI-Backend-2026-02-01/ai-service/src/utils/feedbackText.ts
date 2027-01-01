/**
 * One column holds two kinds of text from the same person: answers to the founder's private form,
 * and comments shown on the public page. The mark keeps them apart, so form answers never go public.
 */
export const COMMENT_MARK = '[Public comment]';

const isForm = (source?: string | null) => String(source || '').toLowerCase() === 'form';

export function splitFeedback(text?: string | null, source?: string | null): { form: string; comments: string[] } {
    const parts = String(text || '').split(COMMENT_MARK).map((p) => p.trim());
    const first = parts.shift() || '';
    const marked = parts.filter(Boolean);
    // Without a mark, the source says which kind the text is.
    if (marked.length > 0 || isForm(source)) return { form: first, comments: marked };
    return { form: '', comments: first ? [first] : [] };
}

export function joinFeedback(form: string, comments: string[]): string | null {
    if (!form && comments.length === 0) return null;
    // Only comments: plain text, the way it was always stored.
    if (!form) return comments.join('\n');
    return [form, ...comments.map((c) => `${COMMENT_MARK} ${c}`)].join('\n');
}

/** What the column should hold after this person sends one more form or comment. */
export function addFeedback(old: { text?: string | null; source?: string | null }, added: string, source: string): { text: string | null; source: string } {
    const now = splitFeedback(old.text, old.source);
    const clean = added.split(COMMENT_MARK).join('').trim();
    if (isForm(source)) now.form = clean || now.form;
    else if (clean && !now.comments.some((c) => c.includes(clean))) now.comments.push(clean);
    return { text: joinFeedback(now.form, now.comments), source: now.form ? 'Form' : source };
}

/** A name typed as an email address must not put that address on a public page. */
export const publicName = (name?: string | null) => String(name || '').split('@')[0].trim() || 'Anonymous';
