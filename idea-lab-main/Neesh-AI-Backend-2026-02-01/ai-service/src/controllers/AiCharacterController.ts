import { Request, Response } from 'express';
import { cleanLines, isCharacter, replyAs } from '../services/AiCharacterChatService';

/** Off on the live server until AI_CHARACTERS_ENABLED=true, which waits for a lawyer's yes. */
const enabled = () => process.env.NODE_ENV !== 'production' || process.env.AI_CHARACTERS_ENABLED === 'true';

export async function chatWithAiCharacter(req: Request, res: Response) {
    const { slug } = req.params;
    if (!enabled() || !isCharacter(slug)) return res.status(404).json({ error: 'AI character not found' });
    const lines = cleanLines(req.body?.lines);
    if (!lines.length || !lines[lines.length - 1].mine) return res.status(400).json({ error: 'Write a message first' });
    const reply = await replyAs(slug, lines);
    if (!reply) return res.status(503).json({ error: 'The AI is busy' });
    return res.json({ reply });
}
