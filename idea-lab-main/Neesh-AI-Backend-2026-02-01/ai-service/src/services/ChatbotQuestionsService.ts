import { randomUUID } from 'crypto';
import { supabase } from '../config/supabase';
import { spotlightRagService, VisitorChatAnswer } from './SpotlightRagService';

/** What visitors asked the Spotlight chatbot, for the founder's Insights page. Never shown publicly. */
export type QuestionStatus = 'ANSWERED' | 'NOT_ANSWERED' | 'BUSY';

export interface AskedQuestion {
    id: string;
    question: string;
    answer: string | null;
    status: QuestionStatus;
    founderAnswer: string | null;
    timesAsked: number;
    lastAskedAt: string;
}

const NEWEST = 1000;

/** "What is the price?" and "what is the PRICE" count as one question. Works for every script. */
export const questionKey = (question: string) =>
    question
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
        .trim()
        .slice(0, 300) || question.trim().slice(0, 300);

export const statusOf = (a: Pick<VisitorChatAnswer, 'missingAnswer' | 'usedAiProvider'>): QuestionStatus =>
    a.missingAnswer ? 'NOT_ANSWERED' : a.usedAiProvider ? 'ANSWERED' : 'BUSY';

/** Never throws, so a visitor still gets the answer when saving fails. */
export async function saveQuestion(projectId: string, question: string, answer: VisitorChatAnswer): Promise<void> {
    try {
        const status = statusOf(answer);
        const { error } = await supabase.from('chatbot_questions').insert({
            project_id: projectId,
            question: question.trim().slice(0, 1000),
            question_key: questionKey(question),
            answer: status === 'ANSWERED' ? answer.answer : null,
            status,
        });
        if (error) console.warn('[ChatbotQuestions] Could not save a question:', error.message);
    } catch (error) {
        console.warn('[ChatbotQuestions] Could not save a question:', (error as Error).message);
    }
}

/** Repeats are grouped. The newest answer stands for the group. */
export async function listQuestions(projectId: string) {
    const { data, count, error } = await supabase
        .from('chatbot_questions')
        .select('*', { count: 'exact' })
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(NEWEST);
    if (error) throw new Error(error.message);

    const groups = new Map<string, AskedQuestion>();
    for (const row of data || []) {
        const seen = groups.get(row.question_key);
        if (seen) {
            seen.timesAsked += 1;
            continue;
        }
        groups.set(row.question_key, {
            id: row.id,
            question: row.question,
            answer: row.answer,
            status: row.status,
            founderAnswer: row.founder_answer,
            timesAsked: 1,
            lastAskedAt: row.created_at,
        });
    }
    const questions = [...groups.values()];
    const open = questions.filter((q) => q.status !== 'ANSWERED' && !q.founderAnswer).length;
    return { questions, totalAsked: count || 0, answered: questions.length - open, notAnswered: open };
}

/** Saves the founder's answer as a chatbot document. Returns null when the question does not exist. */
export async function teachAnswer(projectId: string, questionId: string, userId: string, answer: string): Promise<{ ready: boolean } | null> {
    const { data: row } = await supabase
        .from('chatbot_questions')
        .select('question, question_key')
        .eq('id', questionId)
        .eq('project_id', projectId)
        .maybeSingle();
    if (!row) return null;

    const ready = await addToKnowledge(projectId, userId, row.question, answer);
    const { error } = await supabase
        .from('chatbot_questions')
        .update({ founder_answer: answer, founder_answered_at: new Date().toISOString() })
        .eq('project_id', projectId)
        .eq('question_key', row.question_key);
    if (error) throw new Error(error.message);
    return { ready };
}

async function addToKnowledge(projectId: string, userId: string, question: string, answer: string): Promise<boolean> {
    const id = randomUUID();
    const { error } = await supabase.from('documents').insert({
        id,
        project_id: projectId,
        document_group_id: randomUUID(),
        uploaded_by: userId,
        original_filename: `FAQ - ${question.slice(0, 48)}.txt`,
        storage_path: `inline/${projectId}/${id}.txt`,
        content: `Q: ${question}\nA: ${answer}`,
        mime_type: 'text/plain',
        version: 1,
        is_active: true,
        source_type: 'TEXT',
        index_status: 'PROCESSING',
    });
    if (error) throw new Error(error.message);
    // Without this the chatbot would not find the answer.
    return (await spotlightRagService.indexDocument(id)).status === 'READY';
}
