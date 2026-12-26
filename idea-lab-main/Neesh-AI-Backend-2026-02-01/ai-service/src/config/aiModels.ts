/**
 * Central AI model configuration (Item 21 + Part 5 search).
 * Replaces deprecated gemini-1.5-flash with current supported low-cost models.
 */

const configuredChatModel = (process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash-lite').trim();

if (/gemini-1\.5/i.test(configuredChatModel)) {
  throw new Error(`Unsupported deprecated Gemini model configured: ${configuredChatModel}`);
}

export const AI_CHAT_MODEL = configuredChatModel;
export const AI_EXPANSION_MODEL = (process.env.GEMINI_EXPANSION_MODEL || configuredChatModel).trim();
export const AI_SEARCH_MODEL = (process.env.GEMINI_SEARCH_MODEL || configuredChatModel).trim();
export const AI_SEARCH_DAILY_LIMIT = Math.max(1, parseInt(process.env.AI_SEARCH_DAILY_LIMIT || '500', 10) || 500);
export const AI_CHAT_DAILY_LIMIT = Math.max(1, parseInt(process.env.AI_CHAT_DAILY_LIMIT || '500', 10) || 500);
export const AI_EMBEDDING_DIMENSIONS = 1536;
export const AI_EMBEDDING_GEMINI_MODEL = (process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001').trim();

/**
 * Gemini 3.5 Flash-Lite ignores custom temperature/topK/topP and rejects penalties.
 * Build model-safe request options here.
 */
export function isGemini35Model(modelName: string = AI_CHAT_MODEL): boolean {
  return /gemini-3\.5/i.test(modelName);
}

export function buildGeminiGenerationConfig(opts: { maxOutputTokens: number; temperature?: number; model?: string }) {
  const model = opts.model || AI_CHAT_MODEL;
  if (isGemini35Model(model)) {
    return {
      maxOutputTokens: opts.maxOutputTokens,
    };
  }
  return {
    maxOutputTokens: opts.maxOutputTokens,
    temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.2,
  };
}
