import { supabase } from '../config/supabase';
import { SPARK_SPOTLIGHT_THRESHOLD } from '../constants/sparkStates';
import { AbuseCaseService } from './AbuseCaseService';
import { InAppNotificationService } from './InAppNotificationService';
import { NotificationService } from './NotificationService';
import { HuddleService } from './HuddleService';

export const SPARK_FREE_OPEN_HOURS = 48;
export const SPARK_INVITES_PER_DOLLAR = 10;
export const SPARK_HOURS_PER_DOLLAR = 24;
export const SPARK_MIN_PASS_DOLLARS = 1;
export const SPARK_MAX_PASS_DOLLARS = 30;

export class SparkInviteError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface SparkInvitePassRecord {
  id: string;
  spark_id: string;
  founder_id: string;
  amount_dollars: number;
  hours_granted: number;
  invites_limit: number;
  invites_used: number;
  starts_at: string;
  expires_at: string;
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'EXHAUSTED';
  payment_ref: string | null;
  created_at: string;
}

export class SparkInvitePassService {
  private static async getOwnedSpark(sparkId: string, founderId: string) {
    const { data: spark, error } = await supabase
      .from('sparks')
      .select('id, founder_id, domain_id, startup_name, state, created_at')
      .eq('id', sparkId)
      .maybeSingle();

    if (error) throw new SparkInviteError(500, error.message || 'Failed to load Spark');
    if (!spark) throw new SparkInviteError(404, 'Spark not found');
    if (spark.founder_id !== founderId) {
      throw new SparkInviteError(403, 'Only the Spark owner can manage invitations.');
    }
    return spark;
  }

  private static async countDistinctExplorerInteractions(sparkId: string, founderId: string): Promise<number> {
    const { data: rows, error } = await supabase
      .from('interactions')
      .select('explorer_id, explorer_profiles (user_id)')
      .eq('spark_id', sparkId);

    if (error) throw new SparkInviteError(500, error.message || 'Failed to check Spark interactions');

    const distinct = new Set<string>();
    for (const row of rows || []) {
      const ep: any = (row as any).explorer_profiles;
      const explorerUserId = ep?.user_id ? String(ep.user_id) : null;
      if (explorerUserId && explorerUserId === founderId) continue;
      if (row.explorer_id) distinct.add(String(row.explorer_id));
    }
    return distinct.size;
  }

  private static async syncAndLoadPasses(sparkId: string, nowMs: number): Promise<SparkInvitePassRecord[]> {
    const { data: passes, error } = await supabase
      .from('spark_invite_passes')
      .select('*')
      .eq('spark_id', sparkId)
      .order('created_at', { ascending: false });

    if (error) throw new SparkInviteError(500, error.message || 'Failed to load invite passes');

    const normalized: SparkInvitePassRecord[] = [];
    for (const pass of (passes || []) as SparkInvitePassRecord[]) {
      let nextStatus = pass.status;
      if (pass.status === 'ACTIVE') {
        if (pass.invites_used >= pass.invites_limit) {
          nextStatus = 'EXHAUSTED';
        } else if (new Date(pass.expires_at).getTime() <= nowMs) {
          nextStatus = 'EXPIRED';
        }
        if (nextStatus !== pass.status) {
          await supabase
            .from('spark_invite_passes')
            .update({ status: nextStatus })
            .eq('id', pass.id);
        }
      }
      normalized.push({ ...pass, status: nextStatus });
    }
    return normalized;
  }

