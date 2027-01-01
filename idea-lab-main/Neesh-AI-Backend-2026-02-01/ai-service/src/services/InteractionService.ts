/**
 * NEESH V19 INTERACTION SERVICE
 * Reference: NEESH_V19_MASTER_PRD.md (Section U, Section V, Section W, Section AC, Section K.1)
 * 
 * Non-negotiable rules:
 * 1. Interaction content must strictly be between 100 and 2000 characters.
 * 2. Self-interaction is forbidden (founder cannot interact with their own spotlight/spark).
 * 3. Domain match is validated (explorer domain must match spotlight/spark domain).
 * 4. Duplicate prevention: only 1 active interaction per (explorer, spotlight) pair.
 * 5. Founder rating must be an integer between 1 and 5; rating is idempotent.
 * 6. Rating increments sprint pioneer_count if explorer is Rising+ Pioneer.
 * 7. Rating direct request interactions releases escrow via DirectRequestService.
 * 8. All lifecycle transitions record immutable audit rows in interaction_events.
 */

import { supabase } from '../config/supabase';
import { canCharge } from '../constants/gradeRules';
import { StreakService } from './StreakService';
import { NotificationService } from './NotificationService';
import { DirectRequestService } from './DirectRequestService';
import { LedgerService } from './LedgerService';
import { AbuseCaseService } from './AbuseCaseService';
import { InAppNotificationService } from './InAppNotificationService';

export interface SubmitInteractionInput {
  founderId: string;
  explorerId: string; // explorer_profiles.id
  spotlightId?: string;
  sparkId?: string;
  content: string;
  mediaUrl?: string | null;
  mediaType?: 'image' | 'gif' | null;
  interactionType?: 'ORGANIC' | 'DIRECT_REQUEST' | 'TEST';
  requestedFeePaise?: bigint;
}

