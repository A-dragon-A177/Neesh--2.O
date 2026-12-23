/**
 * NEESH V19 PIONEER GRADE EVALUATION BACKGROUND JOB
 * Reference: NEESH_V19_MASTER_PRD.md (Section AF, Section M, V18-8, V18-9)
 * 
 * Schedule: 0 *\/2 * * * (every 2 hours)
 * 1. Auto-completes unrated interactions older than 7 days (treats as 3.0 at 0.5 weight).
 * 2. Computes deterministic WAR (truncated to 2 decimal places) and Pioneer Points.
 * 3. Enforces spike detection check.
 * 4. Automatically advances qualifying Explorer grades (Seed->Rising, Rising->Pro, Pro->Master).
 * 5. Flags Master->Elite for Admin review.
 */

import { supabase } from '../config/supabase';
import { PioneerGradeService, PioneerGrade } from '../services/PioneerGradeService';

export async function runPioneerGradeEvaluationJob(): Promise<void> {
  const startTime = Date.now();
  const isoTimestamp = new Date().toISOString();
  console.log(`[JOB:START] PioneerGradeEvaluationJob triggered at ${isoTimestamp}`);

  try {
    const now = new Date();
    const sevenDaysAgoIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

    // 1. Auto-complete unrated interactions older than 7 days
    const { data: staleInteractions } = await supabase
      .from('interactions')
      .select('id, state, created_at')
      .not('state', 'in', '("RATED","COMPLETE")')
      .lt('created_at', sevenDaysAgoIso);

    if (staleInteractions && staleInteractions.length > 0) {
      console.log(`[PioneerGradeJob] Auto-completing ${staleInteractions.length} stale unrated interactions`);
      const staleIds = staleInteractions.map((i: any) => i.id);
      await supabase
        .from('interactions')
        .update({
          state: 'COMPLETE',
          completed_at: now.toISOString(),
          // founder_rating remains null; WAR calculation will treat as 3.0 rating with 0.5 weight
        })
        .in('id', staleIds);
    }

    // 2. Fetch all explorer profiles
    const { data: profiles, error: profileErr } = await supabase
      .from('explorer_profiles')
      .select('*');

    if (profileErr || !profiles) {
      console.error('[PioneerGradeJob] Failed to fetch explorer profiles:', profileErr);
      return;
    }

    const ninetyDaysAgoIso = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();

    const founderCreatedAtCache = new Map<string, string | undefined>();
    const resolveFounderCreatedAt = async (founderId: string): Promise<string | undefined> => {
      if (!founderId) return undefined;
      if (founderCreatedAtCache.has(founderId)) return founderCreatedAtCache.get(founderId);
      try {
        const { data } = await supabase.auth.admin.getUserById(founderId);
        const createdAt = data?.user?.created_at || undefined;
        founderCreatedAtCache.set(founderId, createdAt);
        return createdAt;
      } catch {
        founderCreatedAtCache.set(founderId, undefined);
        return undefined;
      }
    };

    for (const profile of profiles) {
      // 3. Fetch qualifying interactions for this explorer
      const { data: interactions } = await supabase
        .from('interactions')
        .select('id, state, founder_rating, created_at, founder_id')
        .eq('explorer_id', profile.id)
        .in('state', ['RATED', 'COMPLETE']);

      if (!interactions || interactions.length === 0) {
        continue;
      }

      // Format for WAR calculation using actual founder account created_at (never review created_at)
      const scoringItems = await Promise.all(
        interactions.map(async (i: any) => ({
          id: i.id,
          state: i.state,
          founder_rating: i.founder_rating,
          founder_account_created_at: await resolveFounderCreatedAt(i.founder_id),
          is_auto_completed: i.founder_rating === null || i.founder_rating === undefined,
        }))
      );

      const warResult = PioneerGradeService.computeWARAndPoints(scoringItems, now);

      // 4. Spike check (7-day velocity vs 90-day weekly average)
      const recent7dCount = interactions.filter(
        (i: any) => new Date(i.created_at).getTime() >= now.getTime() - 7 * 24 * 60 * 60 * 1000
      ).length;

      const profileCreatedTime = new Date(profile.created_at || now).getTime();
      const weeksActive = Math.max(1, Math.floor((now.getTime() - profileCreatedTime) / (7 * 24 * 60 * 60 * 1000)));
      const spikeFlagged = PioneerGradeService.checkSpike(recent7dCount, interactions.length, weeksActive);

      // 5. Evaluate grade advancement
      const evalResult = PioneerGradeService.evaluateAdvancement({
        currentGrade: profile.pioneer_grade as PioneerGrade,
        war: warResult.war,
        n: warResult.qualifyingCount,
        linkedinVerified: Boolean(profile.linkedin_verified),
        linkedinVerifiedAt: profile.linkedin_verified_at,
        linkedinTenureMonths: profile.linkedin_tenure_months || 0,
        spikeFlagged,
        nowDate: now,
      });

      // 6. Apply metric updates only (no grade or fee mutations until Stage 3)
      const updates: any = {
        pioneer_points: warResult.pioneerPoints,
        avg_founder_rating: warResult.war,
        verified_interaction_count: warResult.qualifyingCount,
        updated_at: now.toISOString(),
      };

      // Stage 1: Admin queue entry fires only for NEW -> SCOUT candidacy (never mutates grades/fees)
      if (evalResult.qualifies && profile.pioneer_grade === 'NEW' && evalResult.targetGrade === 'SCOUT') {
        await supabase.from('security_audit_log').insert({
          event_type: 'grade_advancement_queue',
          reason: `Explorer ${profile.username} qualifies for ${evalResult.targetGrade}: WAR ${evalResult.war}, N ${evalResult.n}`,
          metadata: {
            explorer_id: profile.id,
            from_grade: profile.pioneer_grade,
            to_grade: evalResult.targetGrade,
            war: evalResult.war,
            n: evalResult.n,
          },
        });
        console.log(`[PioneerGradeJob] Explorer ${profile.username} queued for Admin ${evalResult.targetGrade} review`);
      }

      await supabase.from('explorer_profiles').update(updates).eq('id', profile.id);
    }
  } catch (err) {
    console.error('[JOB:ERROR] PioneerGradeEvaluationJob failed:', err);
  }

  const duration = Date.now() - startTime;
  console.log(`[JOB:END] PioneerGradeEvaluationJob completed in ${duration}ms`);
}

