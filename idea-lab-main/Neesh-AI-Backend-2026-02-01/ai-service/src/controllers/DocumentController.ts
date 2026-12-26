import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { randomUUID } from 'crypto';
import multer from 'multer';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { HuddleError } from '../services/HuddleService';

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

            console.log('[DocumentController] Uploading document to project:', projectId);

            if (!file) {
                return res.status(400).json({ error: 'No file provided' });
            }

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

            // Generate document ID and storage path
            const documentId = randomUUID();
            const documentGroupId = randomUUID();
            const storagePath = `projects/${projectId}/documents/${documentId}`;

            // Handle file content based on type
            let fileContent: string;

            if (file.mimetype.startsWith('text/') ||
                file.mimetype === 'application/json' ||
                file.mimetype === 'application/xml') {
                // Text files - store as UTF-8
                try {
                    fileContent = file.buffer.toString('utf-8');
                } catch (error) {
                    fileContent = file.buffer.toString('base64');
                }
            } else {
                // Binary files - store as base64
                fileContent = file.buffer.toString('base64');
            }

            const documentData = {
                id: documentId,
                project_id: projectId,
                document_group_id: documentGroupId,
                original_filename: file.originalname,
                mime_type: file.mimetype,
                storage_path: storagePath,
                content: fileContent,
                uploaded_by: req.user?.id,
                is_active: true,
                version: 1,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            };

            const { data: document, error } = await supabase
                .from('documents')
                .insert(documentData)
                .select()
                .single();

            if (error) {
                console.error('[DocumentController] Database error:', error);
                return res.status(500).json({ error: 'Failed to upload document' });
            }

            console.log('[DocumentController] Document uploaded:', document.id);
            res.status(201).json(document);
        } catch (error) {
            console.error('[DocumentController] Error uploading document:', error);
            res.status(500).json({ error: 'Internal server error' });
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

            // Handle file content based on type
            let fileContent: string;

            if (file.mimetype.startsWith('text/') ||
                file.mimetype === 'application/json' ||
                file.mimetype === 'application/xml') {
                // Text files - store as UTF-8
                try {
                    fileContent = file.buffer.toString('utf-8');
                } catch (error) {
                    fileContent = file.buffer.toString('base64');
                }
            } else {
                // Binary files - store as base64
                fileContent = file.buffer.toString('base64');
            }

            // Update document with new content
            const updateData = {
                original_filename: file.originalname,
                mime_type: file.mimetype,
                content: fileContent,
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

            console.log('[DocumentController] Document replaced:', documentId);
            res.json(updatedDocument);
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

            // For now, just return success - in production this would trigger re-processing
            console.log('[DocumentController] Documents refreshed for project:', projectId);
            res.json({ message: 'Documents refresh initiated', projectId });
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
                .select('id, project_id, is_active')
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

            // Best-effort cleanup of embeddings tagged with this document_id if present
            try {
                await supabase.from('project_embeddings').delete().eq('document_id', documentId);
            } catch {}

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