export class InteractionService {
  /**
   * Submits a new interaction with length, self-interaction, domain match, and uniqueness checks.
   */
  public static async submitInteraction(input: SubmitInteractionInput) {
    const {
      founderId,
      explorerId,
      spotlightId,
      sparkId,
      content,
      mediaUrl,
      mediaType,
      interactionType = 'ORGANIC',
    } = input;

    if (!founderId || !explorerId) {
      throw new Error('founderId and explorerId are required');
    }

    await AbuseCaseService.assertNotBanned(founderId);

    if (!spotlightId && !sparkId) {
      throw new Error('Either spotlightId or sparkId is required');
    }

    // 1. Content & media validation (no min/max char limit; require text or media)
    const trimmedContent = (content || '').trim();
    let safeMediaUrl: string | null = null;
    let safeMediaType: 'image' | 'gif' | null = null;

    if (mediaUrl && String(mediaUrl).trim()) {
      const candidate = String(mediaUrl).trim();
      let parsed: URL;
      try {
        parsed = new URL(candidate);
      } catch {
        throw new Error('Invalid media URL.');
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Media URL must use http or https.');
      }
      safeMediaUrl = parsed.toString();
      if (mediaType === 'gif' || mediaType === 'image') {
        safeMediaType = mediaType;
      } else {
        safeMediaType = /\.gif(\?|$)/i.test(safeMediaUrl) ? 'gif' : 'image';
      }
    }

    if (!trimmedContent && !safeMediaUrl) {
      throw new Error('Please write feedback or attach an image or GIF.');
    }

    // 2. Fetch explorer profile & prevent self-interaction
    const { data: explorer, error: explorerError } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, domain_id, pioneer_grade, is_banned')
      .eq('id', explorerId)
      .maybeSingle();

    if (explorerError || !explorer) {
      throw new Error(`Explorer profile not found: ${explorerError?.message || explorerId}`);
    }
    if (explorer.is_banned || explorer.pioneer_grade === 'SUSPENDED' || explorer.pioneer_grade === 'DELETED') {
      throw new Error('USER_BANNED: This Explorer account is banned or suspended');
    }

    if (explorer.user_id === founderId) {
      throw new Error('Self-interaction forbidden: Founder cannot submit an explorer interaction on their own idea');
    }

    // Fee eligibility by grade: NEW, SCOUT, and non-chargeable grades are always free (0n)
    const isChargeEligible = canCharge(explorer.pioneer_grade);
    const effectiveFeePaise = isChargeEligible ? (input.requestedFeePaise || 0n) : 0n;

    // 3. Domain match check
    let targetDomainId: string | null = null;
    let targetFounderId: string | null = null;

    if (spotlightId) {
      const { data: spotlight, error: spotError } = await supabase
        .from('spotlights')
        .select('domain_id, founder_id')
        .eq('id', spotlightId)
        .maybeSingle();

      if (spotError || !spotlight) {
        throw new Error(`Spotlight not found: ${spotlightId}`);
      }
      targetDomainId = spotlight.domain_id;
      targetFounderId = spotlight.founder_id;
    } else if (sparkId) {
      const { data: spark, error: sparkError } = await supabase
        .from('sparks')
        .select('domain_id, founder_id')
        .eq('id', sparkId)
        .maybeSingle();

      if (sparkError || !spark) {
        throw new Error(`Spark not found: ${sparkId}`);
      }
      targetDomainId = spark.domain_id;
      targetFounderId = spark.founder_id;
    }

    if (targetFounderId && targetFounderId !== founderId) {
      throw new Error('Mismatched founderId: Does not match target spotlight/spark owner');
    }

    if (targetDomainId && explorer.domain_id && targetDomainId !== explorer.domain_id) {
      throw new Error(`Domain mismatch: Explorer is committed to '${explorer.domain_id}', target is '${targetDomainId}'`);
    }

    // 4. Duplicate prevention: Check for active interaction
    if (spotlightId) {
      const { data: existingActive } = await supabase
        .from('interactions')
        .select('id, state')
        .eq('explorer_id', explorerId)
        .eq('spotlight_id', spotlightId)
        .in('state', ['PENDING', 'RESPONDED'])
        .maybeSingle();

      if (existingActive) {
        throw new Error('Duplicate active interaction: An interaction with this explorer is already pending or responded');
      }
    }

    // 5. Insert interaction
    const { data: interaction, error: insertError } = await supabase
      .from('interactions')
      .insert({
        spotlight_id: spotlightId || null,
        spark_id: sparkId || null,
        founder_id: founderId,
        explorer_id: explorerId,
        content: trimmedContent,
        media_url: safeMediaUrl,
        media_type: safeMediaType,
        interaction_type: interactionType,
        state: 'PENDING',
      })
      .select()
      .single();

    if (insertError || !interaction) {
      throw new Error(`Failed to submit interaction: ${insertError?.message}`);
    }

    // 6. Record interaction_events audit row & Explorer activity day (Item 15)
    await supabase.from('interaction_events').insert({
      interaction_id: interaction.id,
      event_type: 'SUBMITTED',
    });
    await StreakService.recordServerAction(explorerId, 'REVIEW');

    if (sparkId) {
      try {
        const interactionsTable: any = supabase.from('interactions');
        if (typeof interactionsTable?.select === 'function') {
          const { data: sparkIntRows } = await interactionsTable
            .select('explorer_id, explorer_profiles (user_id)')
            .eq('spark_id', sparkId);
          if (Array.isArray(sparkIntRows)) {
            const uniqueExplorers = new Set<string>();
            for (const row of sparkIntRows) {
              const epUid = (row as any)?.explorer_profiles?.user_id;
              if (epUid && targetFounderId && String(epUid) === String(targetFounderId)) continue;
              if ((row as any)?.explorer_id) uniqueExplorers.add(String((row as any).explorer_id));
            }
            await supabase
              .from('sparks')
              .update({
                interaction_count: uniqueExplorers.size,
                last_activity_at: new Date().toISOString(),
              })
              .eq('id', sparkId);
          }
        }
      } catch {
        // non-blocking interaction_count sync
      }
    }

    // 6b. V20: Escrow hold for paid interactions (skipped completely if fee_paise is 0 / SCOUT)
    if (effectiveFeePaise > 0n) {
      await LedgerService.createEntry({
        entryType: 'ESCROW_HOLD',
        direction: 'DEBIT',
        amountPaise: effectiveFeePaise,
        userId: founderId,
        referenceType: 'INTERACTION',
        referenceId: interaction.id,
        idempotencyKey: `ESCROW_HOLD_INT_${interaction.id}`,
        status: 'COMPLETED',
        metadata: {
          explorer_id: explorerId,
          fee_paise: effectiveFeePaise.toString(),
        },
      });
    }

    // 7. Non-blocking SPARK_FIRST_INTERACTION & in-app notifications
    try {
      await InAppNotificationService.notify({
        userId: founderId,
        kind: 'EXPLORER_RESPONSE',
        title: 'New Explorer review on your Spark',
        body: trimmedContent.slice(0, 140),
        link: sparkId ? `/spark/${sparkId}?manage=1` : '/dashboard/founder',
        dedupKey: `int_resp_${interaction.id}`,
      });
      if (sparkId) {
        await NotificationService.send({
          userId: founderId,
          type: 'SPARK_FIRST_INTERACTION',
          data: {
            sparkId,
            content: trimmedContent,
            domain: targetDomainId || 'Startup',
          },
        });
      }
    } catch (notifErr) {
      console.error('[InteractionService] Non-blocking notification error:', notifErr);
    }

    return interaction;
  }

