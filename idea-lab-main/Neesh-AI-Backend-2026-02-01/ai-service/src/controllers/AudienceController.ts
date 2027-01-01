import { Request, Response } from 'express';
import { spotlightRagService } from '../services/SpotlightRagService';
import { supabase } from '../config/supabase';
import { randomUUID } from 'crypto';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { NotificationService } from '../services/NotificationService';
import { HuddleError } from '../services/HuddleService';
import { PublicVisibilityService } from '../services/PublicVisibilityService';
import { InAppNotificationService } from '../services/InAppNotificationService';
import { AccessChatController } from './AccessChatController';
import { SafetyEnforcementService } from '../services/SafetyEnforcementService';
import { addFeedback, splitFeedback } from '../utils/feedbackText';

async function resolveAuthenticatedUser(req: Request): Promise<{ id: string; email: string; name: string } | null> {
    const reqUser = (req as any).user;
    if (reqUser?.id) {
        const email = String(reqUser.email || '').trim().toLowerCase();
        const name = String(reqUser.rawMetadata?.full_name || reqUser.rawMetadata?.name || reqUser.name || email.split('@')[0] || 'User').trim();
        return { id: reqUser.id, email, name };
    }
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    try {
        const { data, error } = await supabase.auth.getUser(token);
        if (error || !data?.user?.id) return null;
        const email = String(data.user.email || '').trim().toLowerCase();
        const meta = data.user.user_metadata || {};
        const name = String(meta.full_name || meta.name || email.split('@')[0] || 'User').trim();
        return { id: data.user.id, email, name };
    } catch {
        return null;
    }
}

/** Audience details, with emails, are only for the founder whose startup it is. */
async function ownsProject(userId?: string | null, projectId?: string | null): Promise<boolean> {
    if (!userId || !projectId) return false;
    const { data } = await supabase
        .from('projects')
        .select('id')
        .eq('id', projectId)
        .eq('owner_id', userId)
        .eq('deleted', false)
        .maybeSingle();
    return Boolean(data);
}

function computeValidationTier(m: any): 'GOLD' | 'SILVER' | 'BRONZE' {
    const priority = m.interest_tag_priority ? Number(m.interest_tag_priority) : null;
    const engagement = m.engagement_score ? Number(m.engagement_score) : 0;
    const hasFeedback = Boolean(m.feedback_text && m.feedback_text.trim().length > 0);
    const hasExplicitIntent = Boolean(m.interested_at || m.has_explicit_intent);
    const hasOccupation = Boolean(m.occupation && m.occupation.trim().length > 0);
    const qCount = m.question_count ? Number(m.question_count) : 0;

    const isHighPriority = priority !== null && priority <= 2; // Priority 1 (Pilot Users) or 2 (Investment)
    const isMediumPriority = priority !== null && priority <= 3; // Priority 3 (Crowdfunding)

    // ===== 1. GOLD TIER (Hardest — No score-only shortcut) =====
    // Path A: High-priority tag (1 or 2) + explicit intent + written feedback + 3+ chatbot questions
    if (isHighPriority && hasExplicitIntent && hasFeedback && qCount >= 3) {
        return 'GOLD';
    }
    // Path B: Any priority + explicit intent + written feedback + 3+ chatbot questions + occupation
    if (hasExplicitIntent && hasFeedback && qCount >= 3 && hasOccupation) {
        return 'GOLD';
    }

    // ===== 2. SILVER TIER (Requires explicit intent in all paths) =====
    // Path A: High priority (1 or 2) + explicit intent + (written feedback OR 2+ chatbot questions)
    if (isHighPriority && hasExplicitIntent && (hasFeedback || qCount >= 2)) {
        return 'SILVER';
    }
    // Path B: Medium priority (1, 2, or 3) + explicit intent + written feedback + 1+ chatbot questions
    if (isMediumPriority && hasExplicitIntent && hasFeedback && qCount >= 1) {
        return 'SILVER';
    }
    // Path C: Engagement score >= 65 (requires 4+ distinct signals)
    if (engagement >= 65) {
        return 'SILVER';
    }

    // ===== 3. BRONZE TIER (Easy catch-all) =====
    return 'BRONZE';
}

export class AudienceController {

