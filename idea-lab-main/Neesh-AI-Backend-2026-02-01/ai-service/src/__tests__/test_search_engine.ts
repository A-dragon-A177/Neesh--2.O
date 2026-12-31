/** Free search engine: understanding, order, explanation and honesty. No database, no network. */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { compose, Doc, guideFor, SearchIndex } from '../services/search/engine';
import { topics } from '../services/search/concepts';
import { nearlySame, stem } from '../services/search/text';
import guide from '../services/search/neeshGuide.json';

const doc = (type: 'SPARK' | 'SPOTLIGHT', id: string, title: string, domain: string, idea: string, problem = '', by = ''): Doc => ({
  key: `${type}:${id}`, id, type, title, domain, ownerId: `owner-${id}`, url: `/${type === 'SPARK' ? 'spark' : 'p'}/${id}`,
  passages: [
    { label: 'The idea', text: idea, weight: 1 },
    ...(problem ? [{ label: 'The problem', text: problem, weight: 0.95 }] : []),
    ...(by ? [{ label: 'An Explorer', text: by, weight: 0.45, by: 'explorer' as const, authorId: 'explorer-1' }] : []),
  ],
});
const docs = [
  doc('SPOTLIGHT', 'leadloop', 'LeadLoop', 'SaaS', 'LeadLoop reads your calls and emails and uses AI to remind your sales team who to follow up with.', 'Small teams lose leads because customer details sit in chats and notebooks.'),
  doc('SPARK', 'chatcrm', 'ChatCRM', 'SaaS', 'A CRM that lives inside WhatsApp for small shops.', 'Shop owners do not open a separate app to store client details.', 'I run a salon and would pay for a CRM that reminds me who has not visited.'),
  doc('SPARK', 'shelfwise', 'ShelfWise', 'E-Commerce', 'Tells kirana stores what to reorder before stock runs out.', 'Store owners count inventory by hand every night.'),
  doc('SPOTLIGHT', 'medibook', 'MediBook', 'HealthTech', 'Book a clinic visit in two taps and skip the waiting room.', 'Patients wait for hours to see a doctor.'),
  doc('SPARK', 'solarshare', 'SolarShare', 'CleanTech', 'Rooftop solar for people who live in flats.', 'Tenants cannot put panels on a roof they do not own.'),
  doc('SPARK', 'tutorly', 'Tutorly', 'EdTech', 'Finds a maths tutor near you for school students.'),
  doc('SPARK', 'generic', 'QuickApp', 'SaaS', 'A simple software platform that helps users manage daily business.'),
  doc('SPARK', 'voltswap', 'VoltSwap', 'CleanTech', 'Battery swap points for e rickshaw drivers.', 'Drivers lose three hours a day charging.'),
];
const index = new SearchIndex();
docs.forEach((d) => index.add(d));
const ask = (q: string) => {
  const { needs, corrected } = index.understand(q), hits = index.search(needs), help = guideFor(q, guide);
  return { needs, corrected, hits, names: hits.map((h) => h.doc.title), help, answer: compose(corrected || q, needs, hits, help, () => true) };
};
let bad = 0;
const check = (name: string, run: () => void) => { try { run(); console.log(`ok   ${name}`); } catch (e: any) { bad++; console.log(`FAIL ${name}: ${e.message}`); } };
const first = (q: string, ...want: string[]) => check(q, () => { const n = ask(q).names; assert.ok(want.includes(n[0]), `got ${n.join(', ') || 'nothing'}`); });
const none = (q: string) => check(`${q} (nothing)`, () => { const n = ask(q).names; assert.deepStrictEqual(n, []); });