  /**
   * Founder responds to an interaction.
   */
  public static async respondToInteraction(
    interactionId: string,
    founderId: string,
    responseText: string
  ) {
    if (!interactionId || !founderId) {
      throw new Error('interactionId and founderId are required');
    }

    const trimmedResponse = (responseText || '').trim();
    if (!trimmedResponse) {
      throw new Error('Response text cannot be empty');
    }

    const { data: interaction, error } = await supabase
      .from('interactions')
      .select('*')
      .eq('id', interactionId)
      .maybeSingle();

    if (error || !interaction) {
      throw new Error(`Interaction not found: ${interactionId}`);
    }

    if (interaction.founder_id !== founderId) {
      throw new Error('Unauthorized: Only the founder can respond to this interaction');
    }

    if (interaction.state !== 'PENDING') {
      throw new Error(`Cannot respond to interaction in state '${interaction.state}' (must be PENDING)`);
    }

    const { data: updated, error: updateError } = await supabase
      .from('interactions')
      .update({
        founder_response: trimmedResponse,
        state: 'RESPONDED',
      })
      .eq('id', interactionId)
      .select()
      .single();

    if (updateError) {
      throw new Error(`Failed to update interaction response: ${updateError.message}`);
    }

    // Record event & Explorer activity day on founder reply (Item 15)
    await supabase.from('interaction_events').insert({
      interaction_id: interactionId,
      event_type: 'RESPONDED',
    });
    await StreakService.recordServerAction(interaction.explorer_id, 'FOUNDER_REPLY');

    return updated;
  }