  public static async getInviteStatus(sparkId: string, founderId: string) {
    const spark = await this.getOwnedSpark(sparkId, founderId);
    const now = new Date();
    const nowMs = now.getTime();
    const createdAtMs = new Date(spark.created_at).getTime();
    const freeWindowEndsAt = new Date(createdAtMs + SPARK_FREE_OPEN_HOURS * 3600 * 1000);
    const freeWindowOpen = nowMs < freeWindowEndsAt.getTime();

    const distinctExplorerCount = await this.countDistinctExplorerInteractions(sparkId, founderId);
    const spotlightEligible = distinctExplorerCount >= SPARK_SPOTLIGHT_THRESHOLD;
    const subscriptionUnlocked = !freeWindowOpen && !spotlightEligible;

    const passes = await this.syncAndLoadPasses(sparkId, nowMs);
    const activePass =
      passes.find(
        (p) =>
          p.status === 'ACTIVE' &&
          new Date(p.expires_at).getTime() > nowMs &&
          p.invites_used < p.invites_limit
      ) || null;

    const { data: inviteRows } = await supabase
      .from('spark_ignition_invites')
      .select('id, explorer_id, state, sent_at, pass_id, personal_message, explorer_profiles (username, display_name, pioneer_grade)')
      .eq('spark_id', sparkId)
      .order('sent_at', { ascending: false });

    const invitedExplorers = (inviteRows || []).map((row: any) => ({
      id: row.id,
      explorerId: row.explorer_id,
      username: row.explorer_profiles?.username || 'Explorer',
      displayName: row.explorer_profiles?.display_name || row.explorer_profiles?.username || 'Explorer',
      grade: row.explorer_profiles?.pioneer_grade || 'NEW',
      state: row.state,
      sentAt: row.sent_at,
    }));

    return {
      sparkId: spark.id,
      serverNow: now.toISOString(),
      createdAt: spark.created_at,
      freeWindowHours: SPARK_FREE_OPEN_HOURS,
      freeWindowEndsAt: freeWindowEndsAt.toISOString(),
      freeWindowOpen,
      distinctExplorerCount,
      requiredInteractions: SPARK_SPOTLIGHT_THRESHOLD,
      spotlightEligible,
      subscriptionUnlocked,
      canSendInvites: subscriptionUnlocked && Boolean(activePass),
      pricing: {
        invitesPerDollar: SPARK_INVITES_PER_DOLLAR,
        hoursPerDollar: SPARK_HOURS_PER_DOLLAR,
        minDollars: SPARK_MIN_PASS_DOLLARS,
        maxDollars: SPARK_MAX_PASS_DOLLARS,
      },
      activePass: activePass
        ? {
            id: activePass.id,
            amountDollars: activePass.amount_dollars,
            hoursGranted: activePass.hours_granted,
            invitesLimit: activePass.invites_limit,
            invitesUsed: activePass.invites_used,
            invitesRemaining: Math.max(0, activePass.invites_limit - activePass.invites_used),
            startsAt: activePass.starts_at,
            expiresAt: activePass.expires_at,
            status: activePass.status,
            paymentRef: activePass.payment_ref,
          }
        : null,
      invitedExplorerIds: invitedExplorers.map((i) => i.explorerId),
      invitedExplorers,
      pastPasses: passes
        .filter((p) => !activePass || p.id !== activePass.id)
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          amountDollars: p.amount_dollars,
          hoursGranted: p.hours_granted,
          invitesLimit: p.invites_limit,
          invitesUsed: p.invites_used,
          expiresAt: p.expires_at,
          status: p.status,
          createdAt: p.created_at,
        })),
    };
  }

  public static async purchasePass(sparkId: string, founderId: string, rawDollars: unknown) {
    await AbuseCaseService.assertNotBanned(founderId);
    const spark = await this.getOwnedSpark(sparkId, founderId);

    const dollars = Number(rawDollars);
    if (
      !Number.isInteger(dollars) ||
      dollars < SPARK_MIN_PASS_DOLLARS ||
      dollars > SPARK_MAX_PASS_DOLLARS
    ) {
      throw new SparkInviteError(
        400,
        `Pass amount must be a whole dollar between $${SPARK_MIN_PASS_DOLLARS} and $${SPARK_MAX_PASS_DOLLARS}.`
      );
    }

    const now = new Date();
    const nowMs = now.getTime();
    const freeWindowEndsAtMs = new Date(spark.created_at).getTime() + SPARK_FREE_OPEN_HOURS * 3600 * 1000;

    if (nowMs < freeWindowEndsAtMs) {
      throw new SparkInviteError(
        409,
        'The 48-hour open window is still active. Invite passes unlock after the 2-day countdown ends.'
      );
    }

    const distinctCount = await this.countDistinctExplorerInteractions(sparkId, founderId);
    if (distinctCount >= SPARK_SPOTLIGHT_THRESHOLD) {
      throw new SparkInviteError(
        409,
        'This Spark already reached 5 Explorer interactions — no invite pass is needed.'
      );
    }

    const passes = await this.syncAndLoadPasses(sparkId, nowMs);
    const existingActive = passes.find(
      (p) =>
        p.status === 'ACTIVE' &&
        new Date(p.expires_at).getTime() > nowMs &&
        p.invites_used < p.invites_limit
    );
    if (existingActive) {
      throw new SparkInviteError(
        409,
        'You already have an active invite pass for this Spark. Wait until it expires or all invites are used.'
      );
    }

    const isLocalMockAllowed =
      process.env.CASHFREE_MOCK === 'true' && process.env.NODE_ENV !== 'production';

    if (!isLocalMockAllowed) {
      throw new SparkInviteError(
        503,
        'Payment gateway is not configured for Spark Invite Passes in this environment yet.'
      );
    }

    const hoursGranted = dollars * SPARK_HOURS_PER_DOLLAR;
    const invitesLimit = dollars * SPARK_INVITES_PER_DOLLAR;
    const expiresAt = new Date(nowMs + hoursGranted * 3600 * 1000);
    const paymentRef = `MOCK_INVITE_PASS_${Date.now()}`;

    const { data: created, error: insertError } = await supabase
      .from('spark_invite_passes')
      .insert({
        spark_id: sparkId,
        founder_id: founderId,
        amount_dollars: dollars,
        hours_granted: hoursGranted,
        invites_limit: invitesLimit,
        invites_used: 0,
        starts_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        status: 'ACTIVE',
        payment_ref: paymentRef,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      throw new SparkInviteError(500, insertError?.message || 'Failed to activate invite pass');
    }

    const status = await this.getInviteStatus(sparkId, founderId);
    return {
      pass: created,
      mockActivated: true,
      status,
    };
  }

  public static async listInvitableExplorers(sparkId: string, founderId: string, searchQuery = '') {
    const spark = await this.getOwnedSpark(sparkId, founderId);
    const q = searchQuery.trim().toLowerCase();

    const [{ data: explorers, error }, { data: invites }, { data: blocks }] = await Promise.all([
      supabase
        .from('explorer_profiles')
        .select('id, user_id, username, display_name, domain_id, pioneer_grade, role_title, role_company, role_status, is_banned')
        .limit(100),
      supabase
        .from('spark_ignition_invites')
        .select('explorer_id')
        .eq('spark_id', sparkId),
      supabase
        .from('user_blocks')
        .select('blocker_user_id, blocked_user_id')
        .or(`blocker_user_id.eq.${founderId},blocked_user_id.eq.${founderId}`),
    ]);

    if (error) throw new SparkInviteError(500, error.message || 'Failed to load Explorers');

    const invitedSet = new Set<string>((invites || []).map((r: any) => String(r.explorer_id)));
    const blockedUsers = new Set<string>();
    for (const b of blocks || []) {
      if (b.blocker_user_id) blockedUsers.add(String(b.blocker_user_id));
      if (b.blocked_user_id) blockedUsers.add(String(b.blocked_user_id));
    }

    const list = (explorers || [])
      .filter((ep: any) => {
        if (ep.user_id === founderId) return false;
        if (ep.is_banned) return false;
        if (ep.pioneer_grade === 'SUSPENDED' || ep.pioneer_grade === 'DELETED') return false;
        if (blockedUsers.has(String(ep.user_id))) return false;
        if (!q) return true;
        const haystack = [ep.username, ep.display_name, ep.role_title, ep.role_company]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .map((ep: any) => ({
        id: ep.id,
        username: ep.username || 'explorer',
        displayName: ep.display_name || ep.username || 'Explorer',
        domainId: ep.domain_id || null,
        sameDomain: Boolean(spark.domain_id && ep.domain_id === spark.domain_id),
        grade: ep.pioneer_grade || 'NEW',
        roleTitle: ep.role_title || null,
        roleCompany: ep.role_company || null,
        roleStatus: ep.role_status || 'NONE',
        alreadyInvited: invitedSet.has(String(ep.id)),
      }))
      .sort((a, b) => {
        if (a.alreadyInvited !== b.alreadyInvited) return a.alreadyInvited ? 1 : -1;
        if (a.sameDomain !== b.sameDomain) return a.sameDomain ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      });

    return list;
  }

  public static async sendInvite(
    sparkId: string,
    founderId: string,
    explorerId: string,
    personalMessage?: string
  ) {
    await AbuseCaseService.assertNotBanned(founderId);
    const spark = await this.getOwnedSpark(sparkId, founderId);

    if (!explorerId) {
      throw new SparkInviteError(400, 'explorerId is required');
    }

    const nowMs = Date.now();
    const freeWindowEndsAtMs = new Date(spark.created_at).getTime() + SPARK_FREE_OPEN_HOURS * 3600 * 1000;
    if (nowMs < freeWindowEndsAtMs) {
      throw new SparkInviteError(
        409,
        'Personal invites are locked during the 48-hour open window.'
      );
    }

    const distinctCount = await this.countDistinctExplorerInteractions(sparkId, founderId);
    if (distinctCount >= SPARK_SPOTLIGHT_THRESHOLD) {
      throw new SparkInviteError(
        409,
        'This Spark already reached 5 Explorer interactions.'
      );
    }

    const passes = await this.syncAndLoadPasses(sparkId, nowMs);
    const activePass = passes.find(
      (p) =>
        p.status === 'ACTIVE' &&
        new Date(p.expires_at).getTime() > nowMs &&
        p.invites_used < p.invites_limit
    );

    if (!activePass) {
      throw new SparkInviteError(
        403,
        'No active Invite Pass. Unlock an Invite Pass ($1 for 24h & 10 invites) to send invitations.'
      );
    }

    const { data: explorer, error: expErr } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, username, display_name, pioneer_grade, is_banned')
      .eq('id', explorerId)
      .maybeSingle();

    if (expErr || !explorer) throw new SparkInviteError(404, 'Explorer not found');
    if (explorer.user_id === founderId) {
      throw new SparkInviteError(400, 'You cannot invite yourself.');
    }
    if (explorer.is_banned || explorer.pioneer_grade === 'SUSPENDED' || explorer.pioneer_grade === 'DELETED') {
      throw new SparkInviteError(400, 'This Explorer cannot receive invitations.');
    }

    // Block check
    const { data: blockRow } = await supabase
      .from('user_blocks')
      .select('id')
      .or(
        `and(blocker_user_id.eq.${founderId},blocked_user_id.eq.${explorer.user_id}),and(blocker_user_id.eq.${explorer.user_id},blocked_user_id.eq.${founderId})`
      )
      .limit(1)
      .maybeSingle();

    if (blockRow) {
      throw new SparkInviteError(403, 'You cannot invite this Explorer.');
    }

    const { data: existingInvite } = await supabase
      .from('spark_ignition_invites')
      .select('id')
      .eq('spark_id', sparkId)
      .eq('explorer_id', explorerId)
      .maybeSingle();

    if (existingInvite) {
      throw new SparkInviteError(409, 'You already invited this Explorer to this Spark.');
    }

    const cleanNote = personalMessage ? personalMessage.trim().slice(0, 300) : null;

    const { error: invErr } = await supabase.from('spark_ignition_invites').insert({
      spark_id: sparkId,
      explorer_id: explorerId,
      attempt_number: 1,
      state: 'SENT',
      pass_id: activePass.id,
      invite_source: 'FOUNDER_MANUAL',
      personal_message: cleanNote,
    });

    if (invErr) {
      if (String(invErr.code) === '23505') {
        throw new SparkInviteError(409, 'You already invited this Explorer to this Spark.');
      }
      throw new SparkInviteError(500, invErr.message || 'Failed to send invitation');
    }

    const nextUsed = activePass.invites_used + 1;
    const nextStatus = nextUsed >= activePass.invites_limit ? 'EXHAUSTED' : 'ACTIVE';
    await supabase
      .from('spark_invite_passes')
      .update({ invites_used: nextUsed, status: nextStatus })
      .eq('id', activePass.id);

    // Non-blocking in-app notification for the invited Explorer
    try {
      await InAppNotificationService.notify({
        userId: String(explorer.user_id),
        senderUserId: founderId,
        kind: 'SPARK_INVITE',
        title: `You're invited to review "${spark.startup_name || 'a Startup Spark'}"`,
        body: cleanNote || 'A founder personally invited you to share feedback on their Spark.',
        link: `/spark/${sparkId}`,
        dedupKey: `spark_invite_${sparkId}_${explorerId}`,
        emailInstead: async () => {
          const email = await HuddleService.resolveUserEmail(String(explorer.user_id));
          if (!email) return;
          await NotificationService.send({
            userId: String(explorer.user_id),
            type: 'SPARK_INVITE',
            recipientEmail: email,
            data: { sparkId, startupName: spark.startup_name, message: cleanNote },
          });
        },
      });
    } catch {
      // Non-blocking
    }

    return this.getInviteStatus(sparkId, founderId);
  }

  public static async listActivePassesForFounder(founderId: string) {
    const nowMs = Date.now();
    const { data: passes, error } = await supabase
      .from('spark_invite_passes')
      .select('id, spark_id, founder_id, amount_dollars, hours_granted, invites_limit, invites_used, starts_at, expires_at, status, created_at, sparks (id, startup_name, domain_id, state)')
      .eq('founder_id', founderId)
      .eq('status', 'ACTIVE')
      .order('expires_at', { ascending: true });

    if (error) {
      throw new SparkInviteError(500, error.message || 'Failed to load active Spark passes');
    }

    const activePasses: Array<{
      id: string;
      sparkId: string;
      sparkTitle: string;
      amountDollars: number;
      hoursGranted: number;
      invitesLimit: number;
      invitesUsed: number;
      invitesRemaining: number;
      expiresAt: string;
      invitedExplorerIds: string[];
    }> = [];

    for (const pass of (passes || []) as any[]) {
      const expiresMs = new Date(pass.expires_at).getTime();
      const exhausted = Number(pass.invites_used || 0) >= Number(pass.invites_limit || 0);
      const expired = expiresMs <= nowMs;

      if (exhausted || expired) {
        const nextStatus = exhausted ? 'EXHAUSTED' : 'EXPIRED';
        await supabase
          .from('spark_invite_passes')
          .update({ status: nextStatus })
          .eq('id', pass.id);
        continue;
      }

      const { data: inviteRows } = await supabase
        .from('spark_ignition_invites')
        .select('explorer_id')
        .eq('spark_id', pass.spark_id);

      activePasses.push({
        id: pass.id,
        sparkId: pass.spark_id,
        sparkTitle: pass.sparks?.startup_name || 'Untitled Spark',
        amountDollars: Number(pass.amount_dollars || 0),
        hoursGranted: Number(pass.hours_granted || 0),
        invitesLimit: Number(pass.invites_limit || 0),
        invitesUsed: Number(pass.invites_used || 0),
        invitesRemaining: Math.max(0, Number(pass.invites_limit || 0) - Number(pass.invites_used || 0)),
        expiresAt: pass.expires_at,
        invitedExplorerIds: (inviteRows || []).map((r: any) => String(r.explorer_id)),
      });
    }

    return {
      serverNow: new Date(nowMs).toISOString(),
      passes: activePasses,
    };
  }
}
