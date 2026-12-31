/**
 * The search and answer engine. It runs inside this server: no paid API, no key, no daily limit.
 * It only repeats what is written on Neesh, so it cannot invent a startup.
 */
import { topics, Topic } from './concepts';
import { isCommon, isStop, nearlySame, sentences, shorten, stem, stems, words } from './text';

export type EntityType = 'SPOTLIGHT' | 'SPARK';

export interface Passage {
  /** Where the words come from, such as "The Problem". */
  label: string;
  text: string;
  /** 0 to 1: how much these words say about the startup. */
  weight: number;
  /** Set when another person wrote it, not the founder. */
  by?: 'explorer' | 'comment';
  authorId?: string;
  /** Row id, to hide a reported comment. */
  id?: string;
  /** From an opted-in document. */
  document?: boolean;
}

export interface Doc {
  key: string;
  id: string;
  type: EntityType;
  title: string;
  ownerId: string;
  domain: string;
  domainSlug?: string;
  url: string;
  createdAt?: string;
  /** The Spark this Spotlight grew from. */
  linkedSparkId?: string | null;
  answers?: number;
  passages: Passage[];
}

/** One thing the person asked for: a topic from the word map, or a plain word. */
export interface Need {
  label: string;
  extra: boolean;
  topic: boolean;
  weight: number;
  /** Term to how close it is, 0 to 1. A phrase is its stems joined with "_". */
  terms: Map<string, number>;
}

export interface Hit {
  doc: Doc;
  score: number;
  /** How much of the main request is covered, 0 to 1. */
  cover: number;
  met: Need[];
  missing: Need[];
}

const phraseKey = (s: string) => stems(s).join('_');
const PHRASES = new Set<string>();
const PHRASE_STARTS = new Set<string>();
const LONGEST = 5;
const byStrong = new Map<string, Topic[]>();
for (const t of topics) {
  for (const s of [...t.strong, ...t.near]) if (words(s).length > 1) PHRASES.add(phraseKey(s));
  // The label too, so the "Also explore" buttons work.
  for (const s of new Set([...t.strong, t.label.replace(/ \(.*\)$/, '')].map(phraseKey))) byStrong.set(s, [...(byStrong.get(s) || []), t]);
}
for (const p of PHRASES) PHRASE_STARTS.add(p.slice(0, p.indexOf('_')));
const MAP_WORDS = new Set(topics.flatMap((t) => t.strong.flatMap((s) => words(s))).filter((w) => w.length >= 4));

const MAP_STEMS = new Set([...MAP_WORDS].map(stem));

/** Every stem, plus each known phrase that appears. */
function termsOf(text: string): string[] {
  const s = stems(text);
  const out = s.slice();
  for (let i = 0; i < s.length; i++) if (PHRASE_STARTS.has(s[i])) for (let n = 2; n <= LONGEST && i + n <= s.length; n++) {
    const p = s.slice(i, i + n).join('_');
    if (PHRASES.has(p)) out.push(p);
  }
  return out;
}

export class SearchIndex {
  private docs = new Map<string, Doc>();
  private terms = new Map<string, Map<string, number>>();
  private termsByDoc = new Map<string, string[]>();
  /** Real words seen on Neesh, to fix typing mistakes. Grouped by first letter. */
  private vocabulary = new Map<string, Map<string, number>>();

  get size() { return this.docs.size; }
  get(key: string) { return this.docs.get(key); }
  all() { return [...this.docs.values()]; }

  add(doc: Doc) {
    this.remove(doc.key);
    this.docs.set(doc.key, doc);
    const best = new Map<string, number>();
    for (const p of [{ text: doc.title, weight: 1 }, { text: doc.domain, weight: 0.8 }, ...doc.passages]) {
      for (const t of termsOf(p.text)) if (p.weight > (best.get(t) || 0)) best.set(t, p.weight);
      for (const w of words(p.text)) if (w.length >= 5 && w.length <= 20) {
        const group = this.vocabulary.get(w[0]) || new Map();
        group.set(w, (group.get(w) || 0) + 1);
        this.vocabulary.set(w[0], group);
      }
    }
    for (const [t, w] of best) {
      if (!this.terms.has(t)) this.terms.set(t, new Map());
      this.terms.get(t)!.set(doc.key, w);
    }
    this.termsByDoc.set(doc.key, [...best.keys()]);
  }

