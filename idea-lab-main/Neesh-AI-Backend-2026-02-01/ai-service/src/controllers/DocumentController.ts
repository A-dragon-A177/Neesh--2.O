import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { randomUUID } from 'crypto';
import multer from 'multer';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { HuddleError } from '../services/HuddleService';
import { spotlightRagService } from '../services/SpotlightRagService';
import { sanitizeRichTextInput } from '../utils/htmlSanitizer';

// Configure multer for file uploads
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 50 * 1024 * 1024, // 50MB limit
    },
});

export const uploadMiddleware = upload.single('file');

export class DocumentController {
    async getProjectDocuments(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            console.log('[DocumentController] Getting documents for project:', projectId);

            // First verify project belongs to user
            const { data: project, error: projectError } = await supabase
                .from('projects')
                .select('id')
                .eq('id', projectId)
                .eq('owner_id', req.user?.id)
                .single();

            if (projectError || !project) {
                return res.status(404).json({ error: 'Project not found' });
            }

            const { data: documents, error } = await supabase
                .from('documents')
                .select('*')
                .eq('project_id', projectId)
                .eq('is_active', true)
                .order('created_at', { ascending: false });

            if (error) {
                console.error('[DocumentController] Database error:', error);
                return res.status(500).json({ error: 'Failed to fetch documents' });
            }

            res.json(documents || []);
        } catch (error) {
            console.error('[DocumentController] Error getting documents:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    }

    async uploadDocument(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const file = req.file;
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            await AbuseCaseService.assertNotBanned(userId);

            console.log('[DocumentController] Uploading document to project:', projectId);

            if (!file) {
                return res.status(400).json({ error: 'No file provided' });
            }

            const { data: project, error: projectError } = await supabase
                .from('projects')
                .select('id')
                .eq('id', projectId)
                .eq('owner_id', userId)
                .single();

            if (projectError || !project) {
                return res.status(404).json({ error: 'Project not found' });
            }

            const documentId = randomUUID();
            const documentGroupId = randomUUID();
            const storagePath = `projects/${projectId}/documents/${documentId}`;

            let extractedContent = '';
            let extractionError: string | null = null;
            try {
                extractedContent = await spotlightRagService.extractTextFromFile(
                    file.buffer,
                    file.mimetype,
                    file.originalname
                );
            } catch (err: any) {
                extractionError = String(err?.message || 'Text extraction failed').slice(0, 500);
            }

            const documentData = {
                id: documentId,
                project_id: projectId,
                document_group_id: documentGroupId,
                original_filename: sanitizeRichTextInput(file.originalname) || 'document',
                mime_type: file.mimetype,
                storage_path: storagePath,
                content: extractedContent || '',
                uploaded_by: userId,
                is_active: true,
                source_type: 'FILE',
                index_status: extractionError ? 'FAILED' : 'PROCESSING',
                index_error: extractionError,
                version: 1,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            };

            const { data: document, error } = await supabase
                .from('documents')
                .insert(documentData)
                .select()
                .single();

            if (error || !document) {
                console.error('[DocumentController] Database error:', error);
                return res.status(500).json({ error: 'Failed to upload document' });
            }

            if (extractionError) {
                return res.status(422).json(document);
            }

            const idxRes = await spotlightRagService.indexDocument(document.id);
            const { data: updatedDoc } = await supabase
                .from('documents')
                .select('*')
                .eq('id', document.id)
                .single();

            if (idxRes.status === 'FAILED') {
                return res.status(422).json(updatedDoc || { ...document, index_status: 'FAILED', index_error: idxRes.error });
            }

            console.log('[DocumentController] Document uploaded & indexed:', document.id);
            return res.status(201).json(updatedDoc || document);
        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[DocumentController] Error uploading document:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    async createTextDocument(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            await AbuseCaseService.assertNotBanned(userId);

            const { data: project, error: projectError } = await supabase
                .from('projects')
                .select('id')
                .eq('id', projectId)
                .eq('owner_id', userId)
                .single();

            if (projectError || !project) {
                return res.status(404).json({ error: 'Project not found' });
            }

            const rawTitle = sanitizeRichTextInput(req.body?.title || req.body?.originalFilename || 'Pasted Knowledge Note');
            const rawText = sanitizeRichTextInput(req.body?.text || req.body?.content || '');
            if (!rawText || rawText.length < 3) {
                return res.status(400).json({ error: 'Please paste at least 3 characters of text.' });
            }

            const documentId = randomUUID();
            const documentGroupId = randomUUID();
            const now = new Date().toISOString();

            const { data: document, error } = await supabase
                .from('documents')
                .insert({
                    id: documentId,
                    project_id: projectId,
                    document_group_id: documentGroupId,
                    original_filename: rawTitle || 'Pasted Knowledge Note',
                    mime_type: 'text/plain',
                    storage_path: `projects/${projectId}/text/${documentId}`,
                    content: rawText,
                    uploaded_by: userId,
                    is_active: true,
                    source_type: 'TEXT',
                    index_status: 'PROCESSING',
                    index_error: null,
                    version: 1,
                    created_at: now,
                    updated_at: now,
                })
                .select('*')
                .single();

            if (error || !document) {
                return res.status(500).json({ error: 'Failed to save pasted text' });
            }

            const idxRes = await spotlightRagService.indexDocument(document.id);
            const { data: updatedDoc } = await supabase
                .from('documents')
                .select('*')
                .eq('id', document.id)
                .single();

            if (idxRes.status === 'FAILED') {
                return res.status(422).json(updatedDoc || document);
            }

            return res.status(201).json(updatedDoc || document);
        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[DocumentController] createTextDocument error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    async retryDocument(req: Request, res: Response) {
        try {
            const { documentId } = req.params;
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            await AbuseCaseService.assertNotBanned(userId);

            const { data: doc, error: docErr } = await supabase
                .from('documents')
                .select('id, project_id, is_active, projects!inner(owner_id)')
                .eq('id', documentId)
                .eq('projects.owner_id', userId)
                .maybeSingle();

            if (docErr || !doc || !doc.is_active) {
                return res.status(404).json({ error: 'Document not found' });
            }

            const overrideText = req.body?.text ? sanitizeRichTextInput(req.body.text) : null;
            if (overrideText && overrideText.length >= 3) {
                await supabase
                    .from('documents')
                    .update({ content: overrideText, updated_at: new Date().toISOString() })
                    .eq('id', documentId);
            }

            const idxRes = await spotlightRagService.indexDocument(documentId);
            const { data: updated } = await supabase
                .from('documents')
                .select('*')
                .eq('id', documentId)
                .single();

            if (idxRes.status === 'FAILED') {
                return res.status(422).json(updated || { id: documentId, index_status: 'FAILED', index_error: idxRes.error });
            }
            return res.json(updated);
        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[DocumentController] retryDocument error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    async replaceDocument(req: Request, res: Response) {
        try {
            const { documentId } = req.params;
            const file = req.file;

            console.log('[DocumentController] Replacing document:', documentId);

            if (!file) {
                return res.status(400).json({ error: 'No file provided' });
            }

            // Verify document belongs to user's project
            const { data: document, error: docError } = await supabase
                .from('documents')
                .select('*, projects!inner(owner_id)')
                .eq('id', documentId)
                .eq('projects.owner_id', req.user?.id)
                .single();

            if (docError || !document) {
                return res.status(404).json({ error: 'Document not found' });
            }

            let fileContent = '';
            let extractionError: string | null = null;
            try {
                fileContent = await spotlightRagService.extractTextFromFile(
                    file.buffer,
                    file.mimetype,
                    file.originalname
                );
            } catch (err: any) {
                extractionError = String(err?.message || 'Text extraction failed').slice(0, 500);
            }

            // Update document with new content
            const updateData = {
                original_filename: sanitizeRichTextInput(file.originalname) || document.original_filename,
                mime_type: file.mimetype,
                content: fileContent,
                index_status: extractionError ? 'FAILED' : 'PROCESSING',
                index_error: extractionError,
                version: document.version + 1,
                updated_at: new Date().toISOString()
            };

            const { data: updatedDocument, error: updateError } = await supabase
                .from('documents')
                .update(updateData)
                .eq('id', documentId)
                .select()
                .single();

            if (updateError) {
                console.error('[DocumentController] Database error:', updateError);
                return res.status(500).json({ error: 'Failed to replace document' });
            }

            if (extractionError) {
                return res.status(422).json(updatedDocument);
            }

            await spotlightRagService.indexDocument(documentId);
            const { data: refreshedDoc } = await supabase
                .from('documents')
                .select('*')
                .eq('id', documentId)
                .single();

            console.log('[DocumentController] Document replaced & reindexed:', documentId);
            res.json(refreshedDoc || updatedDocument);
        } catch (error) {
            console.error('[DocumentController] Error replacing document:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    }

    async refreshDocuments(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            console.log('[DocumentController] Refreshing documents for project:', projectId);

            // First verify project belongs to user
            const { data: project, error: projectError } = await supabase
                .from('projects')
                .select('id')
                .eq('id', projectId)
                .eq('owner_id', req.user?.id)
                .single();

            if (projectError || !project) {
                return res.status(404).json({ error: 'Project not found' });
            }

            const { data: docs } = await supabase
                .from('documents')
                .select('id')
                .eq('project_id', projectId)
                .eq('is_active', true);

            await spotlightRagService.indexSpotlightPage(projectId);
            for (const d of docs || []) {
                await spotlightRagService.indexDocument(d.id);
            }

            console.log('[DocumentController] Documents refreshed & reindexed for project:', projectId);
            res.json({ message: 'Knowledge base re-indexed', projectId, count: (docs || []).length });
        } catch (error) {
            console.error('[DocumentController] Error refreshing documents:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * PATCH /api/documents/:documentId (Part 1 Item 1: owner-checked document rename)
     */
    async renameDocument(req: Request, res: Response) {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            await AbuseCaseService.assertNotBanned(userId);

            const { documentId } = req.params;
            const originalFilename = String(req.body?.originalFilename || req.body?.original_filename || req.body?.name || '').trim();
            if (!originalFilename || originalFilename.length > 255) {
                return res.status(400).json({ error: 'Valid document filename (1–255 chars) is required' });
            }

            const { data: doc, error: docErr } = await supabase
                .from('documents')
                .select('id, project_id, uploaded_by, is_active')
                .eq('id', documentId)
                .maybeSingle();

            if (docErr || !doc || !doc.is_active) {
                return res.status(404).json({ error: 'Document not found' });
            }

            const { data: project } = await supabase
                .from('projects')
                .select('id, owner_id')
                .eq('id', doc.project_id)
                .maybeSingle();

            if (!project || project.owner_id !== userId) {
                return res.status(403).json({ error: 'Forbidden: Only the project owner can rename documents' });
            }

            const { data: updated, error: updErr } = await supabase
                .from('documents')
                .update({
                    original_filename: originalFilename,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', documentId)
                .select('*')
                .single();

            if (updErr || !updated) {
                return res.status(500).json({ error: 'Failed to rename document' });
            }

            return res.json(updated);
        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[DocumentController] Error renaming document:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * DELETE /api/documents/:documentId (Part 1 Item 1: owner-checked soft delete + embedding cleanup)
     */
    async deleteDocument(req: Request, res: Response) {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            await AbuseCaseService.assertNotBanned(userId);

            const { documentId } = req.params;
            const { data: doc, error: docErr } = await supabase
                .from('documents')
                .select('id, project_id, document_group_id, is_active')
                .eq('id', documentId)
                .maybeSingle();

            if (docErr || !doc || !doc.is_active) {
                return res.status(404).json({ error: 'Document not found' });
            }

            const { data: project } = await supabase
                .from('projects')
                .select('id, owner_id')
                .eq('id', doc.project_id)
                .maybeSingle();

            if (!project || project.owner_id !== userId) {
                return res.status(403).json({ error: 'Forbidden: Only the project owner can delete documents' });
            }

            const { error: delErr } = await supabase
                .from('documents')
                .update({
                    is_active: false,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', documentId);

            if (delErr) {
                return res.status(500).json({ error: 'Failed to delete document' });
            }

            // Clean up all embeddings tied to this document_id and document_group_id
            await supabase.from('project_embeddings').delete().eq('document_id', documentId);
            if (doc.document_group_id) {
                await supabase
                    .from('project_embeddings')
                    .delete()
                    .eq('project_id', doc.project_id)
                    .eq('document_group_id', doc.document_group_id);
            }

            return res.json({ success: true, id: documentId });
        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[DocumentController] Error deleting document:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }
}