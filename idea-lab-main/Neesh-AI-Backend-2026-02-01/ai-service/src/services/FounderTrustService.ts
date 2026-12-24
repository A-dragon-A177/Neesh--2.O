import { supabase } from '../config/supabase';
import { GRADE_ANTI_CHEAT_RULES } from '../constants/gradeRules';
import { HuddleError } from './HuddleService';
import { IdentityHashService } from './IdentityHashService';

export type FounderTrustStatus = 'PENDING' | 'APPROVED' | 'REVOKED';
export type FounderCheckMethod = 'MANUAL' | 'SMS_OTP' | 'LINKEDIN_OAUTH' | 'HYBRID';

export interface DuplicateAccountWarning {
  code: 'SHARED_PHONE' | 'SHARED_LINKEDIN';
  message: string;
  matchingUserIds: string[];
}

export interface FounderTrustRow {
  founder_id: string;
  phone_verified_at: string | null;
  linkedin_checked_at: string | null;
  check_method: FounderCheckMethod;
  phone_check_note: string | null;
  linkedin_check_note: string | null;
  verified_phone_hash: string | null;
  verified_linkedin_url: string | null;
  status: FounderTrustStatus;
  approved_by: string | null;
  approved_at: string | null;
  reason: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface FounderTrustAdminSummary extends FounderTrustRow {
  email: string | null;
  name: string | null;
  accountCreatedAt: string | null;
  accountAgeDays: number;
  sparksCount: number;
  distinctExplorersHelped: number;
  isCurrentlyTrusted: boolean;
  hasVerifiedPhoneHash: boolean;
  duplicateWarnings: DuplicateAccountWarning[];
}

function normalizeLinkedInCheckUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().split(/[?#]/)[0].replace(/\/+$/, '');
  const match = trimmed.match(/linkedin\.com\/in\/([a-zA-Z0-9_\-.%]+)/i);
  if (!match?.[1]) {
    throw new HuddleError(
      400,
      'INVALID_LINKEDIN_URL',
      'A valid LinkedIn profile URL (https://www.linkedin.com/in/...) is required.'
    );
  }
  return `https://www.linkedin.com/in/${match[1].toLowerCase()}`;
}

export class FounderTrustService {
  /**
   * Computes whether a founder meets every Stage 2 trusted-founder criterion at `now`.
   */
  public static isFounderTrusted(params: {
    status?: string | null;
    phoneVerifiedAt?: string | Date | null;
    linkedinCheckedAt?: string | Date | null;
    accountCreatedAt?: string | Date | null;
    sparksCount: number;
    distinctExplorersHelped: number;
    now?: Date;
  }): boolean {
    if (params.status !== 'APPROVED') return false;
    if (!params.phoneVerifiedAt || !params.linkedinCheckedAt) return false;
    if (!params.accountCreatedAt) return false;

    const now = params.now || new Date();
    const ageMs = now.getTime() - new Date(params.accountCreatedAt).getTime();
    const minAgeMs = GRADE_ANTI_CHEAT_RULES.trustedFounderMinAccountDays * 24 * 60 * 60 * 1000;
    if (ageMs < minAgeMs) return false;

    if (params.sparksCount < GRADE_ANTI_CHEAT_RULES.trustedFounderMinSparks) return false;
    if (params.distinctExplorersHelped < GRADE_ANTI_CHEAT_RULES.trustedFounderMinDifferentExplorersSigned) {
      return false;
    }
    return true;
  }

  /**
   * Detects whether verified_phone_hash or verified_linkedin_url matches any OTHER founder or explorer account.
   */
  public static async detectDuplicateWarnings(
    founderId: string,
    phoneHash: string | null | undefined,
    linkedinUrl: string | null | undefined
  ): Promise<DuplicateAccountWarning[]> {
    const warnings: DuplicateAccountWarning[] = [];

    if (phoneHash) {
      const { data: samePhone, error: phoneErr } = await supabase
        .from('founder_trust')
        .select('founder_id')
        .eq('verified_phone_hash', phoneHash)
        .neq('founder_id', founderId);
      if (phoneErr) {
        throw new HuddleError(500, 'DB_ERROR', phoneErr.message);
      }
      const matches = (samePhone || []).map((r: any) => String(r.founder_id));
      if (matches.length > 0) {
        warnings.push({
          code: 'SHARED_PHONE',
          message: `This phone number is already used by ${matches.length} other account(s).`,
          matchingUserIds: matches,
        });
      }
    }

    if (linkedinUrl) {
      const normalized = normalizeLinkedInCheckUrl(linkedinUrl);
      const [{ data: ftMatches, error: ftErr }, { data: expMatches, error: expErr }] = await Promise.all([
        supabase
          .from('founder_trust')
          .select('founder_id')
          .eq('verified_linkedin_url', normalized)
          .neq('founder_id', founderId),
        supabase
          .from('explorer_profiles')
          .select('user_id')
          .eq('linkedin_profile_url', normalized)
          .neq('user_id', founderId),
      ]);
      if (ftErr) throw new HuddleError(500, 'DB_ERROR', ftErr.message);
      if (expErr) throw new HuddleError(500, 'DB_ERROR', expErr.message);

      const matchedIds = Array.from(
        new Set([
          ...(ftMatches || []).map((r: any) => String(r.founder_id)),
          ...(expMatches || []).map((r: any) => String(r.user_id)),
        ])
      );
      if (matchedIds.length > 0) {
        warnings.push({
          code: 'SHARED_LINKEDIN',
          message: `This LinkedIn profile URL is already linked to ${matchedIds.length} other account(s).`,
          matchingUserIds: matchedIds,
        });
      }
    }

    return warnings;
  }

  /**
   * Admin manual verification check for phone & LinkedIn (Stage 2 launch flow).
   * B9: Requires actual phone number and LinkedIn URL (not just notes) so duplicate/shared accounts can be detected.
   */
  public static async recordManualCheck(
    founderId: string,
    adminId: string,
    input: {
      phoneChecked?: boolean;
      phoneNote?: string;
      phoneIdentifier?: string;
      linkedinChecked?: boolean;
      linkedinNote?: string;
      linkedinUrl?: string;
    }
  ): Promise<{ founderTrust: FounderTrustRow; warnings: DuplicateAccountWarning[] }> {
    if (!founderId) {
      throw new HuddleError(400, 'INVALID_FOUNDER_ID', 'founderId is required');
    }

    const phoneChecked = Boolean(input.phoneChecked);
    const linkedinChecked = Boolean(input.linkedinChecked);
    if (!phoneChecked && !linkedinChecked) {
      throw new HuddleError(400, 'CHECK_REQUIRED', 'Select phone or LinkedIn check to record');
    }

    if (phoneChecked) {
      if (!input.phoneNote || input.phoneNote.trim().length < 3) {
        throw new HuddleError(400, 'PHONE_NOTE_REQUIRED', 'Add a note of how phone was checked (min 3 chars)');
      }
      if (!input.phoneIdentifier || input.phoneIdentifier.replace(/\D/g, '').length < 10) {
        throw new HuddleError(
          400,
          'PHONE_NUMBER_REQUIRED',
          'Actual phone number (at least 10 digits) is required for duplicate detection.'
        );
      }
    }

    if (linkedinChecked) {
      if (!input.linkedinNote || input.linkedinNote.trim().length < 3) {
        throw new HuddleError(400, 'LINKEDIN_NOTE_REQUIRED', 'Add a note of how LinkedIn was checked (min 3 chars)');
      }
      if (!input.linkedinUrl || !input.linkedinUrl.trim()) {
        throw new HuddleError(
          400,
          'LINKEDIN_URL_REQUIRED',
          'Actual LinkedIn profile URL is required for duplicate detection.'
        );
      }
    }

    const phoneHash = phoneChecked
      ? IdentityHashService.hashPhone(input.phoneIdentifier!.trim())
      : undefined;
    const normalizedLinkedin = linkedinChecked
      ? normalizeLinkedInCheckUrl(input.linkedinUrl!.trim())
      : undefined;

    const { data: existing, error: fetchErr } = await supabase
      .from('founder_trust')
      .select('*')
      .eq('founder_id', founderId)
      .maybeSingle();

    if (fetchErr) {
      throw new HuddleError(500, 'DB_ERROR', fetchErr.message);
    }

    const nowIso = new Date().toISOString();
    const existingMethod = existing?.check_method as FounderCheckMethod | undefined;
    const nextMethod: FounderCheckMethod =
      existingMethod && existingMethod !== 'MANUAL' ? 'HYBRID' : 'MANUAL';

    const nextPhoneHash = phoneChecked ? phoneHash! : (existing?.verified_phone_hash ?? null);
    const nextLinkedinUrl = linkedinChecked ? normalizedLinkedin! : (existing?.verified_linkedin_url ?? null);

    const upsertRow: Partial<FounderTrustRow> = {
      founder_id: founderId,
      check_method: nextMethod,
      status: (existing?.status as FounderTrustStatus) || 'PENDING',
      phone_verified_at: phoneChecked ? nowIso : (existing?.phone_verified_at ?? null),
      phone_check_note: phoneChecked ? input.phoneNote!.trim().slice(0, 300) : (existing?.phone_check_note ?? null),
      verified_phone_hash: nextPhoneHash,
      linkedin_checked_at: linkedinChecked ? nowIso : (existing?.linkedin_checked_at ?? null),
      linkedin_check_note: linkedinChecked
        ? input.linkedinNote!.trim().slice(0, 300)
        : (existing?.linkedin_check_note ?? null),
      verified_linkedin_url: nextLinkedinUrl,
      updated_at: nowIso,
    };

    const { data: saved, error: saveErr } = await supabase
      .from('founder_trust')
      .upsert(upsertRow, { onConflict: 'founder_id' })
      .select('*')
      .single();

    if (saveErr || !saved) {
      throw new HuddleError(500, 'DB_ERROR', saveErr?.message || 'Failed to record manual verification check');
    }

    const warnings = await this.detectDuplicateWarnings(founderId, nextPhoneHash, nextLinkedinUrl);

    await supabase.from('security_audit_log').insert({
      event_type: 'founder_trust_check_recorded',
      reason: `Admin ${adminId} recorded manual checks (phone=${phoneChecked}, linkedin=${linkedinChecked}) for founder ${founderId}`,
      metadata: {
        founder_id: founderId,
        admin_id: adminId,
        phoneChecked,
        linkedinChecked,
        duplicateWarningCodes: warnings.map((w) => w.code),
      },
    });

    return { founderTrust: saved as FounderTrustRow, warnings };
  }

  /**
   * Future extension hook for automated SMS OTP verification.
   */
  public static async recordPhoneOtpVerification(
    founderId: string,
    phoneNumber: string
  ): Promise<FounderTrustRow> {
    if (!founderId || !phoneNumber.trim()) {
      throw new HuddleError(400, 'INVALID_INPUT', 'founderId and phoneNumber are required');
    }
    const phoneHash = IdentityHashService.hashPhone(phoneNumber);
    const nowIso = new Date().toISOString();
    const { data: existing, error: fetchErr } = await supabase
      .from('founder_trust')
      .select('check_method, status')
      .eq('founder_id', founderId)
      .maybeSingle();
    if (fetchErr) {
      throw new HuddleError(500, 'DB_ERROR', fetchErr.message);
    }

    const nextMethod: FounderCheckMethod =
      existing?.check_method === 'LINKEDIN_OAUTH' || existing?.check_method === 'HYBRID'
        ? 'HYBRID'
        : 'SMS_OTP';

    const { data: saved, error } = await supabase
      .from('founder_trust')
      .upsert(
        {
          founder_id: founderId,
          phone_verified_at: nowIso,
          check_method: nextMethod,
          phone_check_note: 'Verified via SMS OTP',
          verified_phone_hash: phoneHash,
          status: (existing?.status as FounderTrustStatus) || 'PENDING',
          updated_at: nowIso,
        },
        { onConflict: 'founder_id' }
      )
      .select('*')
      .single();

    if (error || !saved) {
      throw new HuddleError(500, 'DB_ERROR', error?.message || 'Failed to record SMS OTP verification');
    }
    return saved as FounderTrustRow;
  }

  /**
   * Future extension hook for automated LinkedIn OAuth verification.
   */
  public static async recordLinkedInOAuthVerification(
    founderId: string,
    linkedinUrl: string
  ): Promise<FounderTrustRow> {
    if (!founderId || !linkedinUrl.trim()) {
      throw new HuddleError(400, 'INVALID_INPUT', 'founderId and linkedinUrl are required');
    }
    const normalized = normalizeLinkedInCheckUrl(linkedinUrl);
    const nowIso = new Date().toISOString();
    const { data: existing, error: fetchErr } = await supabase
      .from('founder_trust')
      .select('check_method, status')
      .eq('founder_id', founderId)
      .maybeSingle();
    if (fetchErr) {
      throw new HuddleError(500, 'DB_ERROR', fetchErr.message);
    }

    const nextMethod: FounderCheckMethod =
      existing?.check_method === 'SMS_OTP' || existing?.check_method === 'HYBRID'
        ? 'HYBRID'
        : 'LINKEDIN_OAUTH';

    const { data: saved, error } = await supabase
      .from('founder_trust')
      .upsert(
        {
          founder_id: founderId,
          linkedin_checked_at: nowIso,
          check_method: nextMethod,
          linkedin_check_note: 'Verified via LinkedIn OAuth',
          verified_linkedin_url: normalized,
          status: (existing?.status as FounderTrustStatus) || 'PENDING',
          updated_at: nowIso,
        },
        { onConflict: 'founder_id' }
      )
      .select('*')
      .single();

    if (error || !saved) {
      throw new HuddleError(500, 'DB_ERROR', error?.message || 'Failed to record LinkedIn OAuth verification');
    }
    return saved as FounderTrustRow;
  }

  /**
   * Admin decision: APPROVE, REVOKE, or return to PENDING.
   * B9: Approving requires actual recorded phone hash and LinkedIn URL.
   */
  public static async decideTrustStatus(
    founderId: string,
    adminId: string,
    input: { status: FounderTrustStatus; reason?: string }
  ): Promise<{ founderTrust: FounderTrustRow; warnings: DuplicateAccountWarning[] }> {
    const { status, reason } = input;
    if (!founderId || !['PENDING', 'APPROVED', 'REVOKED'].includes(status)) {
      throw new HuddleError(400, 'INVALID_TRUST_DECISION', 'Valid founderId and status (PENDING/APPROVED/REVOKED) required');
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('founder_trust')
      .select('*')
      .eq('founder_id', founderId)
      .maybeSingle();

    if (fetchErr) {
      throw new HuddleError(500, 'DB_ERROR', fetchErr.message);
    }

    if (status === 'APPROVED') {
      if (
        !existing?.phone_verified_at ||
        !existing?.verified_phone_hash ||
        !existing?.linkedin_checked_at ||
        !existing?.verified_linkedin_url
      ) {
        throw new HuddleError(
          400,
          'CHECKS_REQUIRED',
          'Both actual phone number verification and LinkedIn profile URL check must be recorded before approving founder trust.'
        );
      }
    }

    if (status === 'REVOKED' && (!reason || reason.trim().length < 5)) {
      throw new HuddleError(400, 'REASON_REQUIRED', 'A revocation reason (min 5 chars) is required.');
    }

    const nowIso = new Date().toISOString();
    const { data: saved, error: saveErr } = await supabase
      .from('founder_trust')
      .upsert(
        {
          founder_id: founderId,
          phone_verified_at: existing?.phone_verified_at ?? null,
          linkedin_checked_at: existing?.linkedin_checked_at ?? null,
          check_method: (existing?.check_method as FounderCheckMethod) || 'MANUAL',
          phone_check_note: existing?.phone_check_note ?? null,
          linkedin_check_note: existing?.linkedin_check_note ?? null,
          verified_phone_hash: existing?.verified_phone_hash ?? null,
          verified_linkedin_url: existing?.verified_linkedin_url ?? null,
          status,
          approved_by: adminId,
          approved_at: status === 'APPROVED' ? nowIso : existing?.approved_at ?? null,
          reason: reason?.trim().slice(0, 500) || null,
          updated_at: nowIso,
        },
        { onConflict: 'founder_id' }
      )
      .select('*')
      .single();

    if (saveErr || !saved) {
      throw new HuddleError(500, 'DB_ERROR', saveErr?.message || 'Failed to update founder trust status');
    }

    const warnings = await this.detectDuplicateWarnings(
      founderId,
      saved.verified_phone_hash,
      saved.verified_linkedin_url
    );

    await supabase.from('security_audit_log').insert({
      event_type: `founder_trust_${status.toLowerCase()}`,
      reason: reason?.trim() || `Admin ${adminId} set founder_trust to ${status}`,
      metadata: {
        founder_id: founderId,
        admin_id: adminId,
        status,
        duplicateWarningCodes: warnings.map((w) => w.code),
      },
    });

    return { founderTrust: saved as FounderTrustRow, warnings };
  }

  /**
   * Lists founders for the AdminDashboard approval queue, with duplicate warnings across accounts.
   */
  public static async listFoundersForAdmin(statusFilter?: string): Promise<FounderTrustAdminSummary[]> {
    const now = new Date();
    const [
      { data: trustRows, error: trustErr },
      { data: sparksRows, error: sparksErr },
      { data: tapRows, error: tapsErr },
      { data: usersRows, error: usersErr },
      { data: expRows, error: expErr },
    ] = await Promise.all([
      supabase.from('founder_trust').select('*').order('updated_at', { ascending: false }),
      supabase.from('sparks').select('id, founder_id'),
      supabase.from('helped_taps').select('founder_id, explorer_id').is('undone_at', null),
      supabase.from('users').select('id, email, name, created_at'),
      supabase.from('explorer_profiles').select('user_id, linkedin_profile_url'),
    ]);

    if (trustErr) throw new HuddleError(500, 'DB_ERROR', trustErr.message);
    if (sparksErr) throw new HuddleError(500, 'DB_ERROR', sparksErr.message);
    if (tapsErr) throw new HuddleError(500, 'DB_ERROR', tapsErr.message);
    if (usersErr) throw new HuddleError(500, 'DB_ERROR', usersErr.message);
    if (expErr) throw new HuddleError(500, 'DB_ERROR', expErr.message);

    const trustByFounder = new Map<string, FounderTrustRow>();
    const phoneOwners = new Map<string, Set<string>>();
    const linkedinOwners = new Map<string, Set<string>>();

    for (const r of (trustRows || []) as FounderTrustRow[]) {
      trustByFounder.set(r.founder_id, r);
      if (r.verified_phone_hash) {
        const s = phoneOwners.get(r.verified_phone_hash) || new Set<string>();
        s.add(r.founder_id);
        phoneOwners.set(r.verified_phone_hash, s);
      }
      if (r.verified_linkedin_url) {
        const norm = r.verified_linkedin_url.trim().toLowerCase();
        const s = linkedinOwners.get(norm) || new Set<string>();
        s.add(r.founder_id);
        linkedinOwners.set(norm, s);
      }
    }
    for (const ep of (expRows || []) as any[]) {
      if (ep.linkedin_profile_url) {
        const norm = String(ep.linkedin_profile_url).trim().toLowerCase();
        const s = linkedinOwners.get(norm) || new Set<string>();
        s.add(String(ep.user_id));
        linkedinOwners.set(norm, s);
      }
    }

    const sparksCountByFounder = new Map<string, number>();
    for (const s of (sparksRows || []) as any[]) {
      sparksCountByFounder.set(s.founder_id, (sparksCountByFounder.get(s.founder_id) || 0) + 1);
    }

    const explorersHelpedByFounder = new Map<string, Set<string>>();
    for (const t of (tapRows || []) as any[]) {
      let set = explorersHelpedByFounder.get(t.founder_id);
      if (!set) {
        set = new Set();
        explorersHelpedByFounder.set(t.founder_id, set);
      }
      set.add(t.explorer_id);
    }

    const userMap = new Map<string, any>();
    for (const u of (usersRows || []) as any[]) {
      userMap.set(u.id, u);
    }

    const candidateFounderIds = new Set<string>([
      ...trustByFounder.keys(),
      ...sparksCountByFounder.keys(),
      ...explorersHelpedByFounder.keys(),
    ]);

    const summaries: FounderTrustAdminSummary[] = [];
    for (const founderId of candidateFounderIds) {
      const tr = trustByFounder.get(founderId);
      const effectiveStatus = (tr?.status || 'PENDING') as FounderTrustStatus;
      if (statusFilter && statusFilter !== 'ALL' && effectiveStatus !== statusFilter) {
        continue;
      }

      let u = userMap.get(founderId);
      if (!u) {
        const { data: authRes, error: authErr } = await supabase.auth.admin.getUserById(founderId);
        if (authErr) {
          throw new HuddleError(500, 'AUTH_LOOKUP_ERROR', authErr.message);
        }
        if (authRes?.user) {
          u = {
            id: founderId,
            email: authRes.user.email || null,
            name: (authRes.user.user_metadata as any)?.full_name || authRes.user.email || null,
            created_at: authRes.user.created_at || null,
          };
        }
      }

      const duplicateWarnings: DuplicateAccountWarning[] = [];
      if (tr?.verified_phone_hash) {
        const others = Array.from(phoneOwners.get(tr.verified_phone_hash) || []).filter((id) => id !== founderId);
        if (others.length > 0) {
          duplicateWarnings.push({
            code: 'SHARED_PHONE',
            message: `This phone number is already used by ${others.length} other account(s).`,
            matchingUserIds: others,
          });
        }
      }
      if (tr?.verified_linkedin_url) {
        const norm = tr.verified_linkedin_url.trim().toLowerCase();
        const others = Array.from(linkedinOwners.get(norm) || []).filter((id) => id !== founderId);
        if (others.length > 0) {
          duplicateWarnings.push({
            code: 'SHARED_LINKEDIN',
            message: `This LinkedIn profile URL is already linked to ${others.length} other account(s).`,
            matchingUserIds: others,
          });
        }
      }

      const accountCreatedAt = u?.created_at || tr?.created_at || null;
      const accountAgeDays = accountCreatedAt
        ? Math.max(0, Math.floor((now.getTime() - new Date(accountCreatedAt).getTime()) / (24 * 60 * 60 * 1000)))
        : 0;
      const sparksCount = sparksCountByFounder.get(founderId) || 0;
      const distinctExplorersHelped = explorersHelpedByFounder.get(founderId)?.size || 0;
      const trusted = this.isFounderTrusted({
        status: effectiveStatus,
        phoneVerifiedAt: tr?.phone_verified_at || null,
        linkedinCheckedAt: tr?.linkedin_checked_at || null,
        accountCreatedAt,
        sparksCount,
        distinctExplorersHelped,
        now,
      });

      summaries.push({
        founder_id: founderId,
        phone_verified_at: tr?.phone_verified_at || null,
        linkedin_checked_at: tr?.linkedin_checked_at || null,
        check_method: (tr?.check_method || 'MANUAL') as FounderCheckMethod,
        phone_check_note: tr?.phone_check_note || null,
        linkedin_check_note: tr?.linkedin_check_note || null,
        verified_phone_hash: null, // Never expose raw hash over admin UI list unnecessarily; boolean flag below suffices
        verified_linkedin_url: tr?.verified_linkedin_url || null,
        hasVerifiedPhoneHash: Boolean(tr?.verified_phone_hash),
        status: effectiveStatus,
        approved_by: tr?.approved_by || null,
        approved_at: tr?.approved_at || null,
        reason: tr?.reason || null,
        created_at: tr?.created_at,
        updated_at: tr?.updated_at,
        email: u?.email || null,
        name: u?.name || null,
        accountCreatedAt,
        accountAgeDays,
        sparksCount,
        distinctExplorersHelped,
        isCurrentlyTrusted: trusted,
        duplicateWarnings,
      });
    }

    const orderWeight: Record<string, number> = { PENDING: 0, APPROVED: 1, REVOKED: 2 };
    summaries.sort((a, b) => {
      const diff = (orderWeight[a.status] ?? 9) - (orderWeight[b.status] ?? 9);
      if (diff !== 0) return diff;
      return b.distinctExplorersHelped - a.distinctExplorersHelped;
    });

    return summaries;
  }
}