  remove(key: string) {
    for (const t of this.termsByDoc.get(key) || []) {
      const list = this.terms.get(t);
      list?.delete(key);
      if (list && !list.size) this.terms.delete(t);
    }
    this.termsByDoc.delete(key);
    this.docs.delete(key);
  }

  /** Fixes a word nobody on Neesh used, when a known word is one or two mistakes away. */
  private fix(w: string): string {
    if (w.length < 5 || /\p{N}/u.test(w) || MAP_STEMS.has(stem(w)) || isStop(w) || isCommon(w) || this.terms.has(stem(w))) return w;
    for (const k of MAP_WORDS) if (k.length >= 5 && nearlySame(w, k)) return k;
    let best = w, seen = 1; // a word used once may be a typing mistake itself
    for (const [k, n] of this.vocabulary.get(w[0]) || []) if (n > seen && nearlySame(w, k)) { best = k; seen = n; }
    return best;
  }

  understand(query: string): { needs: Need[]; corrected: string | null } {
    const typed = words(query).slice(0, 60);
    const fixed = typed.map((w) => this.fix(w));
    const s = fixed.map(stem);
    const needs: Need[] = [];
    const used = new Array(s.length).fill(false);
    const addNeed = (n: Need) => { if (!needs.some((x) => x.label === n.label)) needs.push(n); };

    for (let n = LONGEST; n >= 1; n--) for (let i = 0; i + n <= s.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue;
      if (n === 1 && (isStop(fixed[i]))) continue;
      const key = s.slice(i, i + n).join('_'), found = byStrong.get(key);
      if (!found) continue;
      used.fill(true, i, i + n);
      const terms = new Map<string, number>();
      for (const t of found) {
        for (const x of t.near) terms.set(phraseKey(x), Math.max(0.45, terms.get(phraseKey(x)) || 0));
        for (const x of t.strong) terms.set(phraseKey(x), 0.85);
      }
      terms.set(key, 1);
      const extra = found.every((t) => t.extra);
      addNeed({ label: found[0].label, extra, topic: true, weight: extra ? 0.4 : 1, terms });
    }
    fixed.forEach((w, i) => {
      if (used[i] || isStop(w) || (w.length < 2 && /[a-z0-9]/.test(w))) return;
      const common = isCommon(w);
      const df = this.terms.get(s[i])?.size || 0;
      // A word that is on most pages says little.
      const rare = this.docs.size > 20 && df > this.docs.size * 0.3 ? 0.5 : 1;
      addNeed({ label: w, extra: common, topic: false, weight: common ? 0.1 : 0.6 * rare, terms: new Map([[s[i], 1]]) });
    });
    // "AI startups" is only extras: then the extras are the request.
    if (!needs.some((n) => !n.extra)) for (const n of needs) if (n.topic) { n.extra = false; n.weight = 1; }
    const corrected = fixed.some((w, i) => w !== typed[i]) ? fixed.join(' ') : null;
    return { needs, corrected };
  }

  search(needs: Need[], allow: (d: Doc) => boolean = () => true): Hit[] {
    const main = needs.filter((n) => !n.extra);
    if (!main.length) return [];
    const total = needs.reduce((a, n) => a + n.weight, 0), mainTotal = main.reduce((a, n) => a + n.weight, 0);
    const got = new Map<string, Map<Need, number>>();
    for (const n of needs) for (const [term, close] of n.terms) for (const [key, w] of this.terms.get(term) || []) {
      let m = got.get(key);
      if (!m) got.set(key, (m = new Map()));
      const now = close * w, had = m.get(n) || 0;
      m.set(n, had ? Math.min(1, Math.max(had, now) + 0.12) : now);
    }
    const hits: Hit[] = [];
    for (const [key, m] of got) {
      const doc = this.docs.get(key)!;
      if (!allow(doc)) continue;
      let sum = 0, mainSum = 0, topic = false;
      for (const [n, v] of m) {
        sum += n.weight * v;
        if (!n.extra) { mainSum += n.weight * v; topic ||= n.topic && v >= 0.38; }
      }
      const cover = mainSum / mainTotal;
      if (cover < (topic ? 0.22 : 0.4)) continue;
      // An extra such as "AI" is only claimed when the page really says it.
      const met = needs.filter((n) => (m.get(n) || 0) >= (n.extra && n.topic ? 0.5 : 0.2));
      const life = (doc.type === 'SPOTLIGHT' ? 0.02 : 0) + Math.min(doc.answers || 0, 5) * 0.004;
      hits.push({ doc, cover, score: sum / total + life, met, missing: needs.filter((n) => !met.includes(n)) });
    }
    return hits.sort((a, b) => b.score - a.score || (b.doc.createdAt || '').localeCompare(a.doc.createdAt || ''));
  }
}

