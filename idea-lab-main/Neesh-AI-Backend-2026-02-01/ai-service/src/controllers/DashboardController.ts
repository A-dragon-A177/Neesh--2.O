/**
 * NEESH V19 DASHBOARD & WALLET CONTROLLER
 * Reference: NEESH_V19_MASTER_PRD.md (Phase 5, Task 5, 6, 7)
 * 
 * Endpoints:
 * - GET /api/dashboard/founder: Sparks, active Sprints, balance, guarantee claim status
 * - GET /api/dashboard/explorer: Pioneer grade, points, active interactions, requests, earnings
 * - GET /api/wallet: Ledger balance and reverse-chronological transaction entries with human-readable descriptions
 */

import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { LedgerService } from '../services/LedgerService';
import { LocalV19Store } from '../services/LocalV19Store';
import { isLocalStoreEnabled } from '../config/featureFlags';
import { GRADE_LADDER, GRADE_ORDER, type ExplorerGrade } from '../constants/gradeRules';

export class DashboardController {
  /**
   * Helper: formats entry reasons into user-friendly strings.
   */
  public static formatHumanReadableReason(entry: any): string {
    const type = entry.entry_type || entry.reason || '';
    const domain = entry.metadata?.domain || entry.metadata?.spotlight_domain || 'Platform';

    switch (type) {
      case 'SPRINT_DAY_PURCHASE':
      case 'SPRINT_PURCHASE':
        return `Sprint — ${domain}`;
      case 'INTERACTION_FEE_CREDIT':
        return `Interaction fee — ${domain}`;
      case 'GUARANTEE_CREDIT':
      case 'GUARANTEE_REFUND':
        return `Sprint guarantee credit`;
      case 'EARNINGS_BASELINE_CREDIT':
        return `Founding Explorer baseline credit`;
      case 'ESCROW_HOLD':
        return `Escrow hold — ${domain} Direct Request`;
      case 'ESCROW_RETURN':
        return `Escrow refund — ${domain} Direct Request`;
      case 'ESCROW_RELEASE':
        return `Escrow released — ${domain} Direct Request`;
      case 'COMMISSION_CREDIT':
        return `Platform service commission`;
      case 'COMMISSION_WAIVED':
        return `Founding Explorer 0% commission waiver`;
      default:
        return entry.metadata?.description || type.replace(/_/g, ' ').toLowerCase();
    }
  }

