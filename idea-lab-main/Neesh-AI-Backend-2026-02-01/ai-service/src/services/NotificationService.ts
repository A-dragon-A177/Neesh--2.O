/**
 * NEESH V19 NOTIFICATION SERVICE (RESEND INTEGRATION)
 * Reference: NEESH_V19_MASTER_PRD.md (Phase 5, Task 4)
 * 
 * Non-negotiable rules:
 * 1. Non-blocking: failures must never throw or roll back caller transactions.
 * 2. 8 notification types supported.
 * 3. From address: RESEND_FROM_EMAIL, or notifications@neesh.ai
 * 4. Resend API key loaded from RESEND_API_KEY environment variable.
 */

import { Resend } from 'resend';
import { gradeMaxPricePaise } from '../constants/gradeRules';

export type NotificationType =
  | 'SPARK_FIRST_INTERACTION'
  | 'SPRINT_ACTIVATED'
  | 'SPRINT_DAY6_REMINDER'
  | 'GUARANTEE_CLAIMABLE'
  | 'DIRECT_REQUEST_RECEIVED'
  | 'DIRECT_REQUEST_ACCEPTED'
  | 'PIONEER_GRADE_UPGRADED'
  | 'EARNINGS_CREDITED'
  | 'HELPED'
  | 'HUDDLE_OFFER'
  | 'HUDDLE_COUNTER'
  | 'HUDDLE_AGREED_PAY_NOW'
  | 'HUDDLE_PAYMENT_REMINDER'
  | 'HUDDLE_CANCELLED'
  | 'HUDDLE_STARTING_SOON'
  | 'HUDDLE_OPEN'
  | 'HUDDLE_MISSED_CALL'
  | 'NOTE_UNLOCKED'
  | 'NOTE_SUBMITTED'
  | 'NOTE_AUTO_ACCEPT_SOON'
  | 'HUDDLE_COMPLETED'
  | 'HUDDLE_PAID_OUT'
  | 'HUDDLE_REFUNDED'
  | 'HUDDLE_DISPUTE_RESOLVED'
  | 'SHOWCASE_CONSENT_REQUEST'
  | 'DEMOTION_WARNING_DAY1'
  | 'DEMOTION_WARNING_DAY7'
  | 'HUDDLE_OFFER_CLOSED_GRADE_DROP'
  | 'ABUSE_CASE_DECIDED'
  | 'APPEAL_DECIDED'
  | 'COMPLAINT_PAUSED'
  | 'IDENTITY_MATCH_REVIEW'
  | 'SPARK_SPOTLIGHT_ELIGIBLE'
  | 'ACCESS_REQUEST_RECEIVED'
  | 'ACCESS_REQUEST_DECIDED'
  | 'ACCESS_CHAT_MESSAGE'
  | 'COMMENT_ADDED'
  | 'SPARK_INVITE';

export interface SendNotificationParams {
  userId?: string;
  type: NotificationType;
  recipientEmail?: string;
  data: Record<string, any>;
}

/** The address people open from an email. Set FRONTEND_URL on the live server. */
const siteUrl = () => (process.env.FRONTEND_URL || 'https://neeshglobal.com').trim().replace(/\/+$/, '');