const value = (text: string, needs: Need[]) => {
  const have = new Set(termsOf(text));
  let v = 0;
  for (const n of needs) {
    let best = 0;
    for (const [t, w] of n.terms) if (w > best && have.has(t)) best = w;
    v += n.weight * best;
  }
  return v;
};

export interface Quote { text: string; label: string }

/** The sentence that says most about the request. */
export function bestQuote(passages: Passage[], needs: Need[], max = 200): Quote | null {
  let best: Quote | null = null, top = 0;
  for (const p of passages) for (const s of sentences(p.text)) {
    const n = words(s).length;
    if (n < 3) continue;
    const v = value(s, needs) * (0.7 + 0.3 * p.weight) * (n < 5 ? 0.7 : n > 45 ? 0.8 : 1);
    if (v > top + 1e-9) { top = v; best = { text: shorten(s, max), label: p.label }; }
  }
  return best;
}

/** The start of the page and the sentences closest to the request, in page order. This is all the AI gets to read. */
export function excerpt(d: Doc, needs: Need[], ok: (p: Passage) => boolean, max = 1000): string {
  const all = d.passages.filter((p) => !p.by && ok(p)).flatMap((p) => sentences(p.text)).slice(0, 400);
  const ranked = all.map((text, i) => ({ text, i, v: i === 0 ? Infinity : value(text, needs) })).sort((a, b) => b.v - a.v || a.i - b.i);
  const kept: typeof ranked = [];
  let size = 0;
  for (const s of ranked) {
    const text = shorten(s.text, 400);
    if (size + text.length > max) break;
    size += text.length;
    kept.push({ ...s, text });
  }
  return kept.sort((a, b) => a.i - b.i).map((s) => s.text).join(' ');
}

const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const named = (needs: Need[]) => needs.filter((n) => n.topic || !n.extra).map((n) => (n.topic ? n.label : `"${n.label}"`));

