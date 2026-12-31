import { randomUUID } from 'crypto';
import '../middleware/supabaseAuth';
import { supabase } from '../config/supabase';
import {
  SPARK_SPOTLIGHT_THRESHOLD,
  SPARK_STATES,
} from '../constants/sparkStates';
import { NotificationService } from './NotificationService';
import { InAppNotificationService } from './InAppNotificationService';
import { mergeCustomFieldsWithAnswers } from '../controllers/BlogController';

export interface CreateSpotlightResult {
  alreadyExists: boolean;
  spotlight: any;
  project: any;
  projectId: string;
  blogId: string | null;
}

export class SparkSpotlightError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string
  ) {
    super(message);
  }
}

export class SparkSpotlightService {
  /**
   * Counts distinct non-founder Explorers with completed/rated interactions on a Spark.
   * Updates sparks.interaction_count and promotes SPARK -> SPOTLIGHT_ELIGIBLE at 5+.
   * Sends notification only once when transitioned.
   */
  public static async evaluateSparkEligibility(sparkId: string): Promise<{
    distinctExplorerCount: number;
    promoted: boolean;
    state: string;
  }> {
    const { data: spark, error: spErr } = await supabase
      .from('sparks')
      .select('id, founder_id, startup_name, state')
      .eq('id', sparkId)
      .maybeSingle();

    if (spErr || !spark) {
      return { distinctExplorerCount: 0, promoted: false, state: 'UNKNOWN' };
    }

    const { data: rows, error: intErr } = await supabase
      .from('interactions')
      .select('id, explorer_id, state, explorer_profiles!inner(user_id)')
      .eq('spark_id', sparkId);

    if (intErr) {
      console.warn('[SparkSpotlightService] Failed counting interactions:', intErr);
      return { distinctExplorerCount: 0, promoted: false, state: spark.state };
    }

    const distinctSignalExplorers = new Set<string>();
    const distinctCompletedExplorers = new Set<string>();
    for (const r of rows || []) {
      const epUserId = (r.explorer_profiles as any)?.user_id;
      if (epUserId && epUserId === spark.founder_id) continue; // never count founder
      if (!r.explorer_id) continue;
      const eid = String(r.explorer_id);
      distinctSignalExplorers.add(eid);
      if (r.state === 'RATED' || r.state === 'COMPLETE') {
        distinctCompletedExplorers.add(eid);
      }
    }
    const distinctCount = distinctCompletedExplorers.size;

    // Count each Explorer only ONCE in sparks.interaction_count (never raw row count)
    await supabase
      .from('sparks')
      .update({ interaction_count: distinctSignalExplorers.size })
      .eq('id', sparkId);

    if (spark.state !== SPARK_STATES.SPARK || distinctCount < SPARK_SPOTLIGHT_THRESHOLD) {
      return {
        distinctExplorerCount: distinctCount,
        promoted: false,
        state: spark.state,
      };
    }

    // Atomic state transition guard so notification only fires once
    const { data: updated, error: updErr } = await supabase
      .from('sparks')
      .update({ state: SPARK_STATES.SPOTLIGHT_ELIGIBLE })
      .eq('id', sparkId)
      .eq('state', SPARK_STATES.SPARK)
      .select('id')
      .maybeSingle();

    if (updErr || !updated) {
      return {
        distinctExplorerCount: distinctCount,
        promoted: false,
        state: spark.state,
      };
    }

    // Notify founder via email/NotificationService
    try {
      const { data: ownerUser } = await supabase
        .from('users')
        .select('email')
        .eq('id', spark.founder_id)
        .maybeSingle();
      let email = ownerUser?.email || null;
      if (!email) {
        const { data: authUser } = await supabase.auth.admin.getUserById(spark.founder_id);
        email = authUser?.user?.email || null;
      }
      if (email) {
        await NotificationService.send({
          userId: spark.founder_id,
          recipientEmail: email,
          type: 'SPARK_SPOTLIGHT_ELIGIBLE',
          data: {
            sparkId,
            startupName: spark.startup_name || 'Your Spark',
            distinctExplorers: distinctCount,
          },
        });
      }
      await InAppNotificationService.notify({
        userId: spark.founder_id,
        kind: 'SPOTLIGHT_UNLOCKED',
        title: `${spark.startup_name || 'Your Spark'} unlocked Spotlight!`,
        body: '5 Explorers have reviewed your Spark. Create your Spotlight workspace.',
        link: `/spark/${sparkId}?manage=1`,
        dedupKey: `spotlight_unlocked_${sparkId}`,
      });
    } catch (notifyErr) {
      console.warn('[SparkSpotlightService] Notification failed (non-blocking):', notifyErr);
    }

    return {
      distinctExplorerCount: distinctCount,
      promoted: true,
      state: SPARK_STATES.SPOTLIGHT_ELIGIBLE,
    };
  }

