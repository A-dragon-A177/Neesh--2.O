/** Small text helpers for search. No outside service, no model file. */

/** Words that say nothing about the topic. */
const STOP = new Set(
  ('a an and any are as at be been being but by can could did do does for from had has have he her here him his how i if in into is it its just like me more most my no not of on or our out over own please she should so some such than that the their them then there these they this those to too up us was we were what when where which while who whom whose why will with would you your im ive id dont ' +
    'about also am anyone anything everything something someone get give got go going know let lot many may might much need needs needed really show tell thing things try trying use used using uses very want wants wanted way ways looking look find finding search help helps helping').split(' ')
);
/** Words that are too common on Neesh to make a match by themselves. */
const COMMON = new Set(
  'software app apps application tool tools platform startup startups system systems solution solutions service services product products company companies business businesses idea ideas online web website websites mobile free best good great new simple easy build building built make making made create creating problem problems people user users customer customers founder founders market manage manages managing management track tracks tracking improve better work works working time day daily provide provides offer offers based related spark sparks spotlight spotlights neesh'.split(' ')
);

export const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '');

/** Light stemmer: joins shop/shops, manage/managing, delivery/deliveries. */
export function stem(w: string): string {
  if (w.length <= 3 || /[^a-z]/.test(w)) return w;
  let s = w;
  if (s.endsWith('ies') && s.length > 4) s = s.slice(0, -3) + 'y';
  else if (/(ss|x|ch|sh|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith('s') && !/(ss|us|is)$/.test(s)) s = s.slice(0, -1);
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  if (s.length > 3 && /([bdfgmnprt])\1$/.test(s)) s = s.slice(0, -1);
  if (s.length > 4 && s.endsWith('e')) s = s.slice(0, -1);
  if (s.length > 4 && s.endsWith('y')) s = s.slice(0, -1) + 'i';
  return s;
}

/** Words as typed, in order. Works for other alphabets too. */
export const words = (s: string): string[] => plain(s).match(/[\p{L}\p{N}\p{M}]+/gu) || [];
export const stems = (s: string): string[] => words(s).map(stem);
export const isStop = (w: string) => STOP.has(w);
export const isCommon = (w: string) => COMMON.has(w);

/** Markdown, links and HTML removed, spaces joined. */
export function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/^[ \t]*(?:[#>*|-]+|\d+[.)])[ \t]+/gm, '')
    .replace(/[*`]{1,3}|(?<![\p{L}\p{N}])_{1,3}|_{1,3}(?![\p{L}\p{N}])/gu, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function sentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?\u0964])\s+(?=\S)/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 2);
}

export function shorten(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[\s,;:.-]+$/, '') + '...';
}

/** True when the words are one or two typing mistakes apart. */
export function nearlySame(a: string, b: string): boolean {
  const max = Math.min(a.length, b.length) >= 8 ? 2 : 1;
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > max) return false;
  let before: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = prev;
    prev = row;
  }
  return prev[b.length] <= max;
}