  /**
   * GET /api/dashboard/founder
   */
  public static async getFounderDashboard(req: Request, res: Response): Promise<void> {
    try {
      const founderId = (req as any).user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      // 1. Fetch Sparks (Supabase + LocalV19Store merged)
      const { data: rawSparks } = await supabase
        .from('sparks')
        .select('id, startup_name, one_sentence_pitch, state, interaction_count, domain_id, domains (name, slug)')
        .eq('founder_id', founderId)
        .order('created_at', { ascending: false });

      const sparks = (rawSparks || []).map((s) => ({
        id: s.id,
        title: s.startup_name,
        pitch: s.one_sentence_pitch,
        state: s.state,
        interactionCount: s.interaction_count || 0,
        domain: (s.domains as any)?.name || 'General',
        domainSlug: (s.domains as any)?.slug || 'general',
      }));

      const seenSparkIds = new Set(sparks.map((s) => s.id));
      if (isLocalStoreEnabled()) {
        for (const ls of LocalV19Store.listSparks({ founderId })) {
          if (!seenSparkIds.has(ls.id)) {
            sparks.push({
              id: ls.id,
              title: ls.startup_name || ls.title,
              pitch: ls.one_sentence_pitch,
              state: ls.state,
              interactionCount: ls.interaction_count || 0,
              domain: ls.domain,
              domainSlug: ls.domain_slug,
            });
          }
        }
      }

      // 2. Fetch Active Sprints (Supabase + LocalV19Store merged)
      const { data: rawSprints } = await supabase
        .from('sprint_sessions')
        .select('*')
        .eq('founder_id', founderId)
        .order('created_at', { ascending: false });

      const mergedRawSprints = [...(rawSprints || [])];
      const seenSprintIds = new Set(mergedRawSprints.map((s) => s.id));
      if (isLocalStoreEnabled()) {
        for (const ls of LocalV19Store.listFounderSprints(founderId)) {
          if (!seenSprintIds.has(ls.id)) {
            mergedRawSprints.push(ls);
          }
        }
      }

      const now = Date.now();
      const activeSprints = mergedRawSprints.map((sp) => {
        const endsAt = sp.ends_at ? new Date(sp.ends_at).getTime() : now + 7 * 24 * 60 * 60 * 1000;
        const daysRemaining = Math.max(0, Math.ceil((endsAt - now) / (24 * 60 * 60 * 1000)));

        return {
          id: sp.id,
          state: sp.state,
          daysPurchased: sp.days_purchased,
          daysRemaining,
          pioneerInteractionCount: sp.pioneer_count || 0,
          guaranteeEligible: sp.guarantee_eligible ?? (sp.days_purchased >= 7),
          claimWindowClosesAt: sp.claim_window_closes_at,
          ineligibilityReason: sp.ineligibility_reason,
        };
      });

      // 3. Compute Account Balance from Ledger
      let accountBalancePaise = 0n;
      try {
        accountBalancePaise = await LedgerService.getAccountBalance(founderId);
      } catch (e) {
        accountBalancePaise = 0n;
      }

      res.status(200).json({
        sparks,
        activeSprints,
        accountBalance: Number(accountBalancePaise) / 100,
        accountBalancePaise: accountBalancePaise.toString(),
        pendingSprintCost: 0,
      });
    } catch (err: any) {
      console.error('[DashboardController] getFounderDashboard error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/dashboard/explorer
   */
  public static async getExplorerDashboard(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      // 1. Fetch Explorer Profile
      const { data: profile } = await supabase
        .from('explorer_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      const explorerId = profile?.id || null;
      const pioneerGrade = String(profile?.pioneer_grade || 'NEW').toUpperCase();
      const points = Number(profile?.pioneer_points || 0);

      // Item 30: Honest v3 grade progress computation (fixes NEW 0-activity showing 100% Complete)
      const currentIdx = GRADE_ORDER.indexOf(pioneerGrade as ExplorerGrade);
      const nextGrade: ExplorerGrade | null =
        currentIdx >= 0 && currentIdx < GRADE_ORDER.length - 1
          ? GRADE_ORDER[currentIdx + 1]
          : null;
      const targetBar = nextGrade ? GRADE_LADDER[nextGrade] : null;
      const currentBar = GRADE_LADDER[(currentIdx >= 0 ? pioneerGrade : 'NEW') as ExplorerGrade];

      const signaturesCount = Number(profile?.assists_count || 0);
      const huddlesCount = Number(profile?.huddles_count || 0);
      const ratingVal = Number(profile?.avg_founder_rating || 0);
      const createdMs = profile?.created_at ? new Date(profile.created_at).getTime() : Date.now();
      const daysOnNeesh = Math.max(0, Math.floor((Date.now() - createdMs) / (24 * 60 * 60 * 1000)));
      const streakDays = Number(profile?.current_streak || 0);
      const missedWeekdays = Number(profile?.missed_weekdays_30d || 0);
      const missesLeft = Math.max(0, 5 - missedWeekdays);

      let paidHuddlesCount = 0;
      let uncountedSignatures = 0;
      let underReview = false;
      let warningBanner: {
        active: boolean;
        currentRating: number | null;
        requiredRating: number | null;
        reviewDate: string | null;
        recentFeedback: string[];
      } = {
        active: false,
        currentRating: null,
        requiredRating: currentBar?.demotionLine ?? null,
        reviewDate: null,
        recentFeedback: [],
      };

      if (explorerId) {
        try {
          const [paidRes, pendingQueueRes, warnRes, lowNotesRes, uncountedRes] = await Promise.all([
            supabase
              .from('direct_requests')
              .select('id', { count: 'exact', head: true })
              .eq('explorer_id', explorerId)
              .eq('kind', 'HUDDLE')
              .eq('state', 'COMPLETED')
              .eq('is_free', false),
            supabase
              .from('grade_review_queue')
              .select('id')
              .eq('explorer_id', explorerId)
              .eq('status', 'PENDING')
              .limit(1)
              .maybeSingle(),
            supabase
              .from('demotion_warnings')
              .select('current_rating, required_rating, review_date, status')
              .eq('explorer_id', explorerId)
              .eq('status', 'ACTIVE')
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
            supabase
              .from('interactions')
              .select('low_rating_reason, founder_rating')
              .eq('explorer_id', explorerId)
              .lte('founder_rating', 2)
              .not('low_rating_reason', 'is', null)
              .order('created_at', { ascending: false })
              .limit(3),
            supabase
              .from('interactions')
              .select('id', { count: 'exact', head: true })
              .eq('explorer_id', explorerId)
              .eq('counts_toward_record', false),
          ]);
          paidHuddlesCount = paidRes.count || 0;
          underReview = Boolean(pendingQueueRes.data);
          uncountedSignatures = uncountedRes.count || 0;

          if (warnRes.data) {
            warningBanner = {
              active: true,
              currentRating: warnRes.data.current_rating !== null ? Number(warnRes.data.current_rating) : ratingVal,
              requiredRating: warnRes.data.required_rating !== null ? Number(warnRes.data.required_rating) : (currentBar?.demotionLine ?? null),
              reviewDate: warnRes.data.review_date || null,
              recentFeedback: (lowNotesRes.data || [])
                .map((r: any) => String(r.low_rating_reason || '').trim())
                .filter(Boolean),
            };
          }
        } catch {
          // safe fallback if optional warning rows absent
        }
      }

      const missingParts: string[] = [];
      let ratioParts: number[] = [];

      if (targetBar) {
        const sigReq = Math.max(1, targetBar.founders);
        const hudReq = Math.max(1, targetBar.huddles);
        const dayReq = Math.max(1, targetBar.days);
        const strReq = Math.max(1, targetBar.streak);
        ratioParts = [
          Math.min(1, signaturesCount / sigReq),
          Math.min(1, huddlesCount / hudReq),
          Math.min(1, daysOnNeesh / dayReq),
          Math.min(1, streakDays / strReq),
        ];
        if (targetBar.paidHuddles > 0) {
          ratioParts.push(Math.min(1, paidHuddlesCount / targetBar.paidHuddles));
        }

        if (signaturesCount < targetBar.founders) {
          missingParts.push(`${targetBar.founders - signaturesCount} more Signatures`);
        }
        if (huddlesCount < targetBar.huddles) {
          missingParts.push(`${targetBar.huddles - huddlesCount} more Huddles`);
        }
        if (targetBar.paidHuddles > 0 && paidHuddlesCount < targetBar.paidHuddles) {
          missingParts.push(`${targetBar.paidHuddles - paidHuddlesCount} more paid Huddles`);
        }
        if (targetBar.minRating !== null && ratingVal < targetBar.minRating) {
          missingParts.push(`rating ${targetBar.minRating.toFixed(2)}+`);
        }
        if (daysOnNeesh < targetBar.days) {
          missingParts.push(`${targetBar.days - daysOnNeesh} more days on Neesh`);
        }
        if (streakDays < targetBar.streak) {
          missingParts.push(`${targetBar.streak - streakDays} more streak days`);
        }
      }

      const gradeProgressPercent = targetBar
        ? Math.min(100, Math.round((ratioParts.reduce((a, b) => a + b, 0) / Math.max(1, ratioParts.length)) * 100))
        : (['PRO', 'MASTER', 'ELITE'].includes(pioneerGrade) ? 100 : 0);

      const nextMissingLine = underReview
        ? `Under review for ${targetBar?.label || 'promotion'}`
        : !targetBar
        ? `You are at ${currentBar?.label || pioneerGrade}. Keep helping founders to maintain your standing.`
        : missingParts.length === 0
        ? `All bars met for ${targetBar.label} — under review`
        : `Need ${missingParts.slice(0, 2).join(' and ')} for ${targetBar.label}`;

      const gradeProgress = {
        currentGrade: pioneerGrade,
        nextGrade,
        nextGradeLabel: targetBar?.label || null,
        progressPercent: gradeProgressPercent,
        nextMissingLine,
        underReview: underReview || (Boolean(targetBar) && missingParts.length === 0),
        uncountedSignatures,
        metrics: {
          signatures: signaturesCount,
          signaturesRequired: targetBar?.founders ?? currentBar.founders,
          huddles: huddlesCount,
          huddlesRequired: targetBar?.huddles ?? currentBar.huddles,
          paidHuddles: paidHuddlesCount,
          paidHuddlesRequired: targetBar?.paidHuddles ?? currentBar.paidHuddles,
          rating: ratingVal,
          ratingRequired: targetBar?.minRating ?? null,
          daysOnNeesh,
          daysRequired: targetBar?.days ?? currentBar.days,
          streakDays,
          streakRequired: targetBar?.streak ?? currentBar.streak,
          missesLeft,
        },
      };

      // 2. Fetch Active Interactions (Supabase + LocalV19Store merged)
      const { data: rawInteractions } = explorerId
        ? await supabase
            .from('interactions')
            .select('id, state, content, founder_rating, created_at, spotlights (domain)')
            .eq('explorer_id', explorerId)
            .order('created_at', { ascending: false })
            .limit(10)
        : { data: [] as any[] };

      const activeInteractions = (rawInteractions || []).map((i) => ({
        id: i.id,
        state: i.state,
        sparkDomain: (i.spotlights as any)?.domain || 'SaaS',
        founderRating: null,
        fee_paise: '50000',
      }));

      const fallbackExpId = 'exp-' + String(userId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
      const localInteractions = isLocalStoreEnabled()
        ? [
            ...LocalV19Store.listExplorerInteractions(explorerId),
            ...(fallbackExpId !== explorerId ? LocalV19Store.listExplorerInteractions(fallbackExpId) : []),
          ]
        : [];
      const seenInteractionIds = new Set(activeInteractions.map((i) => i.id));
      for (const li of localInteractions) {
        if (seenInteractionIds.has(li.id)) continue;
        seenInteractionIds.add(li.id);
        activeInteractions.push({
          id: li.id,
          state: li.state,
          sparkDomain: 'Spark Review',
          founderRating: null,
          fee_paise: '0',
        });
      }

      // 3. Fetch Pending Direct Requests
      const { data: rawRequests } = explorerId
        ? await supabase
            .from('direct_requests')
            .select('id, fee_paise, expires_at, state')
            .eq('explorer_id', explorerId)
            .eq('state', 'PENDING')
        : { data: [] as any[] };

      const pendingDirectRequests = (rawRequests || []).map((r) => ({
        id: r.id,
        fee_paise: r.fee_paise,
        expiresAt: r.expires_at,
      }));

      // 4. Founding Explorer Status
      const { data: founding } = explorerId
        ? await supabase
            .from('founding_explorer_registrations')
            .select('id, enrollment_number, commission_free_until')
            .eq('explorer_id', explorerId)
            .maybeSingle()
        : { data: null };

      const isFoundingExplorer = Boolean(founding);
      const commissionFreeUntil = founding?.commission_free_until || null;

      // 5. Total Earnings from Ledger
      let totalEarningsPaise = 0n;
      try {
        const { data: credits } = await supabase
          .from('ledger_entries')
          .select('amount_paise')
          .eq('user_id', userId)
          .eq('entry_type', 'INTERACTION_FEE_CREDIT')
          .eq('status', 'COMPLETED');

        if (credits) {
          for (const c of credits) {
            totalEarningsPaise += BigInt(c.amount_paise);
          }
        }
      } catch (e) {}

      // 6. Accepted Spotlight access grants (H7) for this signed-in Explorer
      let acceptedAccessGrants: Array<{
        projectId: string;
        projectTitle: string;
        projectSlug: string | null;
        accessMessage: string | null;
        accessLink: string | null;
        accessDecidedAt: string | null;
      }> = [];
      try {
        const { data: acceptedRows } = await supabase
          .from('audience_members')
          .select('project_id, access_message, access_link, access_decided_at')
          .eq('requester_user_id', userId)
          .eq('access_status', 'ACCEPTED')
          .order('access_decided_at', { ascending: false });

        const grantProjectIds = Array.from(
          new Set((acceptedRows || []).map((r: any) => r.project_id).filter(Boolean))
        ) as string[];
        if (grantProjectIds.length > 0) {
          const { data: grantProjects } = await supabase
            .from('projects')
            .select('id, title, slug, deleted, status')
            .in('id', grantProjectIds);
          const projMap = new Map<string, any>(
            (grantProjects || [])
              .filter((p: any) => !p.deleted && String(p.status || '').toLowerCase() === 'published')
              .map((p: any) => [p.id, p])
          );
          acceptedAccessGrants = (acceptedRows || [])
            .filter((r: any) => projMap.has(r.project_id))
            .map((r: any) => {
              const gp = projMap.get(r.project_id);
              return {
                projectId: r.project_id,
                projectTitle: gp?.title || 'Spotlight',
                projectSlug: gp?.slug || null,
                accessMessage: r.access_message || null,
                accessLink: r.access_link || null,
                accessDecidedAt: r.access_decided_at || null,
              };
            });
        }
      } catch (e) {}

      res.status(200).json({
        isExplorer: Boolean(profile),
        pioneerGrade: profile ? pioneerGrade : null,
        pioneerPoints: points,
        gradeProgressPercent,
        gradeProgress: profile ? gradeProgress : null,
        warningBanner,
        activeInteractions,
        pendingDirectRequests,
        acceptedAccessGrants,
        totalEarningsPaise: Number(totalEarningsPaise),
        totalEarningsRupees: Number(totalEarningsPaise) / 100,
        commissionFreeUntil,
        isFoundingExplorer,
      });
    } catch (err: any) {
      console.error('[DashboardController] getExplorerDashboard error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/wallet
   * Returns current account balance and max 50 ledger entries in reverse chronological order.
   */
  public static async getWallet(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      // 1. Balance
      let balancePaise = 0n;
      try {
        balancePaise = await LedgerService.getAccountBalance(userId);
      } catch (e) {
        balancePaise = 0n;
      }

      // 2. Fetch max 50 recent ledger entries in reverse chronological order
      const { data: rawEntries, error } = await supabase
        .from('ledger_entries')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);

      const entries = (rawEntries || []).map((e) => ({
        id: e.id,
        type: e.direction, // CREDIT | DEBIT
        reason: e.entry_type,
        humanReason: DashboardController.formatHumanReadableReason(e),
        amount_paise: Number(e.amount_paise),
        amount_rupees: Number(e.amount_paise) / 100,
        state: e.status, // COMPLETED | PENDING
        created_at: e.created_at,
      }));

      res.status(200).json({
        balancePaise: Number(balancePaise),
        balanceRupees: Number(balancePaise) / 100,
        entries,
      });
    } catch (err: any) {
      console.error('[DashboardController] getWallet error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

