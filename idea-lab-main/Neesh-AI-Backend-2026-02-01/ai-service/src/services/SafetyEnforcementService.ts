import { supabase } from '../config/supabase';
import { HuddleError } from './HuddleService';

export type ModerationTargetType = 'SPARK' | 'COMMENT' | 'REEL' | 'SPOTLIGHT' | 'PROFILE' | 'CHAT';

export class SafetyEnforcementService {
  /**
   * Returns every user ID where either side has blocked the other.
   */
  public static async getBlockedUserIdsFor(userId?: string | null): Promise<Set<string>> {
    const blocked = new Set<string>();
    if (!userId) return blocked;
    try {
      const { data } = await supabase
        .from('user_blocks')
        .select('blocker_user_id, blocked_user_id')
        .or(`blocker_user_id.eq.${userId},blocked_user_id.eq.${userId}`);
      for (const row of data || []) {
        const a = String(row.blocker_user_id || '');
        const b = String(row.blocked_user_id || '');
        if (a && a !== userId) blocked.add(a);
        if (b && b !== userId) blocked.add(b);
      }
    } catch {
      // non-fatal for read-only filters
    }
    return blocked;
  }

  public static async isBlockedBetween(userA?: string | null, userB?: string | null): Promise<boolean> {
    if (!userA || !userB || userA === userB) return false;
    const { data, error } = await supabase
      .from('user_blocks')
      .select('blocker_user_id')
      .or(
        `and(blocker_user_id.eq.${userA},blocked_user_id.eq.${userB}),and(blocker_user_id.eq.${userB},blocked_user_id.eq.${userA})`
      )
      .limit(1)
      .maybeSingle();
    if (error) {
      // K2b: Fail closed on DB error — never allow an action when block status cannot be verified
      throw new HuddleError(503, 'SAFETY_CHECK_FAILED', 'Could not verify block status. Please try again.');
    }
    return Boolean(data);
  }

  public static async assertNotBlocked(userA?: string | null, userB?: string | null, actionLabel = 'interact with this user'): Promise<void> {
    if (await SafetyEnforcementService.isBlockedBetween(userA, userB)) {
      throw new HuddleError(403, 'USER_BLOCKED', `You cannot ${actionLabel} because one of you has blocked the other.`);
    }
  }

  /**
   * Returns all currently hidden (not restored) target IDs for a given type.
   */
  public static async getHiddenTargetIds(targetType: ModerationTargetType): Promise<Set<string>> {
    const out = new Set<string>();
    try {
      const { data } = await supabase
        .from('hidden_content')
        .select('target_id')
        .eq('target_type', targetType)
        .is('restored_at', null);
      for (const row of data || []) {
        if (row.target_id) out.add(String(row.target_id));
      }
    } catch {
      // non-fatal
    }
    return out;
  }

  public static async isContentHidden(targetType: ModerationTargetType, targetId?: string | null): Promise<boolean> {
    if (!targetId) return false;
    try {
      const { data } = await supabase
        .from('hidden_content')
        .select('target_id')
        .eq('target_type', targetType)
        .eq('target_id', String(targetId))
        .is('restored_at', null)
        .maybeSingle();
      return Boolean(data);
    } catch {
      return false;
    }
  }

  public static async resolveContentOwner(targetType: ModerationTargetType, targetId: string): Promise<string | null> {
    try {
      if (targetType === 'SPARK') {
        const { data } = await supabase.from('sparks').select('founder_id').eq('id', targetId).maybeSingle();
        return data?.founder_id || null;
      }
      if (targetType === 'COMMENT') {
        const { data } = await supabase.from('spark_comments').select('author_id').eq('id', targetId).maybeSingle();
        return data?.author_id || null;
      }
      if (targetType === 'SPOTLIGHT' || targetType === 'REEL') {
        const { data } = await supabase.from('projects').select('owner_id').eq('id', targetId).maybeSingle();
        return data?.owner_id || null;
      }
      if (targetType === 'PROFILE') {
        const { data: byId } = await supabase
          .from('explorer_profiles')
          .select('user_id')
          .eq('id', targetId)
          .maybeSingle();
        if (byId?.user_id) return String(byId.user_id);
        const { data: byUserId } = await supabase
          .from('explorer_profiles')
          .select('user_id')
          .eq('user_id', targetId)
          .maybeSingle();
        if (byUserId?.user_id) return String(byUserId.user_id);
        const { data: uRow } = await supabase
          .from('users')
          .select('id')
          .eq('id', targetId)
          .maybeSingle();
        return uRow?.id ? String(uRow.id) : null;
      }
      if (targetType === 'CHAT') {
        const { data: ac } = await supabase
          .from('access_chat_messages')
          .select('sender_id')
          .eq('id', targetId)
          .maybeSingle();
        if (ac?.sender_id) return ac.sender_id;
        const { data: hm } = await supabase
          .from('huddle_messages')
          .select('sender_id')
          .eq('id', targetId)
          .maybeSingle();
        return hm?.sender_id || null;
      }
    } catch {}
    return null;
  }

  public static async hideContentForReport(params: {
    targetType: ModerationTargetType;
    targetId: string;
    adminId: string;
    reason: string;
    reportId: string;
  }): Promise<{ ownerUserId: string | null }> {
    const ownerUserId = await SafetyEnforcementService.resolveContentOwner(params.targetType, params.targetId);
    const { error } = await supabase
      .from('hidden_content')
      .upsert(
        {
          target_type: params.targetType,
          target_id: params.targetId,
          owner_user_id: ownerUserId,
          report_id: params.reportId,
          hidden_reason: params.reason,
          hidden_by: params.adminId,
          hidden_at: new Date().toISOString(),
          restored_at: null,
          restored_by: null,
        },
        { onConflict: 'target_type,target_id' }
      );
    if (error) {
      throw new Error(`Failed to hide reported content: ${error.message}`);
    }
    return { ownerUserId };
  }

