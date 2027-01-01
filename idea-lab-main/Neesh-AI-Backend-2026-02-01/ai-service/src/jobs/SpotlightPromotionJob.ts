/**
 * NEESH V19 SPOTLIGHT PROMOTION JOB
 * Reference: NEESH_V19_MASTER_PRD.md (Section AF, Section U)
 * 
 * Schedule: Every 30 minutes
 * Purpose: Scans open Sparks. If distinct non-founder Explorers with
 * completed/rated interactions >= 5, transitions the spark to 'SPOTLIGHT_ELIGIBLE'.
 */

import { SparkSpotlightService } from '../services/SparkSpotlightService';

export async function runSpotlightPromotionJob(): Promise<{ evaluated: number; promoted: number }> {
  console.log('[SpotlightPromotionJob] Scanning open sparks for Spotlight promotion (>= 5 distinct Explorers)...');

  try {
    const result = await SparkSpotlightService.runPromotionScan();
    console.log(`[SpotlightPromotionJob] Completed. Evaluated: ${result.evaluated}, Promoted: ${result.promoted}`);
    return result;
  } catch (err) {
    console.error('[SpotlightPromotionJob] Unhandled exception:', err);
    return { evaluated: 0, promoted: 0 };
  }
}
