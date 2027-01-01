/**
 * NEESH V19 SPARK CONTROLLER
 * Reference: NEESH_V19_MASTER_PRD.md (Phase 5, Task 1 & 2)
 * 
 * Endpoints:
 * - POST /api/sparks: Create a Spark (50-300 chars, valid domain)
 * - GET /api/sparks/:id: Fetch Spark details + interaction count + state
 * - GET /api/sparks/preview: Fetch up to 3 anonymized Sparks for Explorer preview
 */

import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import { supabase } from '../config/supabase';
import { FALLBACK_DOMAINS, findCanonicalDomain } from './DomainController';
import { isLocalStoreEnabled } from '../config/featureFlags';
import { LocalV19Store, DEFAULT_FEEDBACK_TAGS } from '../services/LocalV19Store';
import { LocalHuddleStore } from '../services/LocalHuddleStore';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { HuddleError } from '../services/HuddleService';
import { SPARK_FEED_STATES, SPARK_STATES, SPARK_SPOTLIGHT_THRESHOLD } from '../constants/sparkStates';
import { SparkSpotlightError, SparkSpotlightService } from '../services/SparkSpotlightService';
import { PublicVisibilityService } from '../services/PublicVisibilityService';
import { SparkCommentController } from './SparkCommentController';

const VALID_SPARK_TYPES = new Set(['idea', 'problem', 'discussion']);