    async getAudience(req: Request, res: Response) {
        try {
            const { projectId } = req.params;

            const { data: members, error } = await supabase
                .from('audience_members')
                .select('*')
                .eq('project_id', projectId)
                .order('last_interaction_at', { ascending: false });

            if (error) throw error;

            const result = (members || []).map(m => ({
                id: m.id,
                name: m.name,
                email: m.email,
                occupation: m.occupation || null,
                personaType: m.persona_type || null,
                confidenceScore: m.confidence_score || null,
                engagementScore: m.engagement_score || null,
                feedbackSummary: m.feedback_text ? m.feedback_text.substring(0, 100) : null,
                interestOtherText: m.interest_other_text || null,
                interestTagLabel: m.interest_tag_label || null,
                firstInteractionAt: m.first_interaction_at,
                lastInteractionAt: m.last_interaction_at,
                questionCount: 0,
            }));

            res.json({ members: result, count: result.length });
        } catch (error) {
            console.error('[AudienceController] getAudience error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    }

    async submitPublicFeedback(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const { name, email, occupation, feedbackText } = req.body;
            const rawText = (feedbackText || req.body.text || req.body.comment || req.body.feedback || '').trim();
            const rawSource = req.body.feedbackSource || req.body.source || 'Comment';

            // Public viewing stays open, but posting Comments requires a signed-in user
            if (String(rawSource).toLowerCase() === 'comment') {
                const authUser = await resolveAuthenticatedUser(req);
                if (!authUser) {
                    return res.status(401).json({ error: 'Please sign in to leave a comment.' });
                }
            }

            console.log('[AudienceController] submitPublicFeedback:', {
                projectId,
                name,
                email: email ? email.substring(0, 5) + '...' : 'none',
                feedbackSource: rawSource,
            });

            const visibleProject = await PublicVisibilityService.getPublicProjectIfVisible(projectId);
            if (!visibleProject) {
                return res.status(404).json({ error: 'Spotlight project not found' });
            }

            const resolvedEmail = email || `anon-${Date.now()}@unknown.com`;
            const resolvedName = name || 'Anonymous';
            const now = new Date().toISOString();

            const { data: existing, error: findError } = await supabase
                .from('audience_members')
                .select('*')
                .eq('project_id', projectId)
                .eq('email', resolvedEmail)
                .maybeSingle();

            if (findError) {
                console.error('[AudienceController] Error finding existing member:', findError);
            }

            if (existing) {
                const merged = addFeedback({ text: existing.feedback_text, source: existing.feedback_source }, rawText, rawSource);

                const currentScore = existing.engagement_score ? Number(existing.engagement_score) : 20;
                const newScore = Math.min(currentScore + 20, 100);

                const { error: updateError } = await supabase
                    .from('audience_members')
                    .update({
                        name: resolvedName !== 'Anonymous' ? resolvedName : (existing.name || resolvedName),
                        occupation: occupation || existing.occupation || null,
                        feedback_text: merged.text,
                        feedback_source: merged.source,
                        feedback_submitted_at: now,
                        last_interaction_at: now,
                        engagement_score: newScore,
                    })
                    .eq('id', existing.id);
                if (updateError) {
                    console.error('[AudienceController] Error updating member:', updateError);
                }
            } else {
                const { error: insertError } = await supabase
                    .from('audience_members')
                    .insert({
                        id: randomUUID(),
                        project_id: projectId,
                        name: resolvedName,
                        email: resolvedEmail,
                        occupation: occupation || null,
                        feedback_text: rawText || null,
                        feedback_source: rawSource,
                        feedback_submitted_at: now,
                        first_interaction_at: now,
                        last_interaction_at: now,
                        engagement_score: 30,
                        confidence_score: 0.6,
                    });
                if (insertError) {
                    console.error('[AudienceController] Error inserting member:', insertError);
                } else {
                    console.log('[AudienceController] New audience member created for project', projectId);
                }
            }

            res.json({ success: true, alreadySubmitted: Boolean(existing?.feedback_submitted_at || existing?.feedback_text) });
        } catch (error) {
            console.error('[AudienceController] submitPublicFeedback error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * POST /api/public/projects/:projectId/interest
     * Record audience interest selection from Spotlight "Interested" / "Neesh It" button.
     */
    async recordInterest(req: Request, res: Response) {
        try {
            const projectId = req.params.id || req.params.projectId;
            const { tagId, tagLabel, tagPriority, otherText } = req.body || {};

            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Please sign in to express interest' });
            }
            await AbuseCaseService.assertNotBanned(authUser.id);

            const resolvedEmail = authUser.email || `user-${authUser.id}@neesh.local`;
            const resolvedName = authUser.name || (req.body?.name ? String(req.body.name).trim() : '') || resolvedEmail.split('@')[0] || 'Supporter';
            const now = new Date().toISOString();

            // Verify project is publicly visible (published, not deleted, founder not banned)
            const project = await PublicVisibilityService.getPublicProjectIfVisible(projectId);

            if (!project) {
                return res.status(404).json({ error: 'Spotlight project not found' });
            }

            // Find existing member for this project by user_id or email
            const { data: byUser } = await supabase
                .from('audience_members')
                .select('*')
                .eq('project_id', projectId)
                .eq('requester_user_id', authUser.id)
                .maybeSingle();

            const { data: byEmail, error: findErr } = byUser
                ? { data: byUser, error: null }
                : await supabase
                    .from('audience_members')
                    .select('*')
                    .eq('project_id', projectId)
                    .eq('email', resolvedEmail)
                    .maybeSingle();

            const existing = byUser || byEmail;
            if (findErr) {
                console.error('[AudienceController] Error checking existing member:', findErr);
            }

            const alreadySubmitted = Boolean(existing?.interested_at);
            let memberId = existing?.id;
            const isPilot = (tagPriority === 1) || (tagLabel && String(tagLabel).toLowerCase().includes('pilot'));

            const updatePayload: any = {
                name: resolvedName,
                requester_user_id: authUser.id,
                has_explicit_intent: true,
                explicit_intent_at: existing?.explicit_intent_at || now,
                interest_tag_id: tagId || existing?.interest_tag_id || 'reel_interest',
                interest_tag_label: tagLabel || existing?.interest_tag_label || 'Interested',
                interest_tag_priority: tagPriority !== undefined ? Number(tagPriority) : (existing?.interest_tag_priority ?? 2),
                interest_other_text: otherText ? String(otherText).trim() : (existing?.interest_other_text || null),
                interested_at: existing?.interested_at || now,
                last_interaction_at: now,
                engagement_score: Math.max(existing?.engagement_score || 0, tagPriority === 1 ? 75 : 50),
                confidence_score: Math.max(existing?.confidence_score || 0, 0.7),
                ...(isPilot ? { in_pilot_cohort: true, pilot_enrolled_at: existing?.pilot_enrolled_at || now } : {})
            };

            if (existing) {
                const { error: updateErr } = await supabase
                    .from('audience_members')
                    .update(updatePayload)
                    .eq('id', existing.id);

                if (updateErr) {
                    console.error('[AudienceController] Error updating interest:', updateErr);
                    return res.status(500).json({ error: 'Failed to update interest' });
                }
            } else {
                memberId = randomUUID();
                const insertPayload = {
                    id: memberId,
                    project_id: projectId,
                    email: resolvedEmail,
                    first_interaction_at: now,
                    ...updatePayload
                };

                const { error: insertErr } = await supabase
                    .from('audience_members')
                    .insert(insertPayload);

                if (insertErr) {
                    console.error('[AudienceController] Error inserting interest:', insertErr);
                    return res.status(500).json({ error: 'Failed to record interest' });
                }
            }

            const { count } = await supabase
                .from('audience_members')
                .select('*', { count: 'exact', head: true })
                .eq('project_id', projectId)
                .not('interested_at', 'is', null);

            const tier = computeValidationTier({
                ...existing,
                ...updatePayload
            });

            if (project.owner_id && !alreadySubmitted) {
                await InAppNotificationService.notify({
                    userId: project.owner_id,
                    kind: 'NEW_LEAD',
                    title: `New interest in ${project.title || 'your Spotlight'}`,
                    body: `${resolvedName} expressed interest (${tagLabel || 'Interested'}).`,
                    link: `/project/${projectId}`,
                    dedupKey: `new_lead_${memberId}`,
                });
            }

            return res.json({
                memberId,
                validationTier: tier,
                count: count || 1,
                interested: true,
                accessStatus: existing?.access_status || 'NONE',
                message: alreadySubmitted ? 'Interest updated successfully!' : 'Interest recorded successfully!',
                alreadySubmitted
            });

        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[AudienceController] recordInterest error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * GET /api/public/projects/:projectId/interest-count
     */
    async getInterestCount(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const visible = await PublicVisibilityService.getPublicProjectIfVisible(projectId);
            if (!visible) {
                return res.status(404).json({ error: 'Spotlight project not found' });
            }

            const { count, error } = await supabase
                .from('audience_members')
                .select('*', { count: 'exact', head: true })
                .eq('project_id', projectId)
                .not('interested_at', 'is', null);

            if (error) {
                console.error('[AudienceController] Error getting interest count:', error);
                return res.json({ count: 0 });
            }

            return res.json({ count: count || 0 });
        } catch (error) {
            console.error('[AudienceController] getInterestCount error:', error);
            return res.json({ count: 0 });
        }
    }

    /**
     * GET /api/public/projects/:projectId/check-interest
     * H5: Ignores any email query param; answers strictly for the signed-in user (empty when logged out).
     */
    async checkUserInterest(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const authUser = await resolveAuthenticatedUser(req);

            if (!authUser?.id) {
                return res.json({
                    alreadySubmitted: false,
                    interested: false,
                    accessStatus: 'NONE',
                    accessMessage: null,
                    accessLink: null,
                    tagLabel: null,
                    interestTagLabel: null,
                    hasSubmittedFeedback: false,
                    hasFeedback: false
                });
            }

            let member: any = null;
            let error: any = null;
            const byUser = await supabase
                .from('audience_members')
                .select('*')
                .eq('project_id', projectId)
                .eq('requester_user_id', authUser.id)
                .maybeSingle();
            member = byUser.data;
            error = byUser.error;

            if (!member && authUser.email) {
                const byEmail = await supabase
                    .from('audience_members')
                    .select('*')
                    .eq('project_id', projectId)
                    .eq('email', authUser.email)
                    .maybeSingle();
                member = byEmail.data;
                error = byEmail.error;
            }

            if (error || !member) {
                if (error) console.error('[AudienceController] Error checking user interest:', error);
                return res.json({
                    alreadySubmitted: false,
                    interested: false,
                    accessStatus: 'NONE',
                    accessMessage: null,
                    accessLink: null,
                    tagLabel: null,
                    interestTagLabel: null,
                    hasSubmittedFeedback: false,
                    hasFeedback: false
                });
            }

            const hasInterest = Boolean(member.interested_at || member.interest_tag_label || member.has_explicit_intent);
            const hasFb = Boolean(member.feedback_text || member.feedback_submitted_at);
            const isAccepted = member.access_status === 'ACCEPTED';

            return res.json({
                alreadySubmitted: hasInterest,
                interested: hasInterest,
                accessStatus: member.access_status || 'NONE',
                accessMessage: isAccepted ? (member.access_message || null) : null,
                accessLink: isAccepted ? (member.access_link || null) : null,
                tagId: member.interest_tag_id || null,
                interestTagId: member.interest_tag_id || null,
                tagLabel: member.interest_tag_label || null,
                interestTagLabel: member.interest_tag_label || null,
                tagPriority: member.interest_tag_priority ?? null,
                otherText: member.interest_other_text || null,
                interestOtherText: member.interest_other_text || null,
                hasSubmittedFeedback: hasFb,
                hasFeedback: hasFb,
                // Only the form answers, so the page can fill the form again.
                feedbackText: splitFeedback(member.feedback_text, member.feedback_source).form || null,
                feedbackSubmittedAt: member.feedback_submitted_at || null,
                occupation: member.occupation || null,
                name: member.name || null,
                inPilotCohort: Boolean(member.in_pilot_cohort)
            });
        } catch (error) {
            console.error('[AudienceController] checkUserInterest error:', error);
            return res.json({
                alreadySubmitted: false,
                interested: false,
                accessStatus: 'NONE',
                accessMessage: null,
                accessLink: null,
                tagLabel: null,
                interestTagLabel: null,
                hasSubmittedFeedback: false,
                hasFeedback: false
            });
        }
    }

    /**
     * GET /api/projects/:projectId/validated-buyers
     */
    async getValidatedBuyers(req: Request, res: Response) {
        try {
            const { projectId } = req.params;

            const { data: members, error } = await supabase
                .from('audience_members')
                .select('*')
                .eq('project_id', projectId)
                .order('last_interaction_at', { ascending: false });

            if (error) {
                console.error('[AudienceController] Error fetching validated buyers:', error);
                return res.status(500).json({ error: 'Failed to fetch buyers' });
            }

            // Fetch question counts per member for tier computation
            const { data: questionRows } = await supabase
                .from('audience_questions')
                .select('member_id')
                .eq('project_id', projectId);

            const questionCountMap: Record<string, number> = {};
            (questionRows || []).forEach((q: any) => {
                if (q.member_id) {
                    questionCountMap[q.member_id] = (questionCountMap[q.member_id] || 0) + 1;
                }
            });

            const filter = String(req.query.filter || 'ALL').toUpperCase().trim();
            const rawFiltered = (members || [])
                .filter(m => Boolean(m.interested_at || m.has_explicit_intent || m.feedback_text || (m.access_status && m.access_status !== 'NONE')));

            const filtered = rawFiltered.filter((m: any) => {
                const acc = String(m.access_status || 'NONE').toUpperCase();
                if (filter === 'ACCEPTED') return acc === 'ACCEPTED';
                if (filter === 'DECLINED') return acc === 'DECLINED';
                if (filter === 'NEW') return acc === 'NONE' || acc === 'REQUESTED';
                return true;
            });

            const memberIds = filtered.map((m: any) => m.id);
            const chatMap = new Map<string, string>();
            if (memberIds.length > 0) {
                const { data: chats } = await supabase
                    .from('access_chats')
                    .select('id, audience_member_id')
                    .in('audience_member_id', memberIds);
                for (const c of chats || []) {
                    chatMap.set(String(c.audience_member_id), String(c.id));
                }
            }

            const requesterIds = Array.from(
                new Set(filtered.map((m: any) => m.requester_user_id).filter(Boolean))
            ) as string[];
            const explorerByUserId = new Map<string, { displayName: string | null; username: string | null }>();
            const userById = new Map<string, { name: string | null }>();
            if (requesterIds.length > 0) {
                const [{ data: epRows }, { data: uRows }] = await Promise.all([
                    supabase
                        .from('explorer_profiles')
                        .select('user_id, username, display_name')
                        .in('user_id', requesterIds),
                    supabase
                        .from('users')
                        .select('id, name')
                        .in('id', requesterIds),
                ]);
                for (const ep of epRows || []) {
                    if (ep.user_id) {
                        explorerByUserId.set(String(ep.user_id), {
                            displayName: ep.display_name || null,
                            username: ep.username || null,
                        });
                    }
                }
                for (const u of uRows || []) {
                    if (u.id) userById.set(String(u.id), { name: u.name || null });
                }
            }

            const buyers = filtered.map(m => {
                // Inject question_count for tier computation
                const enrichedMember = { ...m, question_count: questionCountMap[m.id] || 0 };
                const tier = computeValidationTier(enrichedMember);
                const emailPrefix = String(m.email || '').split('@')[0]?.trim() || '';
                const exp = m.requester_user_id ? explorerByUserId.get(String(m.requester_user_id)) : undefined;
                const usr = m.requester_user_id ? userById.get(String(m.requester_user_id)) : undefined;
                const rawMemberName = m.name && m.name.trim() && m.name.trim() !== emailPrefix ? m.name.trim() : null;
                const displayName = exp?.displayName || usr?.name || rawMemberName || 'Neesh Explorer';
                return {
                    id: m.id,
                    name: displayName,
                    explorerUsername: exp?.username || null,
                    email: m.email,
                    occupation: m.occupation || null,
                    validationTier: tier,
                    engagementScore: m.engagement_score || 30,
                    hasExplicitIntent: Boolean(m.has_explicit_intent || m.interested_at),
                    interestTagLabel: m.interest_tag_label || null,
                    interestTagPriority: m.interest_tag_priority || null,
                    interestOtherText: m.interest_other_text || null,
                    lastInteractionAt: m.last_interaction_at || m.interested_at || null,
                    inPilotCohort: Boolean(m.in_pilot_cohort),
                    pilotEnrolledAt: m.pilot_enrolled_at || null,
                    accessStatus: m.access_status || 'NONE',
                    accessNote: m.access_note || null,
                    founderNote: m.founder_note || null,
                    accessChatId: chatMap.get(String(m.id)) || null,
                    accessMessage: m.access_status === 'ACCEPTED' ? (m.access_message || null) : null,
                    accessLink: m.access_status === 'ACCEPTED' ? (m.access_link || null) : null,
                    accessRequestedAt: m.access_requested_at || null,
                    accessDecidedAt: m.access_decided_at || null,
                };
            });

            const goldCount = buyers.filter(b => b.validationTier === 'GOLD').length;
            const silverCount = buyers.filter(b => b.validationTier === 'SILVER').length;
            const bronzeCount = buyers.filter(b => b.validationTier === 'BRONZE').length;
            const pendingAccessCount = buyers.filter(b => b.accessStatus === 'REQUESTED').length;

            return res.json({
                buyers,
                goldCount,
                silverCount,
                bronzeCount,
                pendingAccessCount,
                totalValidated: buyers.length,
                total: buyers.length,
                summary: { gold: goldCount, silver: silverCount, bronze: bronzeCount }
            });
        } catch (error) {
            console.error('[AudienceController] getValidatedBuyers error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * POST /api/projects/:id/request-access
     * G6: Explorer requests access from reel or Spotlight.
     */
    async requestAccess(req: Request, res: Response) {
        try {
            const projectId = req.params.id || req.params.projectId;
            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Please sign in to request access' });
            }
            await AbuseCaseService.assertNotBanned(authUser.id);

            const project = await PublicVisibilityService.getPublicProjectIfVisible(projectId);

            if (!project) {
                return res.status(404).json({ error: 'Spotlight project not found' });
            }

            if (project.owner_id === authUser.id) {
                return res.status(400).json({ error: 'Project owner already has full access' });
            }
            await SafetyEnforcementService.assertNotBlocked(authUser.id, project.owner_id, 'request access to this Spotlight');

            const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : null;
            const resolvedEmail = authUser.email || `user-${authUser.id}@neesh.local`;
            const now = new Date().toISOString();

            const { data: byUser } = await supabase
                .from('audience_members')
                .select('*')
                .eq('project_id', projectId)
                .eq('requester_user_id', authUser.id)
                .maybeSingle();

            const { data: byEmail } = byUser
                ? { data: byUser }
                : await supabase
                    .from('audience_members')
                    .select('*')
                    .eq('project_id', projectId)
                    .eq('email', resolvedEmail)
                    .maybeSingle();

            const existing = byUser || byEmail;
            if (existing?.access_status === 'ACCEPTED') {
                return res.json({ memberId: existing.id, accessStatus: 'ACCEPTED', alreadyAccepted: true });
            }
            if (existing?.access_status === 'REQUESTED') {
                // H6: Repeat request while REQUESTED changes nothing and sends no email
                return res.json({ memberId: existing.id, accessStatus: 'REQUESTED', alreadyRequested: true });
            }
            if (existing?.access_status === 'DECLINED') {
                // H6: DECLINED stays declined unless the founder explicitly changes it
                return res.status(409).json({
                    error: 'Your access request was declined by the founder',
                    memberId: existing.id,
                    accessStatus: 'DECLINED',
                });
            }

            let memberId = existing?.id;
            if (existing) {
                const { error: updErr } = await supabase
                    .from('audience_members')
                    .update({
                        requester_user_id: authUser.id,
                        name: existing.name || authUser.name,
                        has_explicit_intent: true,
                        access_status: 'REQUESTED',
                        access_note: note ?? existing.access_note ?? null,
                        access_requested_at: existing.access_requested_at || now,
                        last_interaction_at: now,
                    })
                    .eq('id', existing.id);
                if (updErr) {
                    return res.status(500).json({ error: 'Failed to save access request' });
                }
            } else {
                memberId = randomUUID();
                const { error: insErr } = await supabase
                    .from('audience_members')
                    .insert({
                        id: memberId,
                        project_id: projectId,
                        requester_user_id: authUser.id,
                        name: authUser.name,
                        email: resolvedEmail,
                        has_explicit_intent: true,
                        interest_tag_id: 'access_request',
                        interest_tag_label: 'Access Request',
                        interest_tag_priority: 2,
                        access_status: 'REQUESTED',
                        access_note: note,
                        access_requested_at: now,
                        first_interaction_at: now,
                        last_interaction_at: now,
                        engagement_score: 60,
                        confidence_score: 0.75,
                    });
                if (insErr) {
                    return res.status(500).json({ error: 'Failed to submit access request' });
                }
            }

            // Notify project owner
            try {
                if (project.owner_id) {
                    const { data: ownerRow } = await supabase
                        .from('users')
                        .select('email')
                        .eq('id', project.owner_id)
                        .maybeSingle();
                    let ownerEmail = ownerRow?.email || null;
                    if (!ownerEmail) {
                        const { data: authOwner } = await supabase.auth.admin.getUserById(project.owner_id);
                        ownerEmail = authOwner?.user?.email || null;
                    }
                    if (ownerEmail) {
                        await NotificationService.send({
                            userId: project.owner_id,
                            recipientEmail: ownerEmail,
                            type: 'ACCESS_REQUEST_RECEIVED',
                            data: {
                                projectId,
                                projectTitle: project.title,
                                requesterName: authUser.name,
                                requesterEmail: resolvedEmail,
                                note: note || '',
                            },
                        });
                    }
                    await InAppNotificationService.notify({
                        userId: project.owner_id,
                        kind: 'ACCESS_REQUEST_RECEIVED',
                        title: `${authUser.name} requested access to ${project.title || 'your Spotlight'}`,
                        body: note ? String(note).slice(0, 140) : 'Open Audience Inbox to accept or decline.',
                        link: `/project/${projectId}`,
                        dedupKey: `access_req_${memberId}`,
                    });
                }
            } catch (notifyErr) {
                console.warn('[AudienceController] Access request email failed (non-blocking):', notifyErr);
            }

            return res.json({ memberId, accessStatus: 'REQUESTED' });
        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[AudienceController] requestAccess error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * GET /api/projects/:id/access-status
     */
    async getAccessStatus(req: Request, res: Response) {
        try {
            const projectId = req.params.id || req.params.projectId;
            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const { data: byUser } = await supabase
                .from('audience_members')
                .select('id, access_status, access_message, access_link, interested_at')
                .eq('project_id', projectId)
                .eq('requester_user_id', authUser.id)
                .maybeSingle();

            const member = byUser || (authUser.email
                ? (await supabase
                    .from('audience_members')
                    .select('id, access_status, access_message, access_link, interested_at')
                    .eq('project_id', projectId)
                    .eq('email', authUser.email)
                    .maybeSingle()).data
                : null);

            const isAccepted = member?.access_status === 'ACCEPTED';
            return res.json({
                memberId: member?.id || null,
                accessStatus: member?.access_status || 'NONE',
                accessMessage: isAccepted ? (member?.access_message || null) : null,
                accessLink: isAccepted ? (member?.access_link || null) : null,
                interested: Boolean(member?.interested_at),
            });
        } catch (error) {
            console.error('[AudienceController] getAccessStatus error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * POST /api/projects/:id/access-requests/:memberId/decide
     * G6: Owner founder accepts or declines an Explorer's access request.
     */
    async decideAccessRequest(req: Request, res: Response) {
        try {
            const projectId = req.params.id || req.params.projectId;
            const { memberId } = req.params;
            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const { data: project, error: projErr } = await supabase
                .from('projects')
                .select('id, owner_id, title')
                .eq('id', projectId)
                .maybeSingle();

            if (projErr || !project) {
                return res.status(404).json({ error: 'Project not found' });
            }
            if (project.owner_id !== authUser.id) {
                return res.status(403).json({ error: 'Forbidden: Only the project owner can decide access requests' });
            }

            const rawDecision = String(req.body?.decision || '').toUpperCase().trim();
            if (rawDecision !== 'ACCEPT' && rawDecision !== 'DECLINE') {
                return res.status(400).json({ error: 'decision must be ACCEPT or DECLINE' });
            }

            const { data: targetMember, error: memberFetchErr } = await supabase
                .from('audience_members')
                .select('*')
                .eq('id', memberId)
                .eq('project_id', projectId)
                .maybeSingle();

            if (memberFetchErr || !targetMember) {
                return res.status(404).json({ error: 'Access request record not found' });
            }
            // H6: Founder can only decide a request that was actually made
            if (!targetMember.access_status || targetMember.access_status === 'NONE') {
                return res.status(409).json({ error: 'Cannot decide access for a member who has not requested access' });
            }

            let accessMessage: string | null = null;
            let accessLink: string | null = null;
            if (rawDecision === 'ACCEPT') {
                // H7: Accepting requires a private message (1–500 chars) + optional https:// link
                accessMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
                if (!accessMessage) {
                    return res.status(400).json({ error: 'A private message is required when accepting access (1–500 characters)' });
                }
                if (accessMessage.length > 500) {
                    return res.status(400).json({ error: 'Private message must be 500 characters or fewer' });
                }
                const rawLink = typeof req.body?.link === 'string' ? req.body.link.trim() : '';
                if (rawLink) {
                    if (!/^https:\/\/\S+$/i.test(rawLink)) {
                        return res.status(400).json({ error: 'Optional access link must start with https://' });
                    }
                    try {
                        const parsed = new URL(rawLink);
                        if (parsed.protocol !== 'https:') {
                            return res.status(400).json({ error: 'Optional access link must start with https://' });
                        }
                    } catch {
                        return res.status(400).json({ error: 'Optional access link must be a valid https:// URL' });
                    }
                    accessLink = rawLink;
                }
            }

            const nextStatus = rawDecision === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED';
            const now = new Date().toISOString();

            const { data: updated, error: updErr } = await supabase
                .from('audience_members')
                .update({
                    access_status: nextStatus,
                    access_message: nextStatus === 'ACCEPTED' ? accessMessage : null,
                    access_link: nextStatus === 'ACCEPTED' ? accessLink : null,
                    access_decided_at: now,
                    access_decided_by: authUser.id,
                    last_interaction_at: now,
                })
                .eq('id', memberId)
                .eq('project_id', projectId)
                .select('*')
                .maybeSingle();

            if (updErr || !updated) {
                return res.status(404).json({ error: 'Access request record not found' });
            }

            let accessChatId: string | null = null;
            if (nextStatus === 'ACCEPTED') {
                accessChatId = await AccessChatController.ensureChatForAcceptedMember(updated, project);
            }

            try {
                if (updated.requester_user_id) {
                    await InAppNotificationService.notify({
                        userId: updated.requester_user_id,
                        kind: 'ACCESS_REQUEST_DECIDED',
                        title: nextStatus === 'ACCEPTED'
                            ? `Access accepted for ${project.title}`
                            : `Access update for ${project.title}`,
                        body: nextStatus === 'ACCEPTED'
                            ? 'The founder accepted your request. Open chat to connect.'
                            : 'Your access request was declined.',
                        link: '/dashboard/explorer',
                        dedupKey: `access_dec_${updated.id}_${nextStatus}`,
                    });
                }
                if (updated.email) {
                    await NotificationService.send({
                        userId: updated.requester_user_id || undefined,
                        recipientEmail: updated.email,
                        type: 'ACCESS_REQUEST_DECIDED',
                        data: {
                            projectId,
                            projectTitle: project.title,
                            decision: nextStatus,
                        },
                    });
                }
            } catch (notifyErr) {
                console.warn('[AudienceController] Access decision email failed (non-blocking):', notifyErr);
            }

            return res.json({
                memberId: updated.id,
                accessStatus: updated.access_status,
                accessMessage: updated.access_message || null,
                accessLink: updated.access_link || null,
                accessDecidedAt: updated.access_decided_at,
                accessChatId,
            });
        } catch (error) {
            console.error('[AudienceController] decideAccessRequest error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * PUT /api/projects/:projectId/leads/:memberId/note
     * Item 15: Founder adds/edits a private note on a lead.
     */
    async saveLeadNote(req: Request, res: Response) {
        try {
            const { projectId, memberId } = req.params;
            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const { data: proj } = await supabase
                .from('projects')
                .select('id, owner_id')
                .eq('id', projectId)
                .maybeSingle();

            if (!proj) return res.status(404).json({ error: 'Project not found' });
            if (proj.owner_id !== authUser.id) {
                return res.status(403).json({ error: 'Forbidden: Only project owner can update lead notes' });
            }

            const note = String(req.body?.note || '').trim().slice(0, 1000);
            const { data: updated, error } = await supabase
                .from('audience_members')
                .update({ founder_note: note || null, last_interaction_at: new Date().toISOString() })
                .eq('id', memberId)
                .eq('project_id', projectId)
                .select('id, founder_note')
                .maybeSingle();

            if (error || !updated) {
                return res.status(404).json({ error: 'Lead record not found' });
            }

            return res.json({ memberId: updated.id, founderNote: updated.founder_note || null });
        } catch (err) {
            console.error('[AudienceController] saveLeadNote error:', err);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * GET /api/projects/:projectId/leads/export.csv
     * Item 15: Formula-safe CSV export of the founder's own leads.
     */
    async exportLeadsCsv(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const { data: proj } = await supabase
                .from('projects')
                .select('id, owner_id, slug')
                .eq('id', projectId)
                .maybeSingle();

            if (!proj) return res.status(404).json({ error: 'Project not found' });
            if (proj.owner_id !== authUser.id) {
                return res.status(403).json({ error: 'Forbidden: Only project owner can export leads' });
            }

            const { data: members, error } = await supabase
                .from('audience_members')
                .select('*')
                .eq('project_id', projectId)
                .order('last_interaction_at', { ascending: false });

            if (error) {
                return res.status(500).json({ error: 'Failed to export leads' });
            }

            const neutralizeCsvCell = (raw: unknown): string => {
                let s = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
                // Neutralize spreadsheet formula triggers (=, +, -, @, tab, CR) even after leading whitespace
                if (/^[\s]*[=+\-@\t\r]/.test(s)) {
                    s = `'${s}`;
                }
                return `"${s.replace(/"/g, '""')}"`;
            };

            const header = ['Name', 'Email', 'Tier', 'Interest', 'Access Status', 'Founder Note', 'Last Interaction'];
            const rows = (members || [])
                .filter((m: any) => Boolean(m.interested_at || m.has_explicit_intent || m.feedback_text || (m.access_status && m.access_status !== 'NONE')))
                .map((m: any) => [
                    neutralizeCsvCell(m.name || 'Neesh Explorer'),
                    neutralizeCsvCell(m.email || ''),
                    neutralizeCsvCell(computeValidationTier(m)),
                    neutralizeCsvCell(m.interest_tag_label || m.interest_other_text || ''),
                    neutralizeCsvCell(m.access_status || 'NONE'),
                    neutralizeCsvCell(m.founder_note || ''),
                    neutralizeCsvCell(m.last_interaction_at || m.interested_at || ''),
                ].join(','));

            const csvContent = [header.join(','), ...rows].join('\r\n');
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="leads-${proj.slug || projectId}.csv"`);
            return res.status(200).send(csvContent);
        } catch (err) {
            console.error('[AudienceController] exportLeadsCsv error:', err);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * GET /api/audience/:memberId
     * Get detailed audience member profile with questions and feedback
     */
    async getMemberDetail(req: Request, res: Response) {
        try {
            const { memberId } = req.params;

            const { data: member, error: memberErr } = await supabase
                .from('audience_members')
                .select('*')
                .eq('id', memberId)
                .single();

            // Same answer for a missing person and someone else's audience, so ids cannot be tested.
            if (memberErr || !member || !(await ownsProject(req.user?.id, member.project_id))) {
                return res.status(404).json({ error: 'Audience member not found' });
            }

            // Fetch questions asked by this member
            const { data: questions } = await supabase
                .from('audience_questions')
                .select('*')
                .eq('audience_member_id', memberId)
                .order('asked_at', { ascending: false });

            const formattedQuestions = (questions || []).map(q => ({
                id: q.id,
                questionText: q.question_text,
                chatbotAnswer: q.chatbot_answer,
                customAdminAnswer: q.custom_admin_answer,
                status: q.status || (q.custom_admin_answer ? 'answered' : 'unanswered'),
                askedAt: q.asked_at,
                answeredAt: q.answered_at,
                respondedAt: q.responded_at
            }));

            return res.json({
                id: member.id,
                name: member.name,
                email: member.email,
                occupation: member.occupation || null,
                personaType: member.persona_type || null,
                confidenceScore: member.confidence_score || null,
                engagementScore: member.engagement_score || null,
                feedbackText: member.feedback_text || null,
                feedbackSource: member.feedback_source || null,
                feedbackSubmittedAt: member.feedback_submitted_at || null,
                firstInteractionAt: member.first_interaction_at,
                lastInteractionAt: member.last_interaction_at,
                questions: formattedQuestions
            });
        } catch (error) {
            console.error('[AudienceController] getMemberDetail error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * PUT /api/audience/questions/:questionId/answer
     * Answer a question (Reply & Notify flow)
     */
    async answerQuestion(req: Request, res: Response) {
        try {
            const { questionId } = req.params;
            const { answer } = req.body;

            if (!answer || typeof answer !== 'string' || !answer.trim()) {
                return res.status(400).json({ error: 'Answer cannot be empty' });
            }

            const { data: asked } = await supabase
                .from('audience_questions')
                .select('*')
                .eq('id', questionId)
                .maybeSingle();
            // Older databases keep only the person on a question, newer ones also the startup.
            const memberId = asked?.member_id || asked?.audience_member_id;
            const { data: asker } = !asked?.project_id && memberId
                ? await supabase.from('audience_members').select('project_id').eq('id', memberId).maybeSingle()
                : { data: null };
            if (!(await ownsProject(req.user?.id, asked?.project_id || asker?.project_id))) {
                return res.status(404).json({ error: 'Question not found' });
            }

            const now = new Date().toISOString();

            const { data: question, error: qErr } = await supabase
                .from('audience_questions')
                .update({
                    custom_admin_answer: answer.trim(),
                    status: 'answered',
                    responded_at: now,
                    answered_at: now
                })
                .eq('id', questionId)
                .select()
                .single();

            if (qErr || !question) {
                return res.status(404).json({ error: 'Question not found' });
            }

            return res.json({
                questionId,
                status: 'answered',
                respondedAt: now
            });
        } catch (error) {
            console.error('[AudienceController] answerQuestion error:', error);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }

    /**
     * GET /api/projects/:projectId/spotlight-analytics
     * Item 23: Honest founder analytics — exact DB counts without artificial inflation.
     */
    async getSpotlightAnalytics(req: Request, res: Response) {
        try {
            const { projectId } = req.params;

            const [{ data: project }, { data: members }, { count: followsCountRaw }, { count: visitorQuestionsCount }, { count: chatbotCount }] = await Promise.all([
                supabase
                    .from('projects')
                    .select('pitch_view_count')
                    .eq('id', projectId)
                    .maybeSingle(),
                supabase
                    .from('audience_members')
                    .select('id, interested_at, access_status, feedback_text, feedback_submitted_at')
                    .eq('project_id', projectId),
                supabase
                    .from('startup_follows')
                    .select('id', { count: 'exact', head: true })
                    .eq('project_id', projectId),
                supabase
                    .from('spotlight_visitor_questions')
                    .select('id', { count: 'exact', head: true })
                    .eq('project_id', projectId),
                supabase
                    .from('chatbot_questions')
                    .select('id', { count: 'exact', head: true })
                    .eq('project_id', projectId),
            ]);

            const pitchViews = project?.pitch_view_count ? Number(project.pitch_view_count) : 0;
            const memberList = members || [];
            const interestClicks = memberList.filter(m => Boolean(m.interested_at)).length;
            const accessRequestsCount = memberList.filter(m =>
                m.access_status === 'REQUESTED' || m.access_status === 'ACCEPTED' || m.access_status === 'DECLINED'
            ).length;
            const feedbackSubmissions = memberList.filter(m => Boolean((m.feedback_text && m.feedback_text.trim()) || m.feedback_submitted_at)).length;
            const followsCount = followsCountRaw || 0;

            const memberIds = memberList.map(m => m.id);
            let audQCount = 0;
            if (memberIds.length > 0) {
                const { count } = await supabase
                    .from('audience_questions')
                    .select('*', { count: 'exact', head: true })
                    .in('audience_id', memberIds);
                audQCount = count || 0;
            }

            // A question sent on to the founder was asked in the chatbot first, so the two are not added up.
            const chatbotInteractions = audQCount + Math.max(chatbotCount || 0, visitorQuestionsCount || 0);

            return res.json({
                pitchViews,
                spotlightOpens: pitchViews,
                chatbotInteractions,
                interestClicks,
                accessRequestsCount,
                followsCount,
                feedbackSubmissions,
                totalViews: pitchViews,
                uniqueViews: pitchViews,
                interestedClicks: interestClicks,
                conversionRate: pitchViews > 0 ? Math.round((interestClicks / pitchViews) * 100) : 0,
                history: []
            });
        } catch (error) {
            console.error('[AudienceController] getSpotlightAnalytics error:', error);
            return res.status(500).json({ error: 'Failed to load spotlight analytics' });
        }
    }

    /**
     * POST /api/public/projects/:projectId/ask-founder
     * Item 20: When the RAG chatbot lacks an answer, visitor can send the question to the founder.
     */
    async askFounderFromSpotlight(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const visible = await PublicVisibilityService.getPublicProjectIfVisible(projectId);
            if (!visible) {
                return res.status(404).json({ error: 'Spotlight not found' });
            }

            const actor = await resolveAuthenticatedUser(req);
            if (actor) {
                await AbuseCaseService.assertNotBanned(actor.id);
            }

            const rawQuestion = String(req.body?.question || req.body?.query || '').trim();
            if (!rawQuestion || rawQuestion.length < 4 || rawQuestion.length > 1000) {
                return res.status(400).json({ error: 'Question must be between 4 and 1000 characters' });
            }

            const visitorName = actor?.name || String(req.body?.visitorName || 'Spotlight Visitor').trim().slice(0, 80);

            const { data: saved, error: insErr } = await supabase
                .from('spotlight_visitor_questions')
                .insert({
                    project_id: projectId,
                    visitor_user_id: actor?.id || null,
                    visitor_name: visitorName,
                    question: rawQuestion,
                    status: 'OPEN',
                })
                .select('*')
                .single();

            if (insErr || !saved) {
                return res.status(500).json({ error: 'Failed to send question to founder' });
            }

            try {
                await InAppNotificationService.notify({
                    userId: visible.owner_id,
                    kind: 'SPOTLIGHT_QUESTION',
                    title: `Unanswered visitor question on ${visible.title || 'your Spotlight'}`,
                    body: `${visitorName} asked: "${rawQuestion.slice(0, 140)}"`,
                    link: `/project/${projectId}`,
                    dedupKey: `spotlight_q_${saved.id}`,
                });
            } catch { }

            return res.status(201).json({ success: true, question: saved });
        } catch (error: any) {
            if (error instanceof HuddleError) {
                return res.status(error.statusCode).json({ error: error.message });
            }
            console.error('[AudienceController] askFounderFromSpotlight error:', error);
            return res.status(500).json({ error: 'Failed to send question to founder' });
        }
    }

    /**
     * POST /api/public/projects/:projectId/record-pitch-view
     */
    async recordPitchView(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const visible = await PublicVisibilityService.getPublicProjectIfVisible(projectId);
            if (!visible) {
                return res.status(404).json({ error: 'Project not found' });
            }

            const current = visible.pitch_view_count ? Number(visible.pitch_view_count) : 0;
            await supabase
                .from('projects')
                .update({ pitch_view_count: current + 1 })
                .eq('id', projectId);

            return res.json({ success: true, pitchViews: current + 1 });
        } catch (error) {
            console.error('[AudienceController] recordPitchView error:', error);
            return res.status(500).json({ error: 'Failed to record pitch view' });
        }
    }

    /**
     * J13: GET /api/projects/:projectId/visitor-questions
     * Founder lists unanswered & answered visitor questions from the Spotlight chatbot.
     */
    async listVisitorQuestions(req: Request, res: Response) {
        try {
            const { projectId } = req.params;
            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const { data: project } = await supabase
                .from('projects')
                .select('id, owner_id')
                .eq('id', projectId)
                .maybeSingle();

            if (!project || project.owner_id !== authUser.id) {
                return res.status(403).json({ error: 'Only the Spotlight owner can view visitor questions' });
            }

            const { data, error } = await supabase
                .from('spotlight_visitor_questions')
                .select('*')
                .eq('project_id', projectId)
                .order('created_at', { ascending: false })
                .limit(100);

            if (error) {
                return res.status(500).json({ error: 'Failed to load visitor questions' });
            }

            return res.json({ questions: data || [] });
        } catch (error) {
            console.error('[AudienceController] listVisitorQuestions error:', error);
            return res.status(500).json({ error: 'Failed to load visitor questions' });
        }
    }

    /**
     * J13: POST /api/projects/:projectId/visitor-questions/:questionId/reply
     * Founder replies to a visitor question and optionally adds the Q&A to the Knowledge Base.
     */
    async replyVisitorQuestion(req: Request, res: Response) {
        try {
            const { projectId, questionId } = req.params;
            const authUser = await resolveAuthenticatedUser(req);
            if (!authUser) {
                return res.status(401).json({ error: 'Authentication required' });
            }

            const { data: project } = await supabase
                .from('projects')
                .select('id, owner_id, title')
                .eq('id', projectId)
                .maybeSingle();

            if (!project || project.owner_id !== authUser.id) {
                return res.status(403).json({ error: 'Only the Spotlight owner can reply to visitor questions' });
            }

            const answer = String(req.body?.answer || '').trim();
            const addToKb = req.body?.addToKb === true;
            if (answer.length < 2 || answer.length > 2000) {
                return res.status(400).json({ error: 'Answer must be between 2 and 2000 characters' });
            }

            const { data: qRow } = await supabase
                .from('spotlight_visitor_questions')
                .select('*')
                .eq('id', questionId)
                .eq('project_id', projectId)
                .maybeSingle();

            if (!qRow) {
                return res.status(404).json({ error: 'Visitor question not found' });
            }

            let addedDocumentId: string | null = null;
            if (addToKb) {
                const docId = randomUUID();
                const qaContent = `Q: ${qRow.question}\nA: ${answer}`;
                const { data: docRow, error: docErr } = await supabase
                    .from('documents')
                    .insert({
                        id: docId,
                        project_id: projectId,
                        document_group_id: randomUUID(),
                        uploaded_by: authUser.id,
                        original_filename: `FAQ - ${String(qRow.question || 'Question').slice(0, 48)}.txt`,
                        storage_path: `inline/${projectId}/${docId}.txt`,
                        content: qaContent,
                        mime_type: 'text/plain',
                        version: 1,
                        is_active: true,
                        source_type: 'TEXT',
                        index_status: 'PROCESSING',
                    })
                    .select('id')
                    .single();
                if (!docErr && docRow?.id) {
                    addedDocumentId = docRow.id;
                    // Without this the chatbot would not find the new answer.
                    await spotlightRagService.indexDocument(docRow.id);
                } else {
                    console.warn('[AudienceController] addToKb document insert failed:', docErr?.message);
                }
            }

            const nowIso = new Date().toISOString();
            const { data: updated, error: updErr } = await supabase
                .from('spotlight_visitor_questions')
                .update({
                    answer,
                    answered_at: nowIso,
                    answered_by: authUser.id,
                    status: 'ANSWERED',
                    added_to_kb: Boolean(addedDocumentId),
                    added_document_id: addedDocumentId,
                })
                .eq('id', questionId)
                .select('*')
                .single();

            if (updErr || !updated) {
                return res.status(500).json({ error: 'Failed to save reply' });
            }

            if (qRow.visitor_user_id) {
                await InAppNotificationService.notify({
                    userId: qRow.visitor_user_id,
                    senderUserId: authUser.id,
                    kind: 'SPOTLIGHT_QUESTION_ANSWERED',
                    title: `${project.title || 'Founder'} answered your question`,
                    body: answer.slice(0, 140),
                    link: `/p/${projectId}`,
                    dedupKey: `spotlight_q_ans_${questionId}`,
                });
            }

            return res.json({
                success: true,
                question: updated,
                addedToKb: Boolean(addedDocumentId),
                addedDocumentId,
            });
        } catch (error) {
            console.error('[AudienceController] replyVisitorQuestion error:', error);
            return res.status(500).json({ error: 'Failed to save reply' });
        }
    }
}

