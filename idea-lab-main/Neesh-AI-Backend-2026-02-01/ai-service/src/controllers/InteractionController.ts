/**
 * NEESH V19 INTERACTION CONTROLLER
 * Reference: NEESH_V19_MASTER_PRD.md (Section U, Section V, Section W, Section AC)
 */

import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { InteractionService } from '../services/InteractionService';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { HuddleError } from '../services/HuddleService';
import { LocalV19Store } from '../services/LocalV19Store';
import { isLocalStoreEnabled } from '../config/featureFlags';

export class InteractionController {
  /**
   * POST /api/interactions
   * Explorer submits feedback/insight on a spark or spotlight.
   */
  public static async submit(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: Authentication required' });
        return;
      }

      await AbuseCaseService.assertNotBanned(userId);

      // Resolve explorer profile id for this user
      let explorerId = '';
      try {
        const { data: explorer, error: explorerErr } = await supabase
          .from('explorer_profiles')
          .select('id, user_id, domain_id')
          .eq('user_id', userId)
          .maybeSingle();

        if (explorer && !explorerErr) {
          explorerId = explorer.id;
        }
      } catch (e) { }

      if (!explorerId) {
        if (!isLocalStoreEnabled()) {
          res.status(403).json({ error: 'Explorer profile required to submit feedback.' });
          return;
        }
        // Fallback only when ALLOW_LOCAL_STORE=true in dev/test
        explorerId = 'exp-' + userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
      }

      const body = req.body || {};
      const spotlightId = body.spotlightId || body.spotlight_id;
      const sparkId = body.sparkId || body.spark_id;
      let founderId = body.founderId || body.founder_id || '';
      if (!founderId && sparkId) {
        const { data: spRow } = await supabase
          .from('sparks')
          .select('founder_id')
          .eq('id', sparkId)
          .maybeSingle();
        if (spRow?.founder_id) founderId = String(spRow.founder_id);
      }
      if (!founderId && spotlightId) {
        const { data: stRow } = await supabase
          .from('spotlights')
          .select('founder_id')
          .eq('id', spotlightId)
          .maybeSingle();
        if (stRow?.founder_id) founderId = String(stRow.founder_id);
      }
      if (!founderId) {
        res.status(400).json({ error: 'Target Spark or Spotlight founder is required.' });
        return;
      }
      const content = String(body.content || '').trim();
      const rawMediaUrl = body.mediaUrl ?? body.media_url ?? null;
      const mediaUrl = rawMediaUrl ? String(rawMediaUrl).trim() : null;
      const rawMediaType = body.mediaType ?? body.media_type ?? null;
      const mediaType: 'image' | 'gif' | null =
        rawMediaType === 'gif' || rawMediaType === 'image' ? rawMediaType : null;
      const interactionType = body.interactionType || 'ORGANIC';
      const ratingVal = body.rating !== undefined && body.rating !== null ? Number(body.rating) : null;

      if (!content && !mediaUrl) {
        res.status(400).json({ error: 'Please write feedback or attach an image or GIF.' });
        return;
      }

      if (mediaUrl) {
        try {
          const parsed = new URL(mediaUrl);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            res.status(400).json({ error: 'Media URL must use http or https.' });
            return;
          }
        } catch {
          res.status(400).json({ error: 'Invalid media URL.' });
          return;
        }
      }

      if (founderId === userId) {
        res.status(400).json({ error: 'Self-interaction forbidden: you cannot review your own Spark.' });
        return;
      }

      let interaction: any = null;
      let usedLocalFallback = false;
      try {
        interaction = await InteractionService.submitInteraction({
          founderId,
          explorerId,
          spotlightId,
          sparkId,
          content,
          mediaUrl,
          mediaType,
          interactionType,
        });
      } catch (svcErr: any) {
        const msg = svcErr?.message || '';
        const isHardBusinessError =
          msg.includes('Self-interaction') ||
          msg.includes('Duplicate') ||
          msg.includes('Domain mismatch');

        if (isHardBusinessError || !isLocalStoreEnabled()) {
          res.status(isHardBusinessError ? 400 : 500).json({ error: msg || 'Failed to save interaction' });
          return;
        }

        // Persist in LocalV19Store when V19 DB tables are unmigrated or short-form (50-99 chars)
        usedLocalFallback = true;
        interaction = LocalV19Store.addInteraction({
          sparkId,
          spotlightId,
          founderId,
          explorerId,
          explorerUsername:
            (req as any).user?.rawMetadata?.full_name ||
            (req as any).user?.email?.split('@')[0] ||
            'Verified Pioneer',
          explorerGrade: (req as any).user?.role === 'EXPLORER' ? 'SEED' : 'RISING',
          content,
          rating: ratingVal,
        });
      }

      if (!usedLocalFallback && sparkId && isLocalStoreEnabled()) {
        LocalV19Store.addInteraction({
          sparkId,
          spotlightId,
          founderId,
          explorerId,
          explorerUsername:
            (req as any).user?.rawMetadata?.full_name ||
            (req as any).user?.email?.split('@')[0] ||
            'Verified Pioneer',
          content,
          rating: ratingVal,
        });
      }

      const updatedSpark = sparkId && isLocalStoreEnabled() ? LocalV19Store.getSparkById(sparkId).spark : null;

      res.status(201).json({
        success: true,
        interaction,
        sparkState: updatedSpark?.state,
        interactionCount: updatedSpark?.interaction_count,
        message: 'Interaction submitted successfully',
      });
    } catch (err: any) {
      console.error('[InteractionController] Submit exception:', err);
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message || err.code });
        return;
      }
      if (String(err?.message || '').includes('USER_BANNED')) {
        res.status(403).json({ error: err.message });
        return;
      }
      const isValidationErr =
        err.message?.includes('characters') ||
        err.message?.includes('Self-interaction') ||
        err.message?.includes('Duplicate') ||
        err.message?.includes('Domain mismatch');

      res.status(isValidationErr ? 400 : 500).json({ error: err.message || 'Internal Server Error' });
    }
  }

  /**
   * POST /api/interactions/:id/respond
   * Founder responds to an interaction.
   */
  public static async respond(req: Request, res: Response): Promise<void> {
    try {
      const founderId = req.user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Unauthorized: Authentication required' });
        return;
      }

      const { id } = req.params;
      const { response: responseText, responseText: altResponse } = req.body || {};
      const responseContent = responseText || altResponse;

      if (!responseContent) {
        res.status(400).json({ error: 'Response content is required' });
        return;
      }

      let updated: any = null;
      try {
        updated = await InteractionService.respondToInteraction(id, founderId, responseContent);
      } catch (svcErr: any) {
        if (!isLocalStoreEnabled()) throw svcErr;
        updated = LocalV19Store.respondToInteraction(id, founderId, responseContent);
        if (!updated) throw svcErr;
      }

      res.status(200).json({
        success: true,
        interaction: updated,
        message: 'Response recorded',
      });
    } catch (err: any) {
      console.error('[InteractionController] Respond exception:', err);
      res.status(err.message?.includes('Unauthorized') ? 403 : 400).json({ error: err.message });
    }
  }

  /**
   * POST /api/interactions/:id/rate
   * Founder rates an interaction 1-5 stars.
   */
  public static async rate(req: Request, res: Response): Promise<void> {
    try {
      const founderId = req.user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Unauthorized: Authentication required' });
        return;
      }

      const { id } = req.params;
      const { rating, reason } = req.body || {};

      const ratingInt = parseInt(rating, 10);
      if (isNaN(ratingInt) || ratingInt < 1 || ratingInt > 5) {
        res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
        return;
      }
      if (ratingInt <= 2 && (typeof reason !== 'string' || reason.trim().length < 10)) {
        res.status(400).json({ error: 'A reason of at least 10 characters is required for 1 or 2 star ratings' });
        return;
      }

      let updated: any = null;
      try {
        updated = await InteractionService.rateInteraction(id, founderId, ratingInt, reason);
      } catch (svcErr: any) {
        if (!isLocalStoreEnabled()) throw svcErr;
        updated = LocalV19Store.rateInteraction(id, founderId, ratingInt);
        if (!updated) throw svcErr;
      }

      res.status(200).json({
        success: true,
        interaction: updated,
        message: 'Rating submitted',
      });
    } catch (err: any) {
      console.error('[InteractionController] Rate exception:', err);
      res.status(err.message?.includes('Unauthorized') ? 403 : 400).json({ error: err.message });
    }
  }

  /**
   * GET /api/interactions/:id
   * Retrieves interaction and its timeline event history.
   */
  public static async getById(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      const { data: interaction, error } = await supabase
        .from('interactions')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (error || !interaction) {
        res.status(404).json({ error: 'Interaction not found' });
        return;
      }

      const { data: events } = await supabase
        .from('interaction_events')
        .select('*')
        .eq('interaction_id', id)
        .order('created_at', { ascending: true });

      res.status(200).json({
        interaction,
        events: events || [],
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Internal Server Error' });
    }
  }
}

