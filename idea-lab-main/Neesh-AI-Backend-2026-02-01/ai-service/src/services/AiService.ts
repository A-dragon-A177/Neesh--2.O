import { AiUse, costUsd, hold, maxTokens, settle } from './AiSpendCap';

/**
 * The one door to outside AI, for the AI characters, the Spotlight chatbot and search.
 * OpenAI answers first and Groq is the backup. Every request passes the daily spending cap.
 * Conversations and keys are never logged.
 */
export interface AiMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface AskOptions {
    /** Free chats may use only part of the cap, so they never block a chatbot that a founder paid for. */
    use: AiUse;
    maxReplyTokens: number;
    /** Low for facts, higher for conversation. The backup uses it; OpenAI keeps its own setting. */
    temperature?: number;
    /** Returns the text to show, or null to try the next model. */
    accept?: (text: string, cutShort: boolean) => string | null;
}

export const EMBEDDING_MODEL = 'text-embedding-3-small';
export const EMBEDDING_SIZE = 1536;

/** Texts sent to the embedding model in one request. */
const EMBED_BATCH = 100;
const TIMEOUT_MS = 12_000;
/** Nobody waits longer than this for all models together. */
const TOTAL_MS = 25_000;
/** A model that failed is skipped for a minute, so the next visitors go straight to the backup. */
const PAUSE_MS = 60_000;

interface Provider {
    name: string;
    url: string;
    key: () => string | null;
    models: string[];
    settings: (model: string, temperature: number) => object;
}

/** Example values such as "sk-your-openai-key" count as no key. */
function realKey(name: string): string | null {
    const key = process.env[name]?.trim() || '';
    if (process.env.DISABLE_EXTERNAL_AI === 'true') return null;
    return key.length >= 40 && !/your[-_]|placeholder|example/i.test(key) ? key : null;
}

const list = (name: string, fallback: string) =>
    (process.env[name] || fallback).split(',').map((m) => m.trim()).filter(Boolean);

const PROVIDERS: Provider[] = [
    {
        name: 'OpenAI',
        url: 'https://api.openai.com/v1/chat/completions',
        key: () => realKey('OPENAI_API_KEY'),
        models: list('AI_OPENAI_MODELS', 'gpt-6-luna'),
        // Without this the model thinks first, which is slower and is charged as output.
        settings: () => ({ reasoning_effort: 'none', store: false }),
    },
    {
        name: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        key: () => realKey('NEESH_GROQ_API_KEY'),
        // Groq counts free limits per model, so a busy one hands over to the next. The dearest is last.
        models: list('AI_GROQ_MODELS', 'openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b'),
        settings: (model, temperature) => ({ temperature, reasoning_effort: model.includes('gpt-oss') ? 'low' : 'none' }),
    },
];

const pausedUntil = new Map<string, number>();
/** Tests only. */
export const clearPauses = () => pausedUntil.clear();

export const aiReady = () => PROVIDERS.some((p) => p.key());
export const embeddingsReady = () => realKey('OPENAI_API_KEY') !== null;

/** An answer, or null when no model could give a good one. Never throws. */
export async function ask(messages: AiMessage[], opts: AskOptions): Promise<{ text: string; model: string } | null> {
    const started = Date.now();
    const inputTokens = maxTokens(JSON.stringify(messages));

    for (const provider of PROVIDERS) {
        const key = provider.key();
        if (!key) continue;
        for (const model of provider.models) {
            if ((pausedUntil.get(model) || 0) > Date.now()) continue;
            const left = TOTAL_MS - (Date.now() - started);
            if (left < 2_000) return null;
            const held = hold(costUsd(model, inputTokens, opts.maxReplyTokens), opts.use);
            if (!held) continue; // A cheaper model may still fit under the cap.
            try {
                const res = await fetch(provider.url, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model,
                        messages,
                        max_completion_tokens: opts.maxReplyTokens,
                        ...provider.settings(model, opts.temperature ?? 0.7),
                    }),
                    signal: AbortSignal.timeout(Math.min(TIMEOUT_MS, left)),
                });
                if (!res.ok) {
                    settle(held, 0);
                    console.warn(`[AI] ${provider.name} ${model} answered ${res.status}`);
                    pausedUntil.set(model, Date.now() + PAUSE_MS);
                    if (res.status === 401) break; // The key is wrong, so its other models fail too.
                    continue;
                }
                const data: any = await res.json();
                // Without usage figures, or after a timeout, the full amount stays counted, because it may be charged.
                const usage = data?.usage;
                if (Number.isFinite(usage?.prompt_tokens) && Number.isFinite(usage?.completion_tokens)) {
                    settle(held, costUsd(model, usage.prompt_tokens, usage.completion_tokens));
                }
                const choice = data?.choices?.[0];
                const raw = String(choice?.message?.content || '').trim();
                const cutShort = choice?.finish_reason === 'length';
                const text = opts.accept ? opts.accept(raw, cutShort) : raw;
                if (text) return { text, model };
                console.warn(`[AI] ${model} gave a reply that cannot be shown`);
            } catch (error) {
                console.warn(`[AI] ${model} failed: ${(error as Error).name}`);
                pausedUntil.set(model, Date.now() + PAUSE_MS);
            }
        }
    }
    return null;
}

/** Turns texts into numbers for search by meaning. Throws when it cannot, so nothing false is ever saved. */
export async function embed(texts: string[], use: AiUse = 'paid'): Promise<number[][]> {
    const key = realKey('OPENAI_API_KEY');
    if (!key) throw new Error('No OpenAI key is set');
    if (texts.length > EMBED_BATCH) {
        const first = await embed(texts.slice(0, EMBED_BATCH), use);
        return first.concat(await embed(texts.slice(EMBED_BATCH), use));
    }
    const input = texts.map((t) => t.slice(0, 12_000) || ' ');
    const held = hold(costUsd(EMBEDDING_MODEL, input.reduce((n, t) => n + maxTokens(t), 0), 0), use);
    if (!held) throw new Error('The daily AI spending cap is reached');

    const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: EMBEDDING_MODEL, input }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
        settle(held, 0);
        throw new Error(`OpenAI embeddings failed (${res.status})`);
    }
    const data: any = await res.json();
    if (Number.isFinite(data?.usage?.prompt_tokens)) settle(held, costUsd(EMBEDDING_MODEL, data.usage.prompt_tokens, 0));
    const rows: any[] = Array.isArray(data?.data) ? data.data : [];
    if (rows.length !== texts.length || rows.some((r) => r?.embedding?.length !== EMBEDDING_SIZE)) {
        throw new Error('OpenAI embeddings came back in an unexpected shape');
    }
    return rows.map((r) => r.embedding);
}