  /**
   * Scans open Sparks (used by SpotlightPromotionJob).
   */
  public static async runPromotionScan(): Promise<{ evaluated: number; promoted: number }> {
    const { data: sparks, error } = await supabase
      .from('sparks')
      .select('id, startup_name, state, founder_id')
      .eq('state', SPARK_STATES.SPARK);

    if (error) {
      console.error('[SpotlightPromotionJob] Failed to query sparks:', error);
      return { evaluated: 0, promoted: 0 };
    }

    if (!sparks || sparks.length === 0) {
      return { evaluated: 0, promoted: 0 };
    }

    let promoted = 0;
    for (const spark of sparks) {
      const res = await this.evaluateSparkEligibility(spark.id);
      if (res.promoted) {
        console.log(
          `[SpotlightPromotionJob] Spark ${spark.id} (${spark.startup_name}) promoted to ${SPARK_STATES.SPOTLIGHT_ELIGIBLE} (distinct explorers: ${res.distinctExplorerCount})`
        );
        promoted++;
      }
    }

    return { evaluated: sparks.length, promoted };
  }

  /**
   * G3: Creates ONE Spotlight linked 1:1 to Spark and existing Project+Blog system.
   * Owner-only. Completely idempotent on repeated clicks.
   */
  public static async createSpotlightFromSpark(
    sparkId: string,
    actorUserId: string
  ): Promise<CreateSpotlightResult> {
    const { data: spark, error: spErr } = await supabase
      .from('sparks')
      .select(`
        id, founder_id, domain_id, startup_name, one_sentence_pitch,
        problem_solving, current_traction, biggest_unknown, state, interaction_count,
        domains (id, name, slug)
      `)
      .eq('id', sparkId)
      .maybeSingle();

    if (spErr || !spark) {
      throw new SparkSpotlightError(404, 'SPARK_NOT_FOUND', 'Spark not found');
    }

    if (spark.founder_id !== actorUserId) {
      throw new SparkSpotlightError(
        403,
        'FORBIDDEN',
        'Only the owner founder can create a Spotlight for this Spark'
      );
    }

    // Check existing linked spotlight first for idempotency
    const { data: existingSpot } = await supabase
      .from('spotlights')
      .select('*')
      .eq('spark_id', sparkId)
      .maybeSingle();

    if (existingSpot?.project_id) {
      const [{ data: existingProj }, { data: existingBlog }] = await Promise.all([
        supabase.from('projects').select('*').eq('id', existingSpot.project_id).maybeSingle(),
        supabase.from('blogs').select('id').eq('project_id', existingSpot.project_id).maybeSingle(),
      ]);
      if (existingProj) {
        if (spark.state !== SPARK_STATES.SPOTLIGHT) {
          await supabase
            .from('sparks')
            .update({ state: SPARK_STATES.SPOTLIGHT })
            .eq('id', sparkId);
        }
        return {
          alreadyExists: true,
          spotlight: existingSpot,
          project: existingProj,
          projectId: existingProj.id,
          blogId: existingBlog?.id || null,
        };
      }
    }

    if (spark.state !== SPARK_STATES.SPOTLIGHT_ELIGIBLE && spark.state !== SPARK_STATES.SPOTLIGHT) {
      // Re-evaluate once on demand in case threshold was just crossed
      const evalRes = await this.evaluateSparkEligibility(sparkId);
      if (
        evalRes.state !== SPARK_STATES.SPOTLIGHT_ELIGIBLE &&
        evalRes.state !== SPARK_STATES.SPOTLIGHT
      ) {
        throw new SparkSpotlightError(
          409,
          'NOT_ELIGIBLE',
          `Spark needs ${SPARK_SPOTLIGHT_THRESHOLD} completed reviews from different Explorers before creating a Spotlight (currently ${evalRes.distinctExplorerCount}).`
        );
      }
    }

    // Build Project + Blog copying all Spark details
    const domainName = (spark.domains as any)?.name || 'Technology';
    const title = (spark.startup_name || 'Startup Spotlight').trim();
    const cleanSlugBase = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'spotlight';
    const slug = `${cleanSlugBase}-${spark.id.slice(0, 8)}`;

    const validationAnswersObj = {
      startupName: title,
      problem_story: spark.problem_solving || spark.one_sentence_pitch,
      our_solution: spark.one_sentence_pitch,
      targetAudience: `${domainName} customers`,
      traction: spark.current_traction || '',
      biggestUnknown: spark.biggest_unknown || '',
    };
    const validationAnswersJson = JSON.stringify(validationAnswersObj);

    const projectId = randomUUID();
    const nowIso = new Date().toISOString();
    const { data: project, error: projErr } = await supabase
      .from('projects')
      .insert({
        id: projectId,
        owner_id: spark.founder_id,
        title,
        one_line_summary: spark.one_sentence_pitch,
        introduction: spark.problem_solving || spark.one_sentence_pitch,
        description: [
          spark.problem_solving ? `Problem: ${spark.problem_solving}` : null,
          spark.current_traction ? `Traction: ${spark.current_traction}` : null,
          spark.biggest_unknown ? `Key Question: ${spark.biggest_unknown}` : null,
        ]
          .filter(Boolean)
          .join('\n\n'),
        industry: domainName,
        startup_stage: 'IDEA',
        validation_answers: validationAnswersJson,
        onboarding_completed: false,
        status: 'draft',
        slug,
        deleted: false,
        timer_deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select()
      .single();

    if (projErr || !project) {
      throw new Error(`Failed creating project for Spotlight: ${projErr?.message}`);
    }

    // Create linked Blog so blog editor, knowledge base & preview work seamlessly
    const blogId = randomUUID();
    const customFields = mergeCustomFieldsWithAnswers([], validationAnswersObj, project);
    const blogContent = [
      `## Problem\n${spark.problem_solving || spark.one_sentence_pitch}`,
      `## Solution\n${spark.one_sentence_pitch}`,
      spark.current_traction ? `## Current Traction\n${spark.current_traction}` : null,
      spark.biggest_unknown ? `## Biggest Open Question\n${spark.biggest_unknown}` : null,
    ]
      .filter(Boolean)
      .join('\n\n');

    await supabase.from('blogs').insert({
      id: blogId,
      project_id: project.id,
      heading: title,
      introduction: spark.one_sentence_pitch,
      content: blogContent,
      custom_fields: JSON.stringify(customFields),
      created_at: nowIso,
      updated_at: nowIso,
    });

    // Upsert/insert ONE spotlight linked to both spark_id and project_id
    let spotlight: any = null;
    if (existingSpot) {
      const { data: updatedSpot, error: updSpotErr } = await supabase
        .from('spotlights')
        .update({
          project_id: project.id,
          elevator_pitch_text: spark.one_sentence_pitch,
          state: existingSpot.state || 'FREE_PERIOD',
        })
        .eq('id', existingSpot.id)
        .select()
        .single();
      if (updSpotErr || !updatedSpot) {
        await supabase.from('blogs').delete().eq('id', blogId);
        await supabase.from('projects').delete().eq('id', project.id);
        throw new Error(`Failed linking existing Spotlight: ${updSpotErr?.message}`);
      }
      spotlight = updatedSpot;
    } else {
      const { data: insertedSpot, error: insSpotErr } = await supabase
        .from('spotlights')
        .insert({
          id: randomUUID(),
          spark_id: spark.id,
          project_id: project.id,
          founder_id: spark.founder_id,
          domain_id: spark.domain_id,
          elevator_pitch_text: spark.one_sentence_pitch,
          state: 'FREE_PERIOD',
          free_period_ends_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        })
        .select()
        .single();

      if (insSpotErr) {
        // Race condition: another concurrent request created it first -> clean up and return winner
        await supabase.from('blogs').delete().eq('id', blogId);
        await supabase.from('projects').delete().eq('id', project.id);
        const { data: winner } = await supabase
          .from('spotlights')
          .select('*')
          .eq('spark_id', sparkId)
          .maybeSingle();
        if (winner?.project_id) {
          const { data: winProj } = await supabase
            .from('projects')
            .select('*')
            .eq('id', winner.project_id)
            .maybeSingle();
          const { data: winBlog } = await supabase
            .from('blogs')
            .select('id')
            .eq('project_id', winner.project_id)
            .maybeSingle();
          if (winProj) {
            return {
              alreadyExists: true,
              spotlight: winner,
              project: winProj,
              projectId: winProj.id,
              blogId: winBlog?.id || null,
            };
          }
        }
        throw new Error(`Failed creating Spotlight row: ${insSpotErr.message}`);
      }
      spotlight = insertedSpot;
    }

    await supabase
      .from('sparks')
      .update({ state: SPARK_STATES.SPOTLIGHT })
      .eq('id', spark.id);

    return {
      alreadyExists: false,
      spotlight,
      project,
      projectId: project.id,
      blogId,
    };
  }
}