  public static async restoreContent(params: {
    targetType: ModerationTargetType;
    targetId: string;
    adminId: string;
    reason: string;
  }): Promise<{ ownerUserId: string | null }> {
    const { data, error } = await supabase
      .from('hidden_content')
      .update({
        restored_at: new Date().toISOString(),
        restored_by: params.adminId,
      })
      .eq('target_type', params.targetType)
      .eq('target_id', params.targetId)
      .select('owner_user_id')
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to restore content: ${error.message}`);
    }
    return { ownerUserId: data?.owner_user_id || null };
  }

  /**
   * K2e: Recursively deletes all files under a Supabase Storage bucket prefix.
   * Returns any error messages so deletion never silently ignores failures.
   */
  public static async removeStorageFolderRecursive(bucket: string, prefix: string): Promise<string[]> {
    const errors: string[] = [];
    const queue: string[] = [prefix.replace(/^\/+|\/+$/g, '')];
    const filesToDelete: string[] = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      const { data: entries, error } = await supabase.storage.from(bucket).list(current, { limit: 1000 });
      if (error) {
        if (!/not found/i.test(error.message || '')) {
          errors.push(`${bucket}/${current}: ${error.message}`);
        }
        continue;
      }
      for (const entry of entries || []) {
        if (!entry?.name) continue;
        const fullPath = current ? `${current}/${entry.name}` : entry.name;
        // Folders in Supabase Storage list have id === null or metadata === null
        if (!entry.id && !entry.metadata) {
          queue.push(fullPath);
        } else {
          filesToDelete.push(fullPath);
        }
      }
    }

    for (let i = 0; i < filesToDelete.length; i += 100) {
      const batch = filesToDelete.slice(i, i + 100);
      const { error: remErr } = await supabase.storage.from(bucket).remove(batch);
      if (remErr) {
        errors.push(`${bucket} remove: ${remErr.message}`);
      }
    }
    return errors;
  }

  public static async removeStoragePrefixFiles(bucket: string, folderPrefix: string, filenamePrefix: string): Promise<string[]> {
    const cleanFolder = folderPrefix.replace(/^\/+|\/+$/g, '');
    const { data: entries, error } = await supabase.storage.from(bucket).list(cleanFolder, { limit: 1000, search: filenamePrefix });
    if (error) {
      if (/not found/i.test(error.message || '')) return [];
      return [`${bucket}/${cleanFolder} list(${filenamePrefix}): ${error.message}`];
    }
    const matching = (entries || [])
      .filter((e) => e?.name && e.name.startsWith(filenamePrefix))
      .map((e) => (cleanFolder ? `${cleanFolder}/${e.name}` : e.name));
    if (matching.length === 0) return [];
    const { error: remErr } = await supabase.storage.from(bucket).remove(matching);
    return remErr ? [`${bucket}/${cleanFolder} remove: ${remErr.message}`] : [];
  }

  /**
   * J4: For CHAT reports, return ONLY the reported message and ±2 surrounding messages.
   */
  public static async getChatReportContext(targetId: string): Promise<Array<{ id: string; senderId: string; body: string; createdAt: string; isReported: boolean }>> {
    try {
      const { data: acMsg } = await supabase
        .from('access_chat_messages')
        .select('id, chat_id, sender_id, body, created_at')
        .eq('id', targetId)
        .maybeSingle();

      if (acMsg) {
        const [{ data: before }, { data: after }] = await Promise.all([
          supabase
            .from('access_chat_messages')
            .select('id, sender_id, body, created_at')
            .eq('chat_id', acMsg.chat_id)
            .lt('created_at', acMsg.created_at)
            .order('created_at', { ascending: false })
            .limit(2),
          supabase
            .from('access_chat_messages')
            .select('id, sender_id, body, created_at')
            .eq('chat_id', acMsg.chat_id)
            .gt('created_at', acMsg.created_at)
            .order('created_at', { ascending: true })
            .limit(2),
        ]);
        return [
          ...(before || []).reverse(),
          acMsg,
          ...(after || []),
        ].map((m: any) => ({
          id: m.id,
          senderId: m.sender_id,
          body: m.body,
          createdAt: m.created_at,
          isReported: m.id === targetId,
        }));
      }

      const { data: hMsg } = await supabase
        .from('huddle_messages')
        .select('id, huddle_id, sender_id, body, created_at')
        .eq('id', targetId)
        .maybeSingle();

      if (hMsg) {
        const [{ data: before }, { data: after }] = await Promise.all([
          supabase
            .from('huddle_messages')
            .select('id, sender_id, body, created_at')
            .eq('huddle_id', hMsg.huddle_id)
            .lt('created_at', hMsg.created_at)
            .order('created_at', { ascending: false })
            .limit(2),
          supabase
            .from('huddle_messages')
            .select('id, sender_id, body, created_at')
            .eq('huddle_id', hMsg.huddle_id)
            .gt('created_at', hMsg.created_at)
            .order('created_at', { ascending: true })
            .limit(2),
        ]);
        return [
          ...(before || []).reverse(),
          hMsg,
          ...(after || []),
        ].map((m: any) => ({
          id: m.id,
          senderId: m.sender_id,
          body: m.body,
          createdAt: m.created_at,
          isReported: m.id === targetId,
        }));
      }
    } catch {}
    return [];
  }
}
