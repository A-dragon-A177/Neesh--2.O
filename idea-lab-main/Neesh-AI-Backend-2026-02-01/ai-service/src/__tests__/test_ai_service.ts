/** Checks for the shared AI service. No network: run with npx ts-node src/__tests__/test_ai_service.ts */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';

const spendFile = path.join(os.tmpdir(), `ai-service-test-${process.pid}.json`);
process.env.AI_SPEND_FILE = spendFile;
// SpotlightRagService loads the database client, which these checks never use.
process.env.SUPABASE_URL = 'http://127.0.0.1:1';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'unused';

import { aiReady, ask, clearPauses, embed, embeddingsReady } from '../services/AiService';
import { forget, spentToday } from '../services/AiSpendCap';
import { SpotlightRagService } from '../services/SpotlightRagService';

const OPENAI = `sk-proj-${'a'.repeat(60)}`;
const GROQ = `gsk_${'b'.repeat(48)}`;
const hi = [{ role: 'user' as const, content: 'hi' }];
const opts = { use: 'free' as const, maxReplyTokens: 100 };

type Call = { url: string; body: any; auth: string };
let calls: Call[] = [];
const count = (): number => calls.length;
const serve = (answer: (c: Call) => any) => {
    calls = [];
    global.fetch = (async (url: string, init: any) => {
        const call = { url, body: JSON.parse(init.body), auth: init.headers.Authorization };
        calls.push(call);
        return answer(call);
    }) as any;
};
const ok = (text: string, promptTokens = 1000) => ({
    ok: true,
    json: async () => ({
        usage: { prompt_tokens: promptTokens, completion_tokens: 100 },
        choices: [{ finish_reason: 'stop', message: { content: text } }],
    }),
});
const reset = (cap = '1') => {
    fs.rmSync(spendFile, { force: true });
    process.env.AI_DAILY_CAP_USD = cap;
    process.env.OPENAI_API_KEY = OPENAI;
    process.env.NEESH_GROQ_API_KEY = GROQ;
    delete process.env.DISABLE_EXTERNAL_AI;
    forget();
    clearPauses();
};

async function main() {
    // OpenAI answers first, with thinking off, and each company gets only its own key.
    reset();
    serve(() => ok('Hello'));
    assert.deepStrictEqual(await ask(hi, opts), { text: 'Hello', model: 'gpt-6-luna' });
    assert(count() === 1 && calls[0].url.includes('api.openai.com') && calls[0].auth === `Bearer ${OPENAI}`);
    assert(calls[0].body.reasoning_effort === 'none' && !('temperature' in calls[0].body));
    assert(Math.abs(spentToday().usd - (1000 * 0.125 + 100 * 0.5) / 1e6) < 1e-9);

    // Groq takes over when OpenAI fails, and the next visitor does not wait for OpenAI again.
    for (const status of [401, 429, 500]) {
        reset();
        serve((c) => (c.url.includes('openai.com') ? { ok: false, status } : ok('From Groq')));
        assert.strictEqual((await ask(hi, opts))?.model, 'openai/gpt-oss-120b');
        assert.strictEqual(calls[1].auth, `Bearer ${GROQ}`);
        await ask(hi, opts);
        assert.strictEqual(count(), 3);
    }

    // A reply that may not be shown goes to the next model.
    reset();
    serve((c) => ok(c.url.includes('openai.com') ? 'bad' : 'good'));
    assert.strictEqual((await ask(hi, { ...opts, accept: (t) => (t === 'bad' ? null : t) }))?.text, 'good');

    // Example keys count as no key, and the off switch stops everything.
    process.env.OPENAI_API_KEY = 'sk-your-openai-key-goes-here-1234567890-abcdef';
    assert(!embeddingsReady() && aiReady());
    process.env.OPENAI_API_KEY = OPENAI;
    process.env.DISABLE_EXTERNAL_AI = 'true';
    serve(() => ok('no'));
    assert(!aiReady() && (await ask(hi, opts)) === null && count() === 0);
    assert.strictEqual(SpotlightRagService.getActiveEmbeddingModelName(), null);

    // Free chats stop at 70% of the cap, and paid chatbots still answer.
    reset('0.001');
    serve(() => ok('Hello', 10));
    while (await ask(hi, opts)) assert(count() < 50);
    assert(spentToday().usd <= 0.0007);
    assert.strictEqual((await ask(hi, { ...opts, use: 'paid' }))?.text, 'Hello');

    // Embeddings: big documents go in batches and stay in order. Wrong shapes throw.
    reset();
    serve((c) => ({
        ok: true,
        json: async () => ({ usage: { prompt_tokens: 5 }, data: c.body.input.map((t: string) => ({ embedding: Array(1536).fill(Number(t)) })) }),
    }));
    const many = await embed(Array.from({ length: 250 }, (_, i) => String(i)));
    assert(count() === 3 && many.length === 250 && many[249][0] === 249);
    serve(() => ({ ok: true, json: async () => ({ data: [{ embedding: [1] }] }) }));
    await assert.rejects(embed(['x']));

    // Without AI, one fitting sentence is shown, never a whole piece of a document.
    const texts = ['We sell scanners. The battery lasts 18 days on one charge. Offices love them.', 'Other text.'];
    assert.deepStrictEqual(SpotlightRagService.bestSentence(texts, ['battery', 'lasts']), {
        text: 'The battery lasts 18 days on one charge.',
        source: 0,
    });
    assert.strictEqual(SpotlightRagService.bestSentence(texts, ['price', 'refund', 'battery']), null);
    assert.strictEqual(SpotlightRagService.bestSentence(texts, []), null);
    assert.strictEqual(SpotlightRagService.bestSentence(['Q: Where is your office?\nA: In Pune.'], ['office'])?.text, 'In Pune.');

    fs.rmSync(spendFile, { force: true });
    console.log('Shared AI service: all checks passed');
    process.exit(0);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
