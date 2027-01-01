import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { PublicVisibilityService } from '../services/PublicVisibilityService';
import { decryptApiKey } from '../services/CryptoService';
import { AI_CHAT_MODEL, buildGeminiGenerationConfig } from '../config/aiModels';
import { aiReady, ask } from '../services/AiService';
import { spotlightRagService } from '../services/SpotlightRagService';
import { saveQuestion } from '../services/ChatbotQuestionsService';
import { ChatbotCreditsService } from '../services/ChatbotCreditsService';

interface ChatRequest {
    query: string;
    conversationHistory?: Array<{
        role: 'user' | 'assistant';
        content: string;
    }>;
}

export class ChatController {
    private async getUserApiKey(userId: string, provider: 'GEMINI' | 'OPENAI'): Promise<string | null> {
        try {
            const { data: apiKey, error } = await supabase
                .from('user_api_keys')
                .select('encrypted_api_key')
                .eq('user_id', userId)
                .eq('provider', provider)
                .single();

            if (error || !apiKey) {
                return null;
            }

            // Decrypt the API key (backward-compatible with plaintext records)
            return decryptApiKey(apiKey.encrypted_api_key);
        } catch (error) {
            console.error(`[ChatController] Error getting ${provider} API key:`, error);
            return null;
        }
    }

    private async getProjectContext(projectId: string): Promise<string> {
        try {
            // Get project details
            const { data: project, error: projectError } = await supabase
                .from('projects')
                .select('title, one_line_summary, description, introduction')
                .eq('id', projectId)
                .single();

            if (projectError || !project) {
                return '';
            }

            // Get project documents
            const { data: documents, error: docsError } = await supabase
                .from('documents')
                .select('original_filename, content')
                .eq('project_id', projectId)
                .eq('is_active', true);

            let context = `Project: ${project.title}\n`;
            if (project.one_line_summary) context += `Summary: ${project.one_line_summary}\n`;
            if (project.description) context += `Description: ${project.description}\n`;
            if (project.introduction) context += `Introduction: ${project.introduction}\n\n`;

            if (documents && documents.length > 0) {
                context += `Project Documents:\n`;
                documents.forEach(doc => {
                    context += `\n--- ${doc.original_filename} ---\n`;
                    context += doc.content?.substring(0, 2000) || 'No content available';
                    context += '\n';
                });
            }

            return context;
        } catch (error) {
            console.error('[ChatController] Error getting project context:', error);
            return '';
        }
    }

    async chatWithProject(req: Request, res: Response) {
        try {
            const { id: projectId } = req.params;
            const { query, conversationHistory = [] }: ChatRequest = req.body;

            console.log('[ChatController] Chat request for project:', projectId);

            if (!query || query.trim().length === 0) {
                return res.status(400).json({ error: 'Query is required' });
            }

            if (query.length > 2000) {
                return res.status(400).json({ error: 'Query too long (max 2000 characters)' });
            }

            // Verify project exists and user has access
            const { data: project, error: projectError } = await supabase
                .from('projects')
                .select('id, title')
                .eq('id', projectId)
                .eq('owner_id', req.user?.id)
                .single();

            if (projectError || !project) {
                return res.status(404).json({ error: 'Project not found' });
            }

            // A founder's own Gemini key comes first. Otherwise Neesh's shared AI answers.
            const userGeminiKey = await this.getUserApiKey(req.user?.id!, 'GEMINI');
            if (!userGeminiKey && !aiReady()) {
                return res.status(503).json({ error: 'The AI is not set up yet. Please try again later.' });
            }

            // Get project context
            const projectContext = await this.getProjectContext(projectId);

            // Build conversation context
            let conversationContext = '';
            if (conversationHistory.length > 0) {
                conversationContext = conversationHistory
                    .slice(-10) // Keep last 10 messages for context
                    .map(msg => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`)
                    .join('\n');
                conversationContext += '\n\n';
            }

            // Create prompt
            const prompt = `You are an AI assistant helping users understand and work with their project: "${project.title}".

Project Context:
${projectContext}

Previous Conversation:
${conversationContext}

Current User Question: ${query}

Please provide a helpful, accurate response based on the project context and conversation history. Keep it focused on the project.`;

            let answer = '';
            if (userGeminiKey) {
                try {
                    const model = new GoogleGenerativeAI(userGeminiKey).getGenerativeModel({ model: AI_CHAT_MODEL });
                    const result = await model.generateContent({
                        contents: [{ role: 'user', parts: [{ text: prompt }] }],
                        generationConfig: buildGeminiGenerationConfig({ maxOutputTokens: 700, temperature: 0.2 }),
                    });
                    answer = result.response.text();
                } catch {
                    console.warn('[ChatController] The founder\'s own Gemini key failed, using the shared AI');
                }
            }
            if (!answer) {
                const reply = await ask([{ role: 'user', content: prompt }], { use: 'free', maxReplyTokens: 700, temperature: 0.2 });
                if (!reply) return res.status(503).json({ error: 'The AI is busy. Please try again in a minute.' });
                answer = reply.text;
            }

            console.log('[ChatController] Generated response length:', answer.length);

            res.json({
                answer,
                projectId,
                query,
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            console.error('[ChatController] Error in chat:', error);
            res.status(500).json({ error: 'Failed to generate response' });
        }
    }

    async publicChatWithProject(req: Request, res: Response) {
        try {
            const { id: projectId } = req.params;
            const { query }: ChatRequest = req.body;

            console.log('[ChatController] Public chat request for project:', projectId);

            // Verify project is publicly visible (published, not deleted, founder not banned) first
            const { data: project, error: projectError } = await supabase
                .from('projects')
                .select('id, title, owner_id, status, deleted')
                .eq('id', projectId)
                .maybeSingle();

            if (projectError || !project || !(await PublicVisibilityService.isProjectPubliclyVisible(project))) {
                return res.status(404).json({ error: 'Project not found' });
            }

            if (!query || query.trim().length === 0) {
                return res.status(400).json({ error: 'Query is required' });
            }

            // Chatbot is enabled ONLY when founder paid for credits AND uploaded >= 1 Knowledge Base doc
            const readiness = await ChatbotCreditsService.getChatbotReadiness(projectId);
            if (!readiness.enabled) {
                return res.status(403).json({
                    error: 'Chatbot is not enabled for this Spotlight.',
                    reason: !readiness.hasCredits ? 'NO_CREDITS' : 'NO_KNOWLEDGE_BASE',
                });
            }

            const ragResponse = await spotlightRagService.answerVisitorQuestion(projectId, query);
            // The founder sees every question on the Insights page, answered or not.
            await saveQuestion(projectId, query, ragResponse);
            // Founders pay only for real answers, not for "not shared yet" or a busy AI.
            if (ragResponse.usedAiProvider && !ragResponse.missingAnswer) {
                await ChatbotCreditsService.consumeCredit(projectId).catch(() => false);
            }
            return res.json(ragResponse);

        } catch (error) {
            console.error('[ChatController] Error in public chat:', error);
            res.status(500).json({ error: 'Failed to generate response' });
        }
    }
}