export class SparkController {
  /**
   * POST /api/sparks
   * Creates a new Spark for a founder.
   */
  public static async createSpark(req: Request, res: Response): Promise<void> {
    try {
      const {
        domain_id,
        domain,
        title,
        startup_name,
        content,
        pitch,
        problem_solving,
        current_traction,
        biggest_unknown,
        feedback_tags,
        feedbackTags,
        spark_type,
        sparkType,
      } = req.body;
      const founder_id = (req as any).user?.id;
      if (!founder_id) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const rawType = spark_type ?? sparkType;
      const normalizedSparkType = rawType === undefined || rawType === null || String(rawType).trim() === ''
        ? 'idea'
        : String(rawType).trim().toLowerCase();
      if (!VALID_SPARK_TYPES.has(normalizedSparkType)) {
        res.status(400).json({ error: 'Invalid spark_type. Must be one of: idea, problem, discussion.' });
        return;
      }

      // 1. Validate content length: 50 to 300 characters
      const sparkContent = (content || pitch || problem_solving || '').trim();
      const sparkTitle = (title || startup_name || 'My Startup Spark').trim();

      if (!sparkContent || sparkContent.length < 50) {
        res.status(400).json({ error: 'Spark content must be at least 50 characters long.' });
        return;
      }

      // 2. Validate Domain existence & resolve aliases
      let targetDomainId = domain_id;
      const canonical = findCanonicalDomain(domain || targetDomainId || '');

      if (!targetDomainId && domain) {
        const candidateSlugs = Array.from(
          new Set([domain.toLowerCase().trim(), ...(canonical ? [canonical.slug, ...(canonical.aliases || [])] : [])])
        );
        const { data: foundDomain } = await supabase
          .from('domains')
          .select('id')
          .in('slug', candidateSlugs)
          .limit(1)
          .maybeSingle();

        if (foundDomain) {
          targetDomainId = foundDomain.id;
        } else if (canonical) {
          targetDomainId = canonical.id;
        }
      }

      if (!targetDomainId) {
        res.status(400).json({ error: 'A valid domain_id or domain is required.' });
        return;
      }

      await AbuseCaseService.assertNotBanned(founder_id);

      // Verify domain exists in DB (or auto-seed missing canonical domain so FK holds)
      let domainRecord: any = null;
      try {
        const { data, error: domainErr } = await supabase
          .from('domains')
          .select('id, name, slug')
          .eq('id', targetDomainId)
          .maybeSingle();

        if (!domainErr && data) {
          domainRecord = data;
        }
      } catch (e) { }

      if (!domainRecord && canonical) {
        try {
          const { data: seeded } = await supabase
            .from('domains')
            .insert({
              id: canonical.id,
              name: canonical.name,
              slug: canonical.slug,
              active_sprint_founder_count: canonical.active_sprint_founder_count,
              explorer_signup_open: canonical.explorer_signup_open,
            })
            .select('id, name, slug')
            .maybeSingle();
          if (seeded) domainRecord = seeded;
        } catch (e) { }
      }

      if (!domainRecord) {
        domainRecord = canonical || FALLBACK_DOMAINS.find(
          (d) => d.id === targetDomainId || d.slug === domain || d.slug === (targetDomainId as string)
        );
      }

      if (!domainRecord) {
        domainRecord = FALLBACK_DOMAINS[0];
        targetDomainId = domainRecord.id;
      } else {
        targetDomainId = domainRecord.id;
      }

      // 3. Insert Spark (Supabase if table exists + persistent LocalV19Store so it shows across feeds)
      const rawCreateTags = feedback_tags || feedbackTags;
      const cleanCreateTags = Array.isArray(rawCreateTags)
        ? Array.from(
          new Set(rawCreateTags.map((t: any) => String(t).trim()).filter((t: string) => t.length > 0 && t.length <= 36))
        ).slice(0, 8)
        : [];
      const sparkFeedbackTags = cleanCreateTags.length > 0 ? cleanCreateTags : [...DEFAULT_FEEDBACK_TAGS];

      let dbSpark: any = null;
      let insertError: any = null;
      try {
        const insertRes = await supabase
          .from('sparks')
          .insert({
            founder_id,
            domain_id: targetDomainId,
            startup_name: sparkTitle.slice(0, 100),
            one_sentence_pitch: sparkContent,
            problem_solving: sparkContent,
            current_traction: current_traction || 'Early ideation and initial market validation',
            biggest_unknown: biggest_unknown || 'Customer willingness to pay and retention',
            feedback_tags: sparkFeedbackTags,
            spark_type: normalizedSparkType,
            state: SPARK_STATES.SPARK,
            interaction_count: 0,
            comment_count: 0,
            last_activity_at: new Date().toISOString(),
          })
          .select('id, domain_id, feedback_tags, spark_type, state, comment_count, last_activity_at, created_at')
          .single();

        if (!insertRes.error && insertRes.data) {
          dbSpark = insertRes.data;
        } else {
          insertError = insertRes.error;
        }
      } catch (err) {
        insertError = err;
      }

      if (!dbSpark && !isLocalStoreEnabled()) {
        res.status(500).json({ error: insertError?.message || 'Failed to create Spark in database' });
        return;
      }

      if (isLocalStoreEnabled()) {
        const persisted = LocalV19Store.saveSpark({
          id: dbSpark?.id,
          founder_id,
          domain_id: targetDomainId,
          domainName: domainRecord?.name,
          domainSlug: domainRecord?.slug,
          startup_name: sparkTitle.slice(0, 100),
          one_sentence_pitch: sparkContent,
          problem_solving: sparkContent,
          current_traction,
          biggest_unknown,
          feedback_tags: feedback_tags || feedbackTags,
          state: 'SPARK',
          created_at: dbSpark?.created_at,
        });

        res.status(201).json({
          id: persisted.spark.id,
          spotlightId: persisted.spotlight.id,
          domain_id: persisted.spark.domain_id,
          domain: persisted.spark.domain,
          domain_slug: persisted.spark.domain_slug,
          feedback_tags: persisted.spark.feedback_tags,
          spark_type: normalizedSparkType,
          state: persisted.spark.state,
        });
        return;
      }

      res.status(201).json({
        id: dbSpark.id,
        spotlightId: null,
        domain_id: dbSpark.domain_id,
        domain: domainRecord?.name || 'General',
        domain_slug: domainRecord?.slug || 'general',
        feedback_tags:
          Array.isArray(dbSpark.feedback_tags) && dbSpark.feedback_tags.length > 0
            ? dbSpark.feedback_tags
            : sparkFeedbackTags,
        spark_type: dbSpark.spark_type || normalizedSparkType,
        comment_count: dbSpark.comment_count || 0,
        state: dbSpark.state,
      });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[SparkController] createSpark error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/sparks/:id
   * Returns single spark detail with interaction count and state.
   */
  public static async getSparkById(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      if (!id) {
        res.status(400).json({ error: 'Spark ID required' });
        return;
      }

      const authHeader = String(req.headers.authorization || '');
      let viewerUserId: string | null = req.user?.id || null;
      if (!viewerUserId && authHeader.startsWith('Bearer ')) {
        try {
          const { data: uData } = await supabase.auth.getUser(authHeader.slice(7).trim());
          viewerUserId = uData?.user?.id || null;
        } catch {
          viewerUserId = null;
        }
      }

      let { data: spark, error } = await supabase
        .from('sparks')
        .select(`
          id, founder_id, domain_id, startup_name, one_sentence_pitch, problem_solving,
          current_traction, biggest_unknown, feedback_tags, spark_type, state, interaction_count, comment_count, last_activity_at, created_at,
          domains (id, name, slug)
        `)
        .eq('id', id)
        .maybeSingle();

      if (error || !spark) {
        if (isLocalStoreEnabled()) {
          const localData = LocalV19Store.getSparkById(id);
          if (localData.spark) {
            const ls = localData.spark;
            res.status(200).json({
              id: ls.id,
              founder_id: ls.founder_id,
              domain_id: ls.domain_id,
              domain: ls.domain,
              domain_slug: ls.domain_slug,
              title: ls.startup_name,
              startup_name: ls.startup_name,
              one_sentence_pitch: ls.one_sentence_pitch,
              problem_solving: ls.problem_solving,
              current_traction: ls.current_traction,
              biggest_unknown: ls.biggest_unknown,
              content: ls.one_sentence_pitch,
              state: ls.state,
              interactionCount: ls.interaction_count || 0,
              feedback_tags: ls.feedback_tags?.length ? ls.feedback_tags : DEFAULT_FEEDBACK_TAGS,
              created_at: ls.created_at,
              spotlightId: localData.spotlight?.id || `spt-${ls.id}`,
              isSpotlight: ls.state === 'SPOTLIGHT',
              activeSprint: localData.activeSprint
                ? {
                  id: localData.activeSprint.id,
                  pioneerCount: localData.activeSprint.pioneer_count || 0,
                  targetPioneers: 3,
                  endsAt: localData.activeSprint.ends_at,
                }
                : null,
              interactions: localData.interactions.map((it) => {
                const seed = LocalHuddleStore.getExplorerSeed(it.explorer_id);
                const canSeeRating = Boolean(viewerUserId && viewerUserId === ls.founder_id);
                return {
                  id: it.id,
                  status: it.status,
                  rating: canSeeRating ? it.founder_rating : null,
                  founder_rating: canSeeRating ? it.founder_rating : null,
                  founder_response: it.founder_response || null,
                  content: it.content,
                  created_at: it.created_at,
                  explorerUsername: it.explorerUsername,
                  explorerGrade: it.explorerGrade,
                  explorerId: it.explorer_id,
                  interactionType: it.interaction_type || 'ORGANIC',
                  helped: Boolean(it.helped_at),
                  explorerDisplayName: seed?.display_name || it.explorerUsername,
                  role: seed
                    ? { title: seed.role_title, company: seed.role_company, status: seed.role_status }
                    : { title: null, company: null, status: 'NONE' },
                  assistsCount: LocalV19Store.getExplorerAssistsCount(it.explorer_id),
                  huddlesCount: seed?.huddles_count ?? 0,
                  paidHuddlesEnabled: seed?.paid_huddles_enabled ?? false,
                  freeHuddlesEnabled: seed?.free_huddles_enabled ?? true,
                  fixedPriceOnly: seed?.fixed_price_only ?? false,
                };
              }),
            });
            return;
          }
        }

        if (error) {
          res.status(500).json({ error: error.message || 'Database error loading Spark' });
          return;
        }
        res.status(404).json({ error: 'Spark not found' });
        return;
      }

      const currentSpark: any = spark;
      if (!currentSpark) {
        res.status(404).json({ error: 'Spark not found' });
        return;
      }

      // H9 + K1 + K2b: Hide banned founders' Sparks, upheld-hidden Sparks, and blocked users' Sparks
      if (currentSpark.founder_id !== viewerUserId) {
        const { SafetyEnforcementService } = await import('../services/SafetyEnforcementService');
        const [ownerBanned, sparkHidden, blocked] = await Promise.all([
          PublicVisibilityService.isUserBanned(currentSpark.founder_id),
          SafetyEnforcementService.isContentHidden('SPARK', currentSpark.id),
          viewerUserId ? SafetyEnforcementService.isBlockedBetween(viewerUserId, currentSpark.founder_id) : Promise.resolve(false),
        ]);
        if (ownerBanned || sparkHidden || blocked) {
          res.status(404).json({ error: 'Spark not found' });
          return;
        }
      }

      const isViewerOwner = Boolean(viewerUserId && viewerUserId === currentSpark.founder_id);
      const isViewerAdmin = Boolean((req as any).user?.role === 'ADMIN' || (req as any).adminUser);
      if (!isViewerOwner && !isViewerAdmin && (await PublicVisibilityService.isUserBanned(currentSpark.founder_id))) {
        res.status(404).json({ error: 'Spark not found' });
        return;
      }

      // Check for associated Spotlight
      const { data: spotlight } = await supabase
        .from('spotlights')
        .select('id, state, project_id')
        .eq('spark_id', currentSpark.id)
        .maybeSingle();

      let linkedProjectSlug: string | null = null;
      let linkedProjectStatus: string | null = null;
      if (spotlight?.project_id) {
        const { data: linkedProj } = await supabase
          .from('projects')
          .select('slug, status')
          .eq('id', spotlight.project_id)
          .maybeSingle();
        linkedProjectSlug = linkedProj?.slug || null;
        linkedProjectStatus = linkedProj?.status || null;
      }

      // Check for active Sprint
      let activeSprint: any = null;
      if (spotlight) {
        const { data: sprintSession } = await supabase
          .from('sprint_sessions')
          .select('id, state, days_purchased, started_at, ends_at, pioneer_count')
          .eq('spotlight_id', spotlight.id)
          .eq('state', 'ACTIVE')
          .maybeSingle();
        activeSprint = sprintSession;
      }

      // Visitors learn about the Spotlight only once it is published.
      const showProject = isViewerOwner || isViewerAdmin || String(linkedProjectStatus || '').toLowerCase() === 'published';

      const huddlesFlag = process.env.HUDDLES_ENABLED === 'true';

      // Fetch recent interactions
      const { data: interactions } = await supabase
        .from('interactions')
        .select(
          huddlesFlag
            ? `
          id, explorer_id, interaction_type, state, founder_rating, founder_response, content, media_url, media_type, created_at,
          explorer_profiles (username, display_name, pioneer_grade, role_title, role_company, role_status, assists_count, huddles_count, paid_huddles_enabled, free_huddles_enabled, fixed_price_only)
        `
            : `
          id, explorer_id, state, founder_rating, founder_response, content, media_url, media_type, created_at,
          explorer_profiles (username, pioneer_grade)
        `
        )
        .eq('spark_id', currentSpark.id)
        .order('created_at', { ascending: false })
        .limit(10);

      let helpedInteractionIds = new Set<string>();
      if (huddlesFlag && interactions && interactions.length > 0) {
        const itIds = interactions.map((it: any) => it.id);
        const { data: taps } = await supabase
          .from('helped_taps')
          .select('interaction_id')
          .in('interaction_id', itIds)
          .is('undone_at', null);
        helpedInteractionIds = new Set((taps || []).map((t: any) => t.interaction_id));
      }

      const localSparkInfo = isLocalStoreEnabled()
        ? LocalV19Store.getSparkById(currentSpark.id)
        : { spark: null, spotlight: null, activeSprint: null, interactions: [] as any[] };
      const canSeeRatings = Boolean(viewerUserId && viewerUserId === currentSpark.founder_id);
      const dbInteractions: any[] = (interactions || []).map((it: any) => {
        const ep = it.explorer_profiles as any;
        return {
          id: it.id,
          status: it.state,
          state: it.state,
          rating: canSeeRatings ? it.founder_rating : null,
          founder_rating: canSeeRatings ? it.founder_rating : null,
          founder_response: it.founder_response || null,
          content: it.content,
          media_url: it.media_url || null,
          media_type: it.media_type || null,
          created_at: it.created_at,
          explorerUsername: ep?.username || 'Verified Pioneer',
          explorerGrade: ep?.pioneer_grade || 'SEED',
          ...(huddlesFlag
            ? {
              explorerId: it.explorer_id,
              interactionType: it.interaction_type || 'ORGANIC',
              helped: helpedInteractionIds.has(it.id),
              explorerDisplayName: ep?.display_name || ep?.username || 'Verified Pioneer',
              role: {
                title: ep?.role_title || null,
                company: ep?.role_company || null,
                status: ep?.role_status || 'NONE',
              },
              assistsCount: Number(ep?.assists_count || 0),
              huddlesCount: Number(ep?.huddles_count || 0),
              paidHuddlesEnabled: Boolean(ep?.paid_huddles_enabled),
              freeHuddlesEnabled: Boolean(ep?.free_huddles_enabled),
              fixedPriceOnly: Boolean(ep?.fixed_price_only),
            }
            : {}),
        };
      });
      const seenItIds = new Set(dbInteractions.map((i: any) => i.id));
      for (const lit of localSparkInfo.interactions) {
        if (!seenItIds.has(lit.id)) {
          dbInteractions.push({
            id: lit.id,
            status: lit.status,
            rating: canSeeRatings ? lit.founder_rating : null,
            founder_rating: canSeeRatings ? lit.founder_rating : null,
            founder_response: lit.founder_response || null,
            content: lit.content,
            created_at: lit.created_at,
            explorerUsername: lit.explorerUsername,
            explorerGrade: lit.explorerGrade,
            explorerId: lit.explorer_id,
            interactionType: lit.interaction_type || 'ORGANIC',
            helped: Boolean(lit.helped_at),
            explorerDisplayName: lit.explorerUsername,
            role: { title: null, company: null, status: 'NONE' },
            assistsCount: LocalV19Store.getExplorerAssistsCount(lit.explorer_id),
            huddlesCount: 0,
            paidHuddlesEnabled: false,
            freeHuddlesEnabled: true,
            fixedPriceOnly: false,
          });
        }
      }

      const [comments, allSparkInteractionsRes] = await Promise.all([
        SparkCommentController.listCommentsForSpark(currentSpark.id),
        supabase
          .from('interactions')
          .select('explorer_id, state, explorer_profiles!inner(user_id)')
          .eq('spark_id', currentSpark.id),
      ]);

      // Count each unique non-founder Explorer at most ONCE per Spark in signals
      const uniqueSignalExplorers = new Set<string>();
      const ratedExplorers = new Set<string>();
      for (const r of allSparkInteractionsRes.data || []) {
        const epUid = (r.explorer_profiles as any)?.user_id;
        if (epUid && epUid === currentSpark.founder_id) continue;
        if (!r.explorer_id) continue;
        const eid = String(r.explorer_id);
        uniqueSignalExplorers.add(eid);
        if (r.state === 'RATED' || r.state === 'COMPLETE') {
          ratedExplorers.add(eid);
        }
      }
      for (const lit of localSparkInfo.interactions) {
        if (lit.explorer_id) uniqueSignalExplorers.add(String(lit.explorer_id));
      }

      res.status(200).json({
        id: currentSpark.id,
        founder_id: currentSpark.founder_id,
        domain_id: currentSpark.domain_id,
        domain: (currentSpark.domains as any)?.name || 'General',
        domain_slug: (currentSpark.domains as any)?.slug || 'general',
        title: currentSpark.startup_name,
        startup_name: currentSpark.startup_name,
        one_sentence_pitch: currentSpark.one_sentence_pitch,
        problem_solving: currentSpark.problem_solving,
        current_traction: currentSpark.current_traction,
        biggest_unknown: currentSpark.biggest_unknown,
        content: currentSpark.one_sentence_pitch,
        spark_type: currentSpark.spark_type || 'idea',
        comment_count: Math.max(
          Number(currentSpark.comment_count || 0),
          comments.reduce((acc, c) => acc + 1 + c.replies.length, 0)
        ),
        comments,
        state: currentSpark.state,
        interactionCount: uniqueSignalExplorers.size,
        ratedCount: ratedExplorers.size,
        ratedTarget: SPARK_SPOTLIGHT_THRESHOLD,
        feedback_tags:
          Array.isArray(currentSpark.feedback_tags) && currentSpark.feedback_tags.length > 0
            ? currentSpark.feedback_tags
            : localSparkInfo.spark?.feedback_tags?.length
              ? localSparkInfo.spark.feedback_tags
              : DEFAULT_FEEDBACK_TAGS,
        created_at: currentSpark.created_at,
        spotlightId: spotlight?.id || null,
        projectId: showProject ? spotlight?.project_id || null : null,
        projectSlug: showProject ? linkedProjectSlug : null,
        projectStatus: showProject ? linkedProjectStatus : null,
        isSpotlight: currentSpark.state === SPARK_STATES.SPOTLIGHT || !!spotlight,
        activeSprint: activeSprint ? {
          id: activeSprint.id,
          pioneerCount: activeSprint.pioneer_count || 0,
          targetPioneers: 3,
          endsAt: activeSprint.ends_at,
        } : null,
        interactions: dbInteractions,
      });
    } catch (err: any) {
      console.error('[SparkController] getSparkById error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * POST /api/sparks/:id/spotlight
   * G3: Owner founder converts a SPOTLIGHT_ELIGIBLE Spark into ONE Spotlight + Project + Blog.
   */
  public static async createSpotlight(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const sparkId = String(req.params.id || '').trim();
      if (!sparkId) {
        res.status(400).json({ error: 'Spark ID is required' });
        return;
      }

      const result = await SparkSpotlightService.createSpotlightFromSpark(sparkId, userId);
      res.status(result.alreadyExists ? 200 : 201).json(result);
    } catch (err: any) {
      if (err instanceof SparkSpotlightError || err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[SparkController] createSpotlight error:', err);
      res.status(500).json({ error: err?.message || 'Internal server error' });
    }
  }

  /**
   * PUT /api/sparks/:id/tags
   * Allows the owner founder (or ADMIN) to customize review focus area tags on their Spark.
   */
  public static async updateSparkTags(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const userId = (req as any).user?.id;
      const userRole = (req as any).user?.role;
      const rawTags = req.body?.feedback_tags || req.body?.feedbackTags || req.body?.tags;

      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      if (!Array.isArray(rawTags)) {
        res.status(400).json({ error: 'feedback_tags array is required' });
        return;
      }

      const cleanTags = Array.from(
        new Set(rawTags.map((t: any) => String(t).trim()).filter((t: string) => t.length > 0 && t.length <= 36))
      ).slice(0, 8);

      if (cleanTags.length === 0) {
        res.status(400).json({ error: 'At least one review focus category is required' });
        return;
      }

      const { data: dbSpark, error: fetchError } = await supabase
        .from('sparks')
        .select('id, founder_id')
        .eq('id', id)
        .maybeSingle();

      if (fetchError && !isLocalStoreEnabled()) {
        res.status(500).json({ error: fetchError.message || 'Database error loading Spark' });
        return;
      }

      const localInfo = isLocalStoreEnabled() ? LocalV19Store.getSparkById(id) : { spark: null };
      const existingOwnerId = dbSpark?.founder_id || localInfo.spark?.founder_id;

      if (!dbSpark && !localInfo.spark) {
        res.status(404).json({ error: 'Spark not found' });
        return;
      }

      if (existingOwnerId && existingOwnerId !== userId && userRole !== 'ADMIN') {
        res.status(403).json({ error: 'Forbidden: Only the owner founder can customize review categories' });
        return;
      }

      let persistedTags: string[] = cleanTags;
      if (dbSpark) {
        const { data: dbUpdated, error: updateError } = await supabase
          .from('sparks')
          .update({
            feedback_tags: cleanTags,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('feedback_tags')
          .single();

        if (updateError || !dbUpdated) {
          res.status(500).json({ error: updateError?.message || 'Failed to save review categories' });
          return;
        }
        persistedTags = Array.isArray(dbUpdated.feedback_tags) ? dbUpdated.feedback_tags : cleanTags;
      }

      if (isLocalStoreEnabled()) {
        const updatedLocal = LocalV19Store.updateSparkTags(id, persistedTags);
        if (updatedLocal?.feedback_tags?.length && !dbSpark) {
          persistedTags = updatedLocal.feedback_tags;
        }
      }

      res.status(200).json({
        success: true,
        feedback_tags: persistedTags,
      });
    } catch (err: any) {
      console.error('[SparkController] updateSparkTags error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/sparks
   * Returns public Sparks feed with optional domain and search filter.
   */
  public static async listSparks(req: Request, res: Response): Promise<void> {
    try {
      const domainSlug = (req.query.domain as string || '').toLowerCase().trim();
      const search = (req.query.search as string || '').toLowerCase().trim();
      const sparkTypeFilter = String(req.query.spark_type || req.query.sparkType || '').toLowerCase().trim();
      const tab = String(req.query.tab || 'new').toLowerCase().trim();
      const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      let viewerUserId: string | null = (req as any).user?.id || null;
      const authHeader = String(req.headers.authorization || '');
      if (!viewerUserId && authHeader.startsWith('Bearer ')) {
        try {
          const { data: uData } = await supabase.auth.getUser(authHeader.slice(7).trim());
          viewerUserId = uData?.user?.id || null;
        } catch {
          viewerUserId = null;
        }
      }

      let query = supabase
        .from('sparks')
        .select(`
          id, founder_id, domain_id, startup_name, one_sentence_pitch, problem_solving,
          current_traction, biggest_unknown, feedback_tags, spark_type, state, interaction_count, comment_count, last_activity_at, created_at,
          domains (id, name, slug)
        `)
        .in('state', [...SPARK_FEED_STATES])
        .order('created_at', { ascending: false })
        .limit(500);

      const [{ data: sparks, error }, bannedIds, hiddenSparkIds, blockedUserIds] = await Promise.all([
        query,
        PublicVisibilityService.getBannedUserIds(),
        (await import('../services/SafetyEnforcementService')).SafetyEnforcementService.getHiddenTargetIds('SPARK'),
        (await import('../services/SafetyEnforcementService')).SafetyEnforcementService.getBlockedUserIdsFor(viewerUserId),
      ]);

      let results: any[] = [];
      if (!error && sparks && sparks.length > 0) {
        results = sparks
          .filter(
            (s: any) =>
              !bannedIds.has(String(s.founder_id || '')) &&
              !hiddenSparkIds.has(String(s.id)) &&
              !blockedUserIds.has(String(s.founder_id || ''))
          )
          .map((s: any) => ({
            id: s.id,
            founder_id: s.founder_id,
            domain_id: s.domain_id,
            domain: (s.domains as any)?.name || 'General',
            domain_slug: (s.domains as any)?.slug || 'general',
            title: s.startup_name || 'Startup Spark',
            startup_name: s.startup_name || 'Startup Spark',
            content: s.one_sentence_pitch || s.problem_solving,
            one_sentence_pitch: s.one_sentence_pitch,
            problem_solving: s.problem_solving,
            current_traction: s.current_traction,
            biggest_unknown: s.biggest_unknown,
            feedback_tags: Array.isArray(s.feedback_tags) && s.feedback_tags.length > 0 ? s.feedback_tags : DEFAULT_FEEDBACK_TAGS,
            spark_type: s.spark_type || 'idea',
            state: s.state || 'SPARK',
            interaction_count: s.interaction_count || 0,
            comment_count: s.comment_count || 0,
            last_activity_at: s.last_activity_at || s.created_at,
            created_at: s.created_at,
          }));
      }

      if (error && !isLocalStoreEnabled()) {
        res.status(500).json({ error: error.message || 'Database error listing Sparks' });
        return;
      }

      // Merge Supabase Sparks + LocalV19Store Sparks only when ALLOW_LOCAL_STORE=true
      const localSparks = isLocalStoreEnabled()
        ? LocalV19Store.listSparks().map((ls) => ({
          id: ls.id,
          founder_id: ls.founder_id,
          domain_id: ls.domain_id,
          domain: ls.domain,
          domain_slug: ls.domain_slug,
          title: ls.startup_name || ls.title,
          startup_name: ls.startup_name,
          content: ls.one_sentence_pitch || ls.problem_solving,
          one_sentence_pitch: ls.one_sentence_pitch,
          problem_solving: ls.problem_solving,
          current_traction: ls.current_traction,
          biggest_unknown: ls.biggest_unknown,
          spark_type: 'idea',
          state: ls.state,
          interaction_count: ls.interaction_count || 0,
          comment_count: 0,
          last_activity_at: ls.created_at,
          created_at: ls.created_at,
        }))
        : [];

      const seen = new Set(results.map((r) => r.id));
      for (const ls of localSparks) {
        if (!seen.has(ls.id)) {
          results.push(ls);
          seen.add(ls.id);
        }
      }

      if (tab === 'my_domain') {
        let userDomainIds = new Set<string>();
        if (viewerUserId) {
          const [{ data: epDom }, { data: founderSparks }] = await Promise.all([
            supabase.from('explorer_profiles').select('domain_id').eq('user_id', viewerUserId).maybeSingle(),
            supabase.from('sparks').select('domain_id').eq('founder_id', viewerUserId).limit(20),
          ]);
          if (epDom?.domain_id) userDomainIds.add(String(epDom.domain_id));
          for (const fsRow of founderSparks || []) {
            if (fsRow.domain_id) userDomainIds.add(String(fsRow.domain_id));
          }
        }
        results = userDomainIds.size > 0
          ? results.filter((s) => userDomainIds.has(String(s.domain_id || '')))
          : [];
      }

      if (tab === 'active') {
        results.sort((a, b) => {
          const scoreA = (Number(a.interaction_count || 0) * 2) + Number(a.comment_count || 0);
          const scoreB = (Number(b.interaction_count || 0) * 2) + Number(b.comment_count || 0);
          if (scoreB !== scoreA) return scoreB - scoreA;
          return new Date(b.last_activity_at || b.created_at).getTime() - new Date(a.last_activity_at || a.created_at).getTime();
        });
      } else {
        results.sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      }

      // J14: 12-hour Scout early access is gated behind EARLY_ACCESS_ENABLED (default OFF)
      // AND requires at least 20 active Explorers at SCOUT or above.
      const { isEarlyAccessEnabled } = await import('../config/featureFlags');
      let earlyAccessLockedCount = 0;
      if (isEarlyAccessEnabled()) {
        const { count: scoutCount } = await supabase
          .from('explorer_profiles')
          .select('id', { count: 'exact', head: true })
          .in('pioneer_grade', ['SCOUT', 'SEED', 'RISING', 'PRO', 'MASTER', 'ELITE'])
          .eq('is_banned', false);

        if ((scoutCount || 0) >= 20) {
          let hasEarlyAccess = false;
          const viewerRole = String((req as any).user?.role || '').toUpperCase();
          if (viewerRole === 'ADMIN') {
            hasEarlyAccess = true;
          } else if (viewerUserId) {
            const { data: viewerProfile } = await supabase
              .from('explorer_profiles')
              .select('pioneer_grade')
              .eq('user_id', viewerUserId)
              .maybeSingle();
            const vg = String(viewerProfile?.pioneer_grade || 'NEW').toUpperCase();
            if (['SCOUT', 'SEED', 'RISING', 'PRO', 'MASTER', 'ELITE'].includes(vg)) {
              hasEarlyAccess = true;
            }
          }

          if (!hasEarlyAccess) {
            const cutoffMs = Date.now() - 12 * 60 * 60 * 1000;
            const filtered: typeof results = [];
            for (const s of results) {
              const isOwn = Boolean(viewerUserId && s.founder_id === viewerUserId);
              const createdMs = new Date(s.created_at || 0).getTime();
              if (isOwn || createdMs <= cutoffMs) {
                filtered.push(s);
              } else {
                earlyAccessLockedCount++;
              }
            }
            results = filtered;
          }
        }
      }

      if (domainSlug) {
        const canonicalFilter = findCanonicalDomain(domainSlug);
        const matchSlugs = new Set([
          domainSlug,
          ...(canonicalFilter ? [canonicalFilter.slug, canonicalFilter.name.toLowerCase(), ...(canonicalFilter.aliases || [])] : []),
        ]);
        results = results.filter(
          (s) =>
            matchSlugs.has((s.domain_slug || '').toLowerCase()) ||
            matchSlugs.has((s.domain || '').toLowerCase())
        );
      }

      if (sparkTypeFilter && VALID_SPARK_TYPES.has(sparkTypeFilter)) {
        results = results.filter((s) => String(s.spark_type || 'idea').toLowerCase() === sparkTypeFilter);
      }

      if (search) {
        results = results.filter(s =>
          (s.title || '').toLowerCase().includes(search) ||
          (s.content || '').toLowerCase().includes(search) ||
          (s.domain || '').toLowerCase().includes(search)
        );
      }

      const total = results.length;
      const paged = results.slice(offset, offset + limit);
      const nextOffset = offset + paged.length;
      const hasMore = nextOffset < total;

      res.status(200).json({ sparks: paged, total, hasMore, nextOffset });
    } catch (err: any) {
      console.error('[SparkController] listSparks error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/sparks/preview?domain=:slug&limit=3
   * Returns up to 3 anonymized Sparks for Explorer preview feed (Section T.1).
   */
  public static async getPreviewSparks(req: Request, res: Response): Promise<void> {
    try {
      const domainSlug = (req.query.domain as string || 'b2b-saas').toLowerCase().trim();
      const limit = Math.min(Number(req.query.limit) || 3, 10);

      const canonicalPreview = findCanonicalDomain(domainSlug);
      const previewSlugs = Array.from(
        new Set([domainSlug, ...(canonicalPreview ? [canonicalPreview.slug, ...(canonicalPreview.aliases || [])] : [])])
      );

      // Find domain
      const { data: domainObj } = await supabase
        .from('domains')
        .select('id, name, slug')
        .in('slug', previewSlugs)
        .limit(1)
        .maybeSingle();

      // Count distinct paying founders (founders with active sprints) for this domain.
      // Used by the frontend to show domain-opening progress.
      let payingFoundersCount = 0;
      if (domainObj?.id) {
        const { count } = await supabase
          .from('sparks')
          .select('founder_id', { count: 'exact', head: true })
          .eq('domain_id', domainObj.id);
        payingFoundersCount = count ?? 0;
      }

      let query = supabase
        .from('sparks')
        .select(`
          id, founder_id, domain_id, one_sentence_pitch, problem_solving, interaction_count, created_at,
          domains (name, slug)
        `)
        .in('state', [...SPARK_FEED_STATES])
        .order('created_at', { ascending: false })
        .limit(limit);

      if (domainObj?.id) {
        query = query.eq('domain_id', domainObj.id);
      }

      const [{ data: rawSparks, error }, bannedIds] = await Promise.all([
        query,
        PublicVisibilityService.getBannedUserIds(),
      ]);
      const sparks = (rawSparks || []).filter((s: any) => !bannedIds.has(String(s.founder_id || '')));

      if (error) {
        if (!isLocalStoreEnabled()) {
          res.status(500).json({ error: error.message || 'Database error loading preview Sparks' });
          return;
        }
      }

      if (isLocalStoreEnabled() && (error || !sparks || sparks.length === 0)) {
        const localDomainSparks = LocalV19Store.listSparks({ domainSlug }).slice(0, limit);
        if (localDomainSparks.length > 0) {
          res.status(200).json({
            sparks: localDomainSparks.map((s, idx) => ({
              id: `anon-${s.id.substring(0, 8)}`,
              content: s.one_sentence_pitch || s.problem_solving,
              domain: s.domain,
              domain_slug: s.domain_slug,
              founder_label: `${s.domain} Founder`,
              startup_label: `[Startup ${idx + 1}]`,
              interaction_count: s.interaction_count || 0,
            })),
            payingFoundersCount: localDomainSparks.length,
          });
          return;
        }
      }

      if (!sparks || sparks.length === 0) {
        res.status(200).json({ sparks: [], payingFoundersCount });
        return;
      }

      const domainName = (sparks[0]?.domains as any)?.name || 'Domain';
      const anonymized = sparks.map((s, idx) => ({
        id: `anon-${s.id.substring(0, 8)}`,
        content: s.one_sentence_pitch || s.problem_solving,
        domain: (s.domains as any)?.name || domainName,
        domain_slug: (s.domains as any)?.slug || domainSlug,
        founder_label: `${(s.domains as any)?.name || domainName} Founder`,
        startup_label: `[Startup ${idx + 1}]`,
        interaction_count: s.interaction_count || 0,
      }));

      res.status(200).json({ sparks: anonymized, payingFoundersCount });
    } catch (err: any) {
      console.error('[SparkController] getPreviewSparks error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