first('i want a CRM solution using ai', 'LeadLoop', 'ChatCRM');
check('CRM finds both, with an explanation of each', () => {
  const r = ask('i want a CRM solution using ai');
  assert.deepStrictEqual([...r.names].sort(), ['ChatCRM', 'LeadLoop']);
  assert.ok(r.answer.intro.includes('CRM solution using ai'), r.answer.intro);
  for (const p of r.answer.picks) {
    const d = docs.find((x) => x.id === p.id)!;
    assert.ok(d.passages.some((x) => x.text.includes(p.says.replace(/\.\.\.$/, ''))), `made-up quote: ${p.says}`);
    assert.ok(/customer management/i.test(p.why) && /ask the founder/i.test(p.next), p.why);
  }
  assert.ok(r.answer.picks.find((p) => p.id === 'chatcrm')!.gap?.includes('AI'), 'says what is missing');
  assert.ok(r.answer.voices.some((v) => v.text.includes('salon')), 'shows what an Explorer said');
});
first('how do i keep track of my customers and leads', 'LeadLoop');
first('tools that help small shops manage stock', 'ShelfWise');
first('my store keeps running out of products on the shelf', 'ShelfWise');
first('doctor appointment waiting time', 'MediBook');
first('renewable energy for apartments', 'SolarShare');
first('electric vehicle charging', 'VoltSwap');
first('help my son learn maths', 'Tutorly');
first('LeadLoop', 'LeadLoop');
first('invntory managment', 'ShelfWise');
check('typing mistake is shown', () => assert.strictEqual(ask('invntory').corrected, 'inventory'));
check('a plural is not a typing mistake', () => assert.strictEqual(ask('solar for apartments').corrected, null));
first('ai that writes notes after sales calls', 'LeadLoop');
none('software for dogs');
none('best app to manage my business');
none('zzqx blorf wibble');
none('the and of');
check('Neesh questions are answered from the guide', () => {
  assert.strictEqual(ask('what is a spark?').help?.q, 'What is a Spark?');
  assert.strictEqual(ask('is neesh free').help?.q, 'Is Neesh free?');
  assert.strictEqual(ask('difference between spark and spotlight').help?.q, 'What is the difference between a Spark and a Spotlight?');
  assert.strictEqual(ask('i want a CRM solution using ai').help, null);
});
check('hidden people are never quoted', () => {
  const { needs, hits } = ask('crm');
  assert.deepStrictEqual(compose('crm', needs, hits, null, (p) => p.authorId !== 'explorer-1').voices, []);
});
check('a removed page cannot be found', () => { index.remove('SPARK:tutorly'); assert.deepStrictEqual(ask('maths tutor').names, []); });
check('every topic label can be searched', () => {
  for (const t of topics) assert.ok(index.understand(t.label).needs.some((n) => n.topic), t.label);
});
check('word helpers', () => {
  for (const [a, b] of [['shops', 'shop'], ['deliveries', 'delivery'], ['managing', 'manage'], ['batteries', 'battery']]) assert.strictEqual(stem(a), stem(b), `${a}/${b}`);
  assert.ok(nearlySame('invntory', 'inventory') && nearlySame('recieve', 'receive') && !nearlySame('coach', 'couch-potato'));
});
check('guide matches the site', () => {
  const file = path.resolve(__dirname, '../../../../src/content/questions.ts');
  if (!fs.existsSync(file)) return;
  const site = fs.readFileSync(file, 'utf8');
  for (const g of guide) assert.ok(site.includes(JSON.stringify(g.q)) && site.includes(JSON.stringify(g.a)), `Out of date in neeshGuide.json: ${g.q}`);
  assert.strictEqual(guide.length, (site.match(/\bq: "/g) || []).length, 'neeshGuide.json is missing a question');
});
check('no outside service in the search code', () => {
  const dir = path.resolve(__dirname, '../services/search');
  const code = [...fs.readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => path.join(dir, f)), path.resolve(dir, '../SearchService.ts')].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.ok(!/GoogleGenerativeAI|embedTexts|API_KEY|fetch\(|axios/.test(code));
});
check('fast with 20,000 pages', () => {
  const big = new SearchIndex(), t0 = Date.now();
  for (let i = 0; i < 20000; i++) { const d = docs[i % docs.length]; big.add({ ...d, key: `x${i}`, id: `x${i}`, passages: d.passages.map((p) => ({ ...p, text: `${p.text} Team ${i} from town${i % 900}.` })) }); }
  const built = Date.now() - t0, t1 = Date.now();
  for (const q of ['i want a CRM solution using ai', 'invntory managment', 'solar']) { const { needs } = big.understand(q); compose(q, needs, big.search(needs).slice(0, 60), null, () => true); }
  const ms = (Date.now() - t1) / 3;
  console.log(`     index ${built} ms, search ${ms.toFixed(0)} ms, memory ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB`);
  assert.ok(ms < 400, `${ms} ms`);
});
if (process.argv.includes('--show')) console.log(JSON.stringify(ask('i want a CRM solution using ai').answer, null, 2));
if (bad) process.exit(1);
console.log('SEARCH ENGINE: all passed');
