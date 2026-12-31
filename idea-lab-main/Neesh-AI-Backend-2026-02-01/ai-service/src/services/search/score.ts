/**
 * Scores search on the 40 test searches. Free: npx ts-node src/services/search/score.ts
 * With --meaning it also scores search by meaning. That needs a real OPENAI_API_KEY and costs far less than a cent.
 */
import 'dotenv/config';
import { embed } from '../AiService';
import { blend, meaningText } from './aiAnswer';
import { Doc, SearchIndex } from './engine';
import set from './testSet.json';

const docs = (set.pages as string[][]).map(([id, type, title, domain, idea, problem]): Doc => ({
  key: id, id, type: type as Doc['type'], title, domain, ownerId: id, url: `/${id}`,
  passages: [{ label: 'The idea', text: idea, weight: 1 }, { label: 'The problem', text: problem, weight: 0.95 }],
}));
const searches = set.searches as [string, string[]][];

export function wordResults(): string[][] {
  const index = new SearchIndex();
  docs.forEach((d) => index.add(d));
  return searches.map(([q]) => index.search(index.understand(q).needs).map((h) => h.doc.key));
}

export function score(results: string[][]) {
  let top = 0, top5 = 0, empty = 0;
  const missed: string[] = [];
  searches.forEach(([q, want], i) => {
    if (!want.length) { if (!results[i].length) empty++; else missed.push(`${q} (should find nothing)`); return; }
    if (want.includes(results[i][0])) top++;
    if (results[i].slice(0, 5).some((k) => want.includes(k))) top5++; else missed.push(q);
  });
  const real = searches.filter(([, w]) => w.length).length;
  return { top, top5, real, empty, nothing: searches.length - real, missed };
}

async function main() {
  const words = wordResults(), print = (name: string, r: ReturnType<typeof score>) => {
    console.log(`${name}: right page first ${r.top}/${r.real}, in the top five ${r.top5}/${r.real}, correctly nothing ${r.empty}/${r.nothing}`);
    if (r.missed.length) console.log(`  missed: ${r.missed.join(' | ')}`);
  };
  print('Words', score(words));
  if (!process.argv.includes('--meaning')) return;
  const pages = await embed(docs.map(meaningText), 'search'), asked = await embed(searches.map(([q]) => q), 'search');
  for (const atLeast of [0.25, 0.3, 0.35, 0.4]) {
    const near = asked.map((q) => docs.map((d, i) => ({ k: d.key, s: pages[i].reduce((a, x, j) => a + x * q[j], 0) })).filter((x) => x.s >= atLeast).sort((a, b) => b.s - a.s).slice(0, 10).map((x) => x.k));
    print(`Words and meaning, limit ${atLeast}`, score(words.map((w, i) => blend(w, near[i]))));
  }
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
