import fs from 'fs';
import path from 'path';

/**
 * A daily spending cap for all outside AI: the AI characters, the Spotlight chatbot and search.
 * The highest possible cost is set aside before a request is sent, and corrected afterwards from the
 * real usage. So many chats at the same moment still cannot go over the cap.
 */

/** US dollars per million tokens, from the OpenAI and Groq price pages, checked 30 Dec 2026. */
const PRICES: Record<string, { input: number; output: number }> = {
    // Input is really $0.10, or $0.125 when OpenAI saves it for reuse. The higher one is counted.
    'gpt-6-luna': { input: 0.125, output: 0.5 },
    'text-embedding-3-small': { input: 0.02, output: 0 },
    'openai/gpt-oss-120b': { input: 0.33, output: 0.71 },
    'openai/gpt-oss-20b': { input: 0.17, output: 0.36 },
    'qwen/qwen3.8-27b': { input: 0.8, output: 4 },
};
/** A model missing above is counted as expensive, never as free. */
const UNKNOWN_PRICE = { input: 5, output: 25 };
const DEFAULT_CAP_USD = 1;
/** Free chats stop here. The rest of the cap is kept for chatbots that founders paid for. */
const FREE_SHARE = 0.7;
/** Search may use this much, and counts as free, so it never blocks the paid chatbots. */
const SEARCH_SHARE = 0.3;

export type AiUse = 'free' | 'paid' | 'search';

interface Day {
    day: string;
    usd: number;
    replies: number;
    /** The part of usd that search used. */
    search?: number;
}

const file = () => process.env.AI_SPEND_FILE || path.resolve(__dirname, '../../.ai-spend.json');
/** The day changes at midnight in India. */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** 0 turns paid replies off. Anything that is not a number falls back to the small default. */
export function capUsd(): number {
    const raw = process.env.AI_DAILY_CAP_USD?.trim();
    const n = raw ? Number(raw) : DEFAULT_CAP_USD;
    return Number.isFinite(n) && n >= 0 ? n : DEFAULT_CAP_USD;
}

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
    const p = PRICES[model] ?? UNKNOWN_PRICE;
    return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

/** Higher than the real count for English and for Hindi script. */
export const maxTokens = (text: string) => Math.ceil(Buffer.byteLength(text, 'utf8') / 2.5) + 50;

let state: Day | null = null;
const warnedFull: Record<AiUse, string> = { free: '', paid: '', search: '' };

function current(): Day {
    if (!state) {
        try {
            const saved = JSON.parse(fs.readFileSync(file(), 'utf8'));
            if (typeof saved.day !== 'string' || !Number.isFinite(saved.usd) || saved.usd < 0) throw new Error('bad file');
            state = { day: saved.day, usd: saved.usd, replies: Number(saved.replies) || 0, search: Number(saved.search) || 0 };
        } catch (error) {
            const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
            // A damaged file hides what was spent, so treat today as full instead of guessing zero.
            if (!missing) console.error('[AiSpend] The spending file cannot be read. Paid replies stop until tomorrow.');
            state = { day: today(), usd: missing ? 0 : Number.MAX_SAFE_INTEGER, replies: 0 };
            if (!missing) save(); // So the file is healthy again tomorrow.
        }
    }
    if (state.day !== today()) state = { day: today(), usd: 0, replies: 0 };
    return state;
}

function save() {
    try {
        fs.writeFileSync(`${file()}.tmp`, JSON.stringify(state));
        fs.renameSync(`${file()}.tmp`, file());
    } catch (error) {
        console.warn(`[AiSpend] Could not save today's spending: ${(error as Error).message}`);
    }
}

export interface Hold {
    day: string;
    usd: number;
    use?: AiUse;
}

/** Sets money aside for one request. Null means the cap would be passed, so do not send it. */
export function hold(usd: number, use: AiUse): Hold | null {
    const s = current();
    const limit = use === 'paid' ? capUsd() : capUsd() * FREE_SHARE;
    if (s.usd + usd > limit || (use === 'search' && (s.search || 0) + usd > capUsd() * SEARCH_SHARE)) {
        if (warnedFull[use] !== s.day) {
            warnedFull[use] = s.day;
            console.warn(`[AiSpend] Daily limit for ${use === 'search' ? 'search' : `${use} chats`} reached. AI replies return after midnight in India.`);
        }
        return null;
    }
    s.usd += usd;
    if (use === 'search') s.search = (s.search || 0) + usd;
    save();
    return { day: s.day, usd, use };
}

/** Replaces the amount set aside with the real cost. Use 0 when Groq refused the request. */
export function settle(h: Hold, realUsd: number) {
    const s = current();
    // A reply that ends after midnight belongs to yesterday, which is already closed.
    if (s.day !== h.day) return;
    s.usd = Math.max(0, s.usd - h.usd + realUsd);
    if (h.use === 'search') s.search = Math.max(0, (s.search || 0) - h.usd + realUsd);
    if (realUsd > 0) s.replies += 1;
    save();
}

export const spentToday = () => ({ ...current(), capUsd: capUsd() });

/** Tests only: read the file again, as after a restart. */
export const forget = () => {
    state = null;
};