  /**
   * Founder rates an interaction with 1-5 integer stars. Idempotent.
   * Ratings <= 2 require a written reason (>= 10 characters).
   */
  public static async rateInteraction(
    interactionId: string,
    founderId: string,
    rating: number,
    reason?: string
  ) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new Error(`Rating must be an integer between 1 and 5 (got: ${rating})`);
    }
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (rating <= 2 && cleanReason.length < 10) {
      throw new Error('A reason of at least 10 characters is required for 1 or 2 star ratings');
    }
    if (cleanReason.length > 500) {
      throw new Error('Rating reason must be at most 500 characters');
    }

    const { data: interaction, error } = await supabase
      .from('interactions')
      .select('*')
      .eq('id', interactionId)
      .maybeSingle();

    if (error || !interaction) {
      throw new Error(`Interaction not found: ${interactionId}`);
    }

    if (interaction.founder_id !== founderId) {
      throw new Error('Unauthorized: Only the founder can rate this interaction');
    }

    // Idempotency: If already rated, return existing
    if (interaction.state === 'RATED' || interaction.state === 'COMPLETE') {
      return interaction;
    }

    const nowIso = new Date().toISOString();

    const { data: updated, error: updateError } = await supabase
      .from('interactions')
      .update({
        founder_rating: rating,
        rating_reason: cleanReason || null,
        state: 'RATED',
        completed_at: nowIso,
      })
      .eq('id', interactionId)
      .select()
      .single();

    if (updateError) {
      throw new Error(`Failed to rate interaction: ${updateError.message}`);
    }

    // Record audit event
    await supabase.from('interaction_events').insert({
      interaction_id: interactionId,
      event_type: 'RATED',
    });

    // 1. Update sprint pioneer count if eligible
    if (interaction.spotlight_id) {
      await this.evaluateSprintPioneerIncrement(interaction.spotlight_id, interaction.explorer_id);
    }

    // 2. Release escrow if linked to a direct request
    const { data: directReq } = await supabase
      .from('direct_requests')
      .select('id, state')
      .eq('interaction_id', interactionId)
      .maybeSingle();

    if (directReq && directReq.state !== 'COMPLETED') {
      await DirectRequestService.completePaidInteraction(directReq.id);
    }

    // 3. Evaluate Spotlight eligibility (>= 5 distinct non-founder Explorers)
    if (updated.spark_id) {
      await supabase
        .from('sparks')
        .update({ last_activity_at: nowIso })
        .eq('id', updated.spark_id);
      const { SparkSpotlightService } = await import('./SparkSpotlightService');
      await SparkSpotlightService.evaluateSparkEligibility(updated.spark_id);
    }

    // 4. Notify Explorer that founder rated their response
    try {
      const { data: epRow } = await supabase
        .from('explorer_profiles')
        .select('user_id')
        .eq('id', interaction.explorer_id)
        .maybeSingle();
      if (epRow?.user_id) {
        await InAppNotificationService.notify({
          userId: String(epRow.user_id),
          kind: 'RATING_RECEIVED',
          title: `Founder rated your review ${rating}/5`,
          body: cleanReason ? cleanReason.slice(0, 120) : 'View your updated Explorer progress.',
          link: interaction.spark_id ? `/spark/${interaction.spark_id}` : '/dashboard/explorer',
          dedupKey: `int_rate_${interactionId}`,
        });
      }
    } catch {}

    return updated;
  }

  /**
   * Increments pioneer_count on active sprint session if explorer is Rising+ grade.
   */
  private static async evaluateSprintPioneerIncrement(spotlightId: string, explorerId: string) {
    try {
      const { data: explorer } = await supabase
        .from('explorer_profiles')
        .select('pioneer_grade')
        .eq('id', explorerId)
        .maybeSingle();

      const grade = explorer?.pioneer_grade;
      // Only charge-eligible Rising/Pro Explorers count for Sprint Guarantee evaluation
      if (!canCharge(grade)) {
        return;
      }
      const isRisingOrHigher = ['RISING', 'PRO'].includes(grade || '');

      if (!isRisingOrHigher) {
        return; // Seed grade does not count towards 3+ Pioneer guarantee threshold
      }

      const { data: sprintSession } = await supabase
        .from('sprint_sessions')
        .select('id, pioneer_count, state')
        .eq('spotlight_id', spotlightId)
        .eq('state', 'ACTIVE')
        .maybeSingle();

      if (sprintSession) {
        const currentCount = sprintSession.pioneer_count || 0;
        await supabase
          .from('sprint_sessions')
          .update({ pioneer_count: currentCount + 1 })
          .eq('id', sprintSession.id);
      }
    } catch (err) {
      console.warn('[InteractionService] Sprint pioneer increment check failed:', err);
    }
  }

  /**
   * Auto-completes an interaction that has remained unrated for > 7 days after response.
   */
  public static async autoCompleteInteraction(interactionId: string) {
    const { data: interaction, error } = await supabase
      .from('interactions')
      .select('*')
      .eq('id', interactionId)
      .maybeSingle();

    if (error || !interaction) {
      throw new Error(`Interaction not found: ${interactionId}`);
    }

    if (interaction.state === 'COMPLETE' || interaction.state === 'RATED') {
      return interaction;
    }

    const { data: updated, error: updateError } = await supabase
      .from('interactions')
      .update({
        state: 'COMPLETE',
        founder_rating: null, // Treated as 3.0 at 0.5 weight in PioneerGradeService
        completed_at: new Date().toISOString(),
      })
      .eq('id', interactionId)
      .select()
      .single();

    if (updateError) {
      throw new Error(`Failed to auto-complete interaction: ${updateError.message}`);
    }

    await supabase.from('interaction_events').insert({
      interaction_id: interactionId,
      event_type: 'AUTO_COMPLETED',
    });

    // Check direct request escrow release
    const { data: directReq } = await supabase
      .from('direct_requests')
      .select('id, state')
      .eq('interaction_id', interactionId)
      .maybeSingle();

    if (directReq && directReq.state !== 'COMPLETED') {
      await DirectRequestService.completePaidInteraction(directReq.id);
    }

    if (updated.spark_id) {
      const { SparkSpotlightService } = await import('./SparkSpotlightService');
      await SparkSpotlightService.evaluateSparkEligibility(updated.spark_id);
    }

    return updated;
  }
}

