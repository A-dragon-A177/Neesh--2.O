/** Checks for the AI part of search. No network, no database: npx ts-node src/__tests__/test_ai_search.ts */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.AI_SPEND_FILE = path.join(os.tmpdir(), `ai-search-test-${process.pid}.json`);
process.env.SUPABASE_URL = 'http://127.0.0.1:1';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'unused';
process.env.OPENAI_API_KEY = `sk-proj-${'a'.repeat(60)}`;
process.env.NEESH_GROQ_API_KEY = `gsk_${'b'.repeat(48)}`;
process.env.AI_DAILY_CAP_USD = '1';
delete process.env.DISABLE_EXTERNAL_AI;

import { clearPauses } from '../services/AiService';
import { forget, hold, spentToday } from '../services/AiSpendCap';
import { aiSearchOn, blend, checkAnswer, forgetAll, isSentence, MeaningIndex, meaningOn, withoutContacts, writeAnswer } from '../services/search/aiAnswer';
import { Doc, excerpt, SearchIndex } from '../services/search/engine';
import { score, wordResults } from '../services/search/score';
import { addFeedback, publicName, splitFeedback } from '../utils/feedbackText';

const doc = (id: string, title: string, text: string): Doc => ({
  key: id, id, title, type: 'SPARK', domain: 'Food', ownerId: id, url: `/spark/${id}`,
  passages: [{ label: 'The idea', text, weight: 1 }, { label: 'A comment', text: 'Private words of a visitor', weight: 0.4, by: 'comment', authorId: 'x' }],
});
const bread = doc('bread', 'Last Loaf', 'Sells unsold bakery items at night. 40 bakeries joined. Write to me at owner@example.com or +91 98765 43210.');
const page = { source: { title: 'Last Loaf', url: '/spark/bread', entityType: 'SPARK' as const }, text: 'Sells unsold bakery items at night. 40 bakeries joined.' };

let sent: any[] = [];
const reply = (...texts: string[]) => {
  sent = [];
  global.fetch = (async (url: any, init: any) => {
    if (!/openai|groq/.test(String(url))) throw new Error('no database here');
    sent.push(JSON.parse(init.body));
    const text = texts[Math.min(sent.length - 1, texts.length - 1)];
    return { ok: true, json: async () => ({ usage: { prompt_tokens: 100, completion_tokens: 20 }, choices: [{ finish_reason: 'stop', message: { content: text } }] }) };
  }) as any;
};
const reset = () => { fs.rmSync(process.env.AI_SPEND_FILE!, { force: true }); forget(); forgetAll(); clearPauses(); };
const good = 'Last Loaf sells unsold bakery items at night [1].';
const found = [{ doc: bread, text: excerpt(bread, [], () => true) }];