/** People type these words, so they must never become part of the page in an email. */
const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export class NotificationService {
  private static resendClient: Resend | null = null;
  private static resendClientKey: string | null = null;
  private static testMockSender:
    | ((params: SendNotificationParams) => Promise<{ success: boolean; id?: string }>)
    | null = null;

  public static setTestMockSender(
    fn: ((params: SendNotificationParams) => Promise<{ success: boolean; id?: string }>) | null
  ): void {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('Test mock mailer can only be enabled when NODE_ENV === "test"');
    }
    this.testMockSender = fn;
  }

  // In-memory test event logger for verification suites
  public static sentNotificationsLog: Array<{
    type: NotificationType;
    to: string;
    subject: string;
    timestamp: Date;
  }> = [];

  private static getClient(): Resend | null {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      this.resendClient = null;
      this.resendClientKey = null;
      return null;
    }
    if (!this.resendClient || this.resendClientKey !== apiKey) {
      this.resendClient = new Resend(apiKey);
      this.resendClientKey = apiKey;
    }
    return this.resendClient;
  }

  /**
   * Main dispatch method. Guaranteed non-blocking.
   */
  public static async send(params: SendNotificationParams): Promise<{ success: boolean; id?: string }> {
    try {
      const { type, recipientEmail, data } = params;
      const targetEmail = (recipientEmail || data?.email || '').trim();
      if (!targetEmail || targetEmail.toLowerCase() === 'user@example.com') {
        console.error(
          `[NotificationService] Missing valid recipient email for ${type}; skipping email dispatch.`
        );
        return { success: false };
      }

      const payload = this.buildEmailPayload(type, data);
      payload.html = payload.html.replace(/href="https:\/\/neesh\.ai\//g, `href="${siteUrl()}/`);
      const { InAppNotificationService } = await import('./InAppNotificationService');
      const prefCheck = await InAppNotificationService.isEmailAllowedForType(params.userId, type);
      if (!prefCheck.allowed) {
        return { success: true, id: `skipped-pref-${Date.now()}` };
      }

      if (!prefCheck.mandatory && prefCheck.unsubscribeToken) {
        const appUrl = siteUrl();
        const unsubUrl = `${appUrl}/unsubscribe?token=${encodeURIComponent(prefCheck.unsubscribeToken)}&category=${encodeURIComponent(prefCheck.category)}`;
        payload.html = `${payload.html}<hr style="border:none;border-top:1px solid #e2e8f0;margin-top:24px;"/><p style="font-size:11px;color:#64748b;">Don't want these emails? <a href="${unsubUrl}">Unsubscribe from this category</a> or <a href="${appUrl}/profile">manage notification settings</a>.</p>`;
      }

      // Log notification event in memory
      this.sentNotificationsLog.push({
        type,
        to: targetEmail,
        subject: payload.subject,
        timestamp: new Date(),
      });

      if (process.env.NODE_ENV === 'test' && this.testMockSender) {
        return await this.testMockSender(params);
      }

      console.log(`[NotificationService] Sending ${type} to ${targetEmail} | Subject: "${payload.subject}"`);

      // While testing, only the people listed here get real email.
      const onlyTo = (process.env.NOTIFY_ONLY_TO || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean);
      if (onlyTo.length && !onlyTo.includes(targetEmail.toLowerCase())) {
        return { success: true, id: `skipped-test-${Date.now()}` };
      }

      const client = this.getClient();
      if (!client) {
        if (type === 'DEMOTION_WARNING_DAY1' || type === 'DEMOTION_WARNING_DAY7') {
          console.warn(`[NotificationService] Email transport unconfigured; ${type} NOT sent.`);
          return { success: false };
        }
        console.warn('[NotificationService] Email transport unconfigured or mock mode. Notification logged.');
        return { success: true, id: `mock-${Date.now()}` };
      }

      // Fire email via Resend
      const result = await client.emails.send({
        from: process.env.RESEND_FROM_EMAIL?.trim() || 'notifications@neesh.ai',
        to: targetEmail,
        subject: payload.subject,
        html: payload.html,
      });

      if ((result as any)?.error) {
        console.error(`[NotificationService] Resend rejected email (${params.type}):`, (result as any).error);
        return { success: false };
      }

      return { success: true, id: result.data?.id };
    } catch (err: any) {
      // Non-blocking catch: log error and never throw
      console.error(`[NotificationService] Non-blocking notification failure (${params.type}):`, err?.message || err);
      return { success: false };
    }
  }

  /**
   * Builds subject and HTML templates for each of the 8 notification types.
   */
  public static buildEmailPayload(type: NotificationType, data: Record<string, any>): { subject: string; html: string } {
    switch (type) {
      case 'SPARK_FIRST_INTERACTION': {
        const domain = data.domain || 'Startup';
        const snippet = (data.content || '').substring(0, 100);
        return {
          subject: 'Your startup just got its first response on Neesh',
          html: `
            <h2>New response in ${domain}</h2>
            <p>A verified Pioneer has reviewed your concept:</p>
            <blockquote style="border-left: 3px solid #6366f1; padding-left: 12px; color: #475569;">"${snippet}..."</blockquote>
            <p><a href="https://neesh.ai/spark/${data.sparkId || ''}">View your Spark & Response →</a></p>
          `,
        };
      }

      case 'SPRINT_ACTIVATED': {
        const endDate = data.endDate || 'in 7 days';
        return {
          subject: 'Your Sprint is live — 7 days, 3 Pioneer interactions guaranteed',
          html: `
            <h2>Your 7-Day Sprint is Active!</h2>
            <p>Sprint end date: <strong>${endDate}</strong></p>
            <p>Pioneer count: <strong>0 / 3</strong></p>
            <p>Remember: If you don't receive at least 3 high-depth Pioneer interactions during your 7-day Sprint, 100% of your credits will be refunded.</p>
            <p><a href="https://neesh.ai/dashboard/founder">Open Founder Dashboard →</a></p>
          `,
        };
      }

      case 'SPRINT_DAY6_REMINDER': {
        const count = data.interactionCount ?? 1;
        return {
          subject: `Your Sprint ends tomorrow — ${count}/3 Pioneer interactions so far`,
          html: `
            <h2>Sprint Day 6 Status Update</h2>
            <p>Your Sprint concludes in 24 hours. Current verified Pioneer interactions: <strong>${count} / 3</strong>.</p>
            <p>Check your dashboard to engage with responding Pioneers.</p>
            <p><a href="https://neesh.ai/dashboard/founder">View Sprint Status →</a></p>
          `,
        };
      }

      case 'GUARANTEE_CLAIMABLE': {
        const deadline = data.claimClosesAt ? new Date(data.claimClosesAt).toLocaleDateString() : 'in 13 days';
        const amount = data.amountUsd || data.amountRupees || 7;
        return {
          subject: `Your Sprint guarantee is ready to claim — deadline ${deadline}`,
          html: `
            <h2>Sprint Guarantee Claim Available</h2>
            <p>Your Sprint concluded with fewer than 3 verified Pioneer interactions.</p>
            <p>You are eligible to claim a full guarantee refund of <strong>$${amount}</strong> back to your Neesh balance.</p>
            <p>Claim window closes: <strong>${deadline}</strong></p>
            <p><a href="https://neesh.ai/sprint/${data.sprintId || ''}">Claim Guarantee Refund Now →</a></p>
          `,
        };
      }

      case 'DIRECT_REQUEST_RECEIVED': {
        const domain = data.domain || 'Domain';
        const snippet = (data.description || data.message || '').substring(0, 100);
        const fee = data.feeRupees || 500;
        return {
          subject: `${domain} founder sent you a direct request`,
          html: `
            <h2>New Direct Request (${domain})</h2>
            <p>A founder has requested your direct review for a fee of <strong>₹${fee}</strong>.</p>
            <blockquote style="border-left: 3px solid #3b82f6; padding-left: 12px; color: #475569;">"${snippet}..."</blockquote>
            <p>You have 48 hours to accept or decline this request.</p>
            <p><a href="https://neesh.ai/dashboard/explorer">Review Request in Dashboard →</a></p>
          `,
        };
      }

      case 'DIRECT_REQUEST_ACCEPTED': {
        const explorerName = data.explorerName || 'A verified Pioneer';
        const fee = data.feeRupees || 500;
        return {
          subject: 'Your request was accepted — get ready to interact',
          html: `
            <h2>Direct Request Accepted</h2>
            <p><strong>${explorerName}</strong> has accepted your request. Fee locked: <strong>₹${fee}</strong>.</p>
            <p>Their detailed feedback will arrive shortly.</p>
            <p><a href="https://neesh.ai/dashboard/founder">View Interaction →</a></p>
          `,
        };
      }

      case 'PIONEER_GRADE_UPGRADED': {
        const newGrade = String(data.newGrade || 'SEED');
        const maxPaise = gradeMaxPricePaise(newGrade);
        const maxLabel = maxPaise > 0n ? `Up to ₹${Number(maxPaise / 100n)}` : 'Free only';
        const feeRange = data.feeRange || maxLabel;
        return {
          subject: `Your Pioneer grade just updated to ${newGrade}`,
          html: `
            <h2>Pioneer Grade Update: ${newGrade}</h2>
            <p>Your Pioneer grade has been updated:</p>
            <ul>
              <li>Grade: <strong>${newGrade}</strong></li>
              <li>Max Huddle Price: <strong>${feeRange}</strong></li>
              ${data.reason ? `<li>Reason: <strong>${data.reason}</strong></li>` : ''}
            </ul>
            <p><a href="https://neesh.ai/dashboard/explorer">View Your Updated Profile →</a></p>
          `,
        };
      }

      case 'EARNINGS_CREDITED': {
        const amount = data.amountRupees || 0;
        const balance = data.balanceRupees || amount;
        return {
          subject: `₹${amount} credited to your Neesh account`,
          html: `
            <h2>Payment Credited</h2>
            <p><strong>₹${amount}</strong> has been credited to your Neesh balance for completing a verified review.</p>
            <p>Current balance: <strong>₹${balance}</strong></p>
            <p><a href="https://neesh.ai/dashboard/wallet">View Wallet & Ledger →</a></p>
          `,
        };
      }

      case 'HELPED': {
        const assistsCount = data.assistsCount ?? 1;
        return {
          subject: 'A founder tapped Helped on your comment (+1 Signature)',
          html: `
            <h2>You earned +1 Signature on Neesh</h2>
            <p>A founder marked your Spark comment as <strong>Helped</strong>.</p>
            <p>Your total Signatures: <strong>${assistsCount}</strong></p>
            <p><a href="https://neesh.ai/dashboard/explorer">View Explorer Dashboard →</a></p>
          `,
        };
      }

      case 'HUDDLE_OFFER': {
        const priceRupees = data.pricePaise ? Math.round(Number(data.pricePaise) / 100) : 0;
        return {
          subject: priceRupees > 0 ? `New ₹${priceRupees} Huddle invite on Neesh` : 'New Free Huddle invite on Neesh',
          html: `
            <h2>New Huddle Offer</h2>
            <p>A founder invited you to a Huddle (${priceRupees > 0 ? `₹${priceRupees}` : 'Free'}).</p>
            ${data.question ? `<blockquote style="border-left:3px solid #0066ff;padding-left:12px;">${esc(data.question)}</blockquote>` : ''}
            <p><a href="https://neesh.ai/huddles/${data.huddleId || ''}">Review Offer →</a></p>
          `,
        };
      }

      case 'HUDDLE_COUNTER': {
        const priceRupees = data.pricePaise ? Math.round(Number(data.pricePaise) / 100) : 0;
        return {
          subject: `Counter-offer received on your Huddle (Round ${data.round || 2})`,
          html: `
            <h2>Huddle Counter-Offer</h2>
            <p>New proposed terms: ${priceRupees > 0 ? `₹${priceRupees}` : 'Free'}.</p>
            <p><a href="https://neesh.ai/huddles/${data.huddleId || ''}">Respond to Counter →</a></p>
          `,
        };
      }

      case 'HUDDLE_AGREED_PAY_NOW': {
        return {
          subject: 'Huddle terms agreed — complete payment to lock your slot',
          html: `
            <h2>Terms Agreed</h2>
            <p>Complete payment before the deadline so your Huddle opens on schedule.</p>
            <p><a href="https://neesh.ai/huddles/${data.huddleId || ''}">Complete Payment →</a></p>
          `,
        };
      }

      case 'HUDDLE_OPEN': {
        return {
          subject: 'Your Neesh Huddle chat is now open',
          html: `
            <h2>Huddle Chat Open</h2>
            <p>Both participants can now message in the Huddle room.</p>
            <p><a href="https://neesh.ai/huddles/${data.huddleId || ''}">Open Huddle Chat →</a></p>
          `,
        };
      }

      case 'HUDDLE_MISSED_CALL': {
        return {
          subject: 'You missed a video call on Neesh',
          html: `
            <h2>You missed a video call</h2>
            <p>Open the Huddle to call back or send a message.</p>
            <p><a href="https://neesh.ai/huddles/${data.huddleId || ''}">Open the Huddle →</a></p>
          `,
        };
      }

      case 'DEMOTION_WARNING_DAY1':
      case 'DEMOTION_WARNING_DAY7': {
        const isDay7 = type === 'DEMOTION_WARNING_DAY7';
        const grade = data.grade || 'SEED';
        const currentRating = Number(data.rating ?? 0).toFixed(2);
        const neededRating = Number(data.demotionLine ?? 0).toFixed(2);
        const reviewDate = data.demotionReviewDate || 'in 14 days';
        return {
          subject: isDay7
            ? `Day 7 final reminder: ${grade} rating check on ${reviewDate}`
            : `Action needed: your ${grade} rating is below ${neededRating}`,
          html: `
            <h2>${isDay7 ? 'Day 7 Rating Warning (Final Reminder)' : 'Day 1 Rating Warning'}</h2>
            <p>Your current rating is <strong>${currentRating}</strong>. To stay at <strong>${grade}</strong>, your rating needs to be at least <strong>${neededRating}</strong>.</p>
            <p><strong>New paid Huddles are paused</strong> while this warning is active (free Huddles and existing Huddles continue as normal).</p>
            <p>Demotion review date: <strong>${reviewDate}</strong>.</p>
            <p><strong>How to recover:</strong> Give clear, tailored feedback on Sparks and free Huddles to raise your rating back to ${neededRating} or higher before the review date.</p>
            <p><a href="https://neesh.ai/dashboard/explorer">Open Explorer Dashboard →</a></p>
          `,
        };
      }

      case 'HUDDLE_OFFER_CLOSED_GRADE_DROP': {
        const priceRupees = data.pricePaise ? Math.round(Number(data.pricePaise) / 100) : 0;
        return {
          subject: 'Open Huddle offer closed after Explorer grade update',
          html: `
            <h2>Unpaid Huddle Offer Closed</h2>
            <p>An open Huddle offer (${priceRupees > 0 ? `₹${priceRupees}` : 'paid'}) was closed because the Explorer's grade maximum changed before payment was agreed.</p>
            <p>You can send a new offer within the current price limit.</p>
          `,
        };
      }

      case 'ABUSE_CASE_DECIDED':
      case 'APPEAL_DECIDED':
      case 'COMPLAINT_PAUSED':
      case 'IDENTITY_MATCH_REVIEW': {
        return {
          subject: `Neesh account notice: ${type.replace(/_/g, ' ').toLowerCase()}`,
          html: `
            <h2>Account Standing Update</h2>
            <p><strong>Status:</strong> ${data.status || type}</p>
            <p><strong>Reason:</strong> ${data.reason || 'Policy or quality review update.'}</p>
            ${data.grade ? `<p><strong>Current grade:</strong> ${data.grade}</p>` : ''}
            ${data.pausedUntil ? `<p><strong>Paid Huddles paused until:</strong> ${data.pausedUntil}</p>` : ''}
          `,
        };
      }

      case 'SPARK_SPOTLIGHT_ELIGIBLE': {
        const startupName = data.startupName || 'Your Spark';
        return {
          subject: `${startupName} is ready for Spotlight on Neesh`,
          html: `
            <h2>${startupName} unlocked Spotlight!</h2>
            <p>5 different Explorers have completed reviews on your Spark.</p>
            <p>Open your Spark page and click <strong>Create your Spotlight</strong> to build your full Spotlight &amp; pitch workspace.</p>
            <p><a href="https://neesh.ai/spark/${data.sparkId || ''}">Open Your Spark →</a></p>
          `,
        };
      }

      case 'ACCESS_REQUEST_RECEIVED': {
        const requesterName = data.requesterName || 'An Explorer';
        const projectTitle = data.projectTitle || 'your Spotlight';
        return {
          subject: `${requesterName} asked for access to ${projectTitle}`,
          html: `
            <h2>New Access Request</h2>
            <p><strong>${requesterName}</strong> (${data.requesterEmail || ''}) requested access to <strong>${projectTitle}</strong>.</p>
            ${data.note ? `<blockquote style="border-left:3px solid #0E7C86;padding-left:12px;">"${data.note}"</blockquote>` : ''}
            <p>Review and accept or decline inside your Audience Inbox.</p>
          `,
        };
      }

      case 'ACCESS_REQUEST_DECIDED': {
        const accepted = data.decision === 'ACCEPTED';
        const projectTitle = data.projectTitle || 'a Spotlight';
        return {
          subject: accepted
            ? `Your access request for ${projectTitle} was accepted`
            : `Update on your access request for ${projectTitle}`,
          html: accepted
            ? `<h2>You were accepted!</h2><p>Your access request for <strong>${projectTitle}</strong> was accepted. Open Neesh to view the founder's message.</p>`
            : `<h2>Access Request Update</h2><p>The founder declined your access request for <strong>${projectTitle}</strong>.</p>`,
        };
      }

      case 'ACCESS_CHAT_MESSAGE': {
        return {
          subject: `New message from ${data.senderName || 'a founder'} on ${data.projectTitle || 'Neesh'}`,
          html: `<p><strong>${data.senderName || 'Someone'}</strong> sent you a private message regarding <strong>${data.projectTitle || 'your Spotlight access'}</strong>.</p><p>Open Neesh to read and reply.</p>`,
        };
      }

      case 'SPARK_INVITE': {
        return {
          subject: `A founder invited you to review ${data.startupName || 'a Spark'}`,
          html: `
            <h2>You are invited to review ${esc(data.startupName || 'a Spark')}</h2>
            <p>${esc(data.message || 'A founder would like your feedback on their Spark.')}</p>
            <p><a href="https://neesh.ai/spark/${data.sparkId || ''}">Open the Spark</a></p>
          `,
        };
      }

      case 'COMMENT_ADDED': {
        return {
          subject: `New comment on ${data.sparkTitle || 'a Spark'}`,
          html: `<p><strong>${data.authorName || 'Someone'}</strong> commented on a Spark discussion on Neesh.</p>`,
        };
      }

      case 'HUDDLE_PAYMENT_REMINDER':
      case 'HUDDLE_CANCELLED':
      case 'HUDDLE_STARTING_SOON':
      case 'NOTE_UNLOCKED':
      case 'NOTE_SUBMITTED':
      case 'NOTE_AUTO_ACCEPT_SOON':
      case 'HUDDLE_COMPLETED':
      case 'HUDDLE_PAID_OUT':
      case 'HUDDLE_REFUNDED':
      case 'HUDDLE_DISPUTE_RESOLVED':
      case 'SHOWCASE_CONSENT_REQUEST': {
        return {
          subject: `Neesh Huddle update: ${type.replace(/_/g, ' ').toLowerCase()}`,
          html: `<p>Huddle update (${type}) for Huddle <strong>${data.huddleId || ''}</strong>.</p>`,
        };
      }

      default:
        return {
          subject: 'Update from Neesh',
          html: '<p>You have a new notification from Neesh.</p>',
        };
    }
  }
}