/** "i want a CRM solution using ai" becomes "CRM solution using ai". */
export function subject(query: string): string {
  const s = query.trim().replace(/[?.!\s]+$/, '')
    .replace(/^(hi|hello|hey)[,!\s]+/i, '')
    .replace(/^((i|we)('m| am| are)?\s+)?(can|could|would)?\s*(you\s+)?(please\s+)?((really\s+)?(want|need|look(ing)? for|find(ing)?|search(ing)? for|show me|tell me about|give me|help me( find| with)?|like)\s+)+(to\s+(find|see|get|build|buy|use)\s+)?(me\s+)?/i, '')
    .replace(/^(is|are) there (any|a|an)?\s*/i, '')
    .replace(/^(a|an|the|any|some)\s+/i, '');
  return shorten(s || query.trim(), 90);
}

export interface Pick {
  index: number;
  id: string;
  entityType: 'SPOTLIGHT' | 'SPARK';
  title: string;
  url: string;
  /** What the startup is, when the quote is about something else. */
  about: string | null;
  says: string;
  saysFrom: string;
  why: string;
  gap: string | null;
  next: string;
}
export interface GuideEntry { q: string; a: string; price?: boolean }
export interface Voice { text: string; from: string; title: string; url: string }
export interface Answer {
  intro: string;
  picks: Pick[];
  voices: Voice[];
  guide: GuideEntry | null;
  related: string[];
}

export const isClose = (h: Hit) => h.cover >= 0.6;

/** The Neesh guide entry that answers this question, if there is one. */
export function guideFor(query: string, guide: GuideEntry[]): GuideEntry | null {
  const key = (t: string) => new Set(words(t).filter((w) => !isStop(w) && w !== 'difference' && w !== 'between').map(stem));
  const q = key(query);
  let best: GuideEntry | null = null, top = 0.66;
  for (const g of guide) {
    const k = key(g.q), both = [...q].filter((w) => k.has(w)).length, score = (2 * both) / (q.size + k.size || 1);
    if (score > top) { top = score; best = g; }
  }
  return best;
}

/** Puts the answer together from the pages found. `ok` hides words from banned or blocked people. */
export function compose(query: string, needs: Need[], hits: Hit[], guide: GuideEntry | null, ok: (p: Passage) => boolean): Answer {
  const about = subject(query);
  const own = (d: Doc) => d.passages.filter((p) => !p.by && ok(p));
  // Explain pages that say something about it. A page that only shares the category stays in the list below.
  const quoted = hits.slice(0, 12).filter((h) => bestQuote(own(h.doc), needs));
  const top = (quoted.length ? quoted : hits).slice(0, 3);
  const picks = top.map((h, i): Pick => {
    const d = h.doc, spark = d.type === 'SPARK';
    const quote = bestQuote(own(d), needs) || { text: shorten(own(d)[0]?.text || d.title, 200), label: 'Summary' };
    const intro = shorten(sentences(own(d)[0]?.text || '')[0] || '', 200);
    const met = named(h.met), missing = h.missing.filter((n) => n.topic).map((n) => n.label);
    return {
      index: i + 1, id: d.id, entityType: spark ? 'SPARK' : 'SPOTLIGHT', title: d.title, url: d.url,
      about: intro && intro !== quote.text ? intro : null,
      says: quote.text, saysFrom: quote.label,
      why: `${isClose(h) ? 'This fits because it covers' : 'This is partly related. It covers'} ${list(met)}.`,
      gap: missing.length ? `It does not mention ${list(missing.slice(0, 3))}.` : null,
      next: spark
        ? 'This is still an early idea. Open the Spark to read more or ask the founder.'
        : 'Open the Spotlight to read more or ask the founder.',
    };
  });

  const voices: Voice[] = [];
  for (const { doc } of hits.slice(0, 6)) {
    const said = doc.passages.filter((p) => p.by && ok(p) && value(p.text, needs) >= 0.3);
    const q = bestQuote(said, needs, 180);
    if (q) voices.push({ text: q.text, from: q.label, title: doc.title, url: doc.url });
  }

  const ideas = hits.filter((h) => h.doc.type === 'SPARK').length, pages = hits.length - ideas;
  const count = [pages && `${pages} ${pages === 1 ? 'Spotlight' : 'Spotlights'}`, ideas && `${ideas} ${ideas === 1 ? 'Spark' : 'Sparks'}`].filter(Boolean).join(' and ');
  const close = top.filter(isClose);
  let intro = '';
  if (close.length) intro = `I found ${count} on Neesh about "${about}". ${close.length === 1 ? `${close[0].doc.title} is the closest match.` : `The closest are ${list(close.map((h) => h.doc.title))}.`}`;
  else if (top.length) intro = `Nothing on Neesh matches all of "${about}" yet. ${count} ${hits.length === 1 ? 'comes' : 'come'} close.`;
  else if (guide) intro = 'Here is what the Neesh guide says.';

  // Topics that also appear on the pages found.
  const seen = new Map<string, number>(), asked = new Set(needs.map((n) => n.label));
  for (const h of hits.slice(0, 8)) {
    const have = new Set(termsOf([h.doc.title, ...own(h.doc).map((p) => p.text)].join(' . ')));
    for (const t of topics) if (!t.extra && !asked.has(t.label) && t.strong.some((x) => have.has(phraseKey(x)))) seen.set(t.label, (seen.get(t.label) || 0) + 1);
  }
  const related = [...seen].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l]) => l);
  return { intro, picks, voices: voices.slice(0, 3), guide, related };
}

/** The same answer as plain Markdown, for older app versions. */
export function asMarkdown(a: Answer): string {
  return [
    a.intro,
    a.guide && `**${a.guide.q}** ${a.guide.a}`,
    ...a.picks.map((p) => `[${p.title.replace(/[[\]]/g, '')}](${p.url}) [${p.index}] says: "${p.says}" ${p.why}${p.gap ? ` ${p.gap}` : ''} ${p.next}`),
  ].filter(Boolean).join('\n\n');
}