async function main() {
  // Off switch: off by default, on for a few people, on for everyone.
  delete process.env.SEARCH_AI_ENABLED;
  assert(!aiSearchOn('me') && !meaningOn());
  process.env.SEARCH_AI_ENABLED = 'me, you';
  assert(aiSearchOn('me') && !aiSearchOn('other') && !aiSearchOn(null));
  process.env.SEARCH_AI_ENABLED = 'true';
  assert(aiSearchOn(null) && !meaningOn());

  assert(!isSentence('LeadLoop') && !isSentence('stock app') && isSentence('app to stop food waste') && isSentence('what is it?'));
  assert.strictEqual(withoutContacts('call me on +91 98765-43210 or a.b@c.com about bread in 2026'), 'call me on or about bread in 2026');

  // Only linked sentences with numbers from the page pass.
  assert.deepStrictEqual(checkAnswer(good, [page]), { sentences: [{ text: 'Last Loaf sells unsold bakery items at night.', sources: [page.source] }] });
  assert.strictEqual(checkAnswer('It sells bread at night. [1] It has 40 bakeries. [1]', [page])!.sentences.length, 2);
  for (const bad of ['It sells bread at night.', 'It sells bread at night [2].', 'It has 500 bakeries now [1].', 'It sells bread [1]. It is the best one.', 'See https://bad.example now [1].', '']) {
    assert.strictEqual(checkAnswer(bad, [page]), null, bad);
  }

  // Contacts and other people's words are not sent. The second identical search is free.
  reset();
  reply(good);
  const one = await writeAnswer('app to stop food waste', found, 'ip:1', false);
  assert.strictEqual(one.answer!.sentences[0].sources[0].url, '/spark/bread');
  const body = JSON.stringify(sent[0]);
  assert(!/owner@example|98765|Private words|ip:1/.test(body), 'private text was sent');
  assert((await writeAnswer('App to stop food waste', found, 'ip:2', false)).cached && sent.length === 1);
  assert((spentToday().search || 0) > 0);

  // A changed page gets a new answer.
  await writeAnswer('app to stop food waste', [{ doc: bread, text: 'Sells unsold cakes at night.' }], 'ip:1', false);
  assert.strictEqual(sent.length, 2);

  // An answer without a link is thrown away and the backup is asked. "NONE" is final.
  reset();
  reply('Last Loaf is great.', good);
  assert((await writeAnswer('app to stop food waste', found, 'ip:1', false)).answer && sent.length === 2);
  reset();
  reply('NONE');
  assert((await writeAnswer('who won the match today', found, 'ip:1', false)).answer === null && sent.length === 1);

  // Ten a day for a visitor, thirty when signed in.
  reset();
  reply(good);
  for (let i = 0; i < 10; i++) assert(!(await writeAnswer(`question number ${i}`, found, 'ip:9', false)).limit);
  assert((await writeAnswer('one more question', found, 'ip:9', false)).limit && sent.length === 10);
  assert(!(await writeAnswer('one more question', found, 'user', true)).limit);

  // Search stops at 30% of the cap and leaves the rest for the chatbots.
  reset();
  assert(hold(0.25, 'search') && !hold(0.1, 'search') && hold(0.4, 'free') && !hold(0.1, 'free') && hold(0.3, 'paid'));

  // Finding by meaning: pages are read once, and only again when they change.
  reset();
  let read = 0;
  const unit = (n: number) => Array.from({ length: 1536 }, (_, i) => (i === n ? 1 : 0));
  global.fetch = (async (url: any, init: any) => {
    if (!String(url).includes('openai')) throw new Error('no database here');
    const input: string[] = JSON.parse(init.body).input;
    read += input.length;
    return { ok: true, json: async () => ({ usage: { prompt_tokens: 5 }, data: input.map((t) => ({ embedding: unit(/bread|bakery|waste/i.test(t) ? 1 : 2) })) }) };
  }) as any;
  const solar = doc('solar', 'SolarShare', 'Panels for flats.'), meaning = new MeaningIndex();
  await meaning.fill([bread, solar]);
  await meaning.fill([bread, solar]);
  assert.strictEqual(read, 2);
  assert.deepStrictEqual((await meaning.near('food waste')).map((x) => x.key), ['bread']);
  await meaning.fill([solar]);
  assert.deepStrictEqual(await meaning.near('food waste'), []);
  assert.deepStrictEqual(blend(['a', 'b'], ['b', 'c']), ['b', 'a', 'c']);

  // The words alone must not get worse than when this was written.
  const words = score(wordResults());
  console.log(`Words: first ${words.top}/${words.real}, top five ${words.top5}/${words.real}, nothing ${words.empty}/${words.nothing}`);
  assert(words.top5 >= MIN_TOP5 && words.empty >= MIN_NOTHING, 'search by words got worse');

  // Form answers stay private, comments are public, and one never replaces the other.
  const form = addFeedback({ text: null, source: null }, 'Q: Your phone? A: 123', 'Form');
  const both = addFeedback(form, 'Nice idea', 'Comment');
  const split = splitFeedback(both.text, both.source);
  assert(split.form.includes('phone') && split.comments.join() === 'Nice idea');
  assert(!publicName('someone@example.com').includes('@'));

  console.log('AI search: all checks passed');
}
const MIN_TOP5 = 21, MIN_NOTHING = 2;
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(process.env.AI_SPEND_FILE!, { force: true }));
