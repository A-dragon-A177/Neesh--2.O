import crypto from 'crypto';

export type OtpPurpose = 'SIGNUP' | 'FORGOT_PASSWORD';

interface OtpEntry {
    otp: string;
    createdAt: number;
    purpose: OtpPurpose;
    attempts: number;
    wrongGuesses: number;
}

// The code goes back to the caller only on a developer machine that asks for it.
// Anywhere else that would let a stranger reset another person's password.
const echoCode = () => process.env.OTP_DEV_ECHO === 'true' && process.env.NODE_ENV !== 'production';

export interface OtpResult {
    success: boolean;
    message: string;
    otpCode?: string;
    emailSent?: boolean;
}

class OtpService {
    private otpStore: Map<string, OtpEntry> = new Map();
    private OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
    private MAX_RESEND_ATTEMPTS = 10;
    private MAX_WRONG_GUESSES = 5;
    private RESEND_COOLDOWN_MS = 10 * 1000; // 10 seconds between resends

    private buildKey(email: string, purpose: OtpPurpose): string {
        return `${email.toLowerCase().trim()}:${purpose}`;
    }

    private maskEmail(email: string): string {
        const at = email.indexOf('@');
        if (at <= 2) return email;
        return email.substring(0, 2) + '***' + email.substring(at);
    }

    private generateOtp(): string {
        return crypto.randomInt(100000, 1000000).toString();
    }

    public async generateAndSend(email: string, purpose: OtpPurpose): Promise<OtpResult> {
        const key = this.buildKey(email, purpose);
        const existing = this.otpStore.get(key);

        if (existing) {
            const elapsed = Date.now() - existing.createdAt;
            if (elapsed < this.RESEND_COOLDOWN_MS) {
                return {
                    success: true,
                    message: `We just sent a code to ${this.maskEmail(email)}.`,
                    emailSent: false,
                    ...(echoCode() && { otpCode: existing.otp })
                };
            }
        }

        const otp = this.generateOtp();
        const attempts = existing ? existing.attempts + 1 : 1;

        this.otpStore.set(key, {
            otp,
            createdAt: Date.now(),
            purpose,
            attempts,
            wrongGuesses: 0
        });

        // Send email via Resend if RESEND_API_KEY is configured
        const resendApiKey = process.env.RESEND_API_KEY;
        const resendFrom = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
        const isDummyKey = !resendApiKey || resendApiKey === 'dummy_resend_key' || resendApiKey.trim() === '';

        if (!isDummyKey) {
            try {
                const subject = purpose === 'SIGNUP' ? 'Your Neesh AI code' : 'Your Neesh AI password reset code';
                const htmlBody = `
                    <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 24px; background: #ffffff;">
                        <div style="text-align: center; margin-bottom: 32px;">
                            <h1 style="color: #020617; font-size: 24px; font-weight: 700; margin: 0;">Neesh AI</h1>
                        </div>
                        <div style="background: #E8F3FF; border: 1px solid #BFDCFA; border-radius: 14px; padding: 32px; text-align: center; margin-bottom: 24px;">
                            <p style="color: #020617; font-size: 14px; margin: 0 0 16px;">Your code is</p>
                            <div style="background: #94EB00; border-radius: 12px; padding: 16px; display: inline-block; letter-spacing: 12px; font-size: 32px; font-weight: 700; color: #020617;">
                                ${otp}
                            </div>
                        </div>
                        <p style="color: #666; font-size: 14px; line-height: 1.6; text-align: center;">
                            This code expires in <strong>10 minutes</strong>. Do not share it with anyone.
                        </p>
                    </div>
                `;

                const res = await fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${resendApiKey}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        from: `Neesh AI <${resendFrom}>`,
                        to: [email],
                        subject,
                        html: htmlBody
                    })
                });

                if (!res.ok) {
                    const errText = await res.text();
                    console.warn(`[OtpService] Resend email rejected (${res.status}): ${errText}`);
                    return this.notSent(key, otp);
                } else {
                    console.log(`[OtpService] Code email sent`);
                    return {
                        success: true,
                        message: `Code sent to ${this.maskEmail(email)}.`,
                        emailSent: true,
                        ...(echoCode() && { otpCode: otp })
                    };
                }
            } catch (err: any) {
                console.error(`[OtpService] Error sending email via Resend:`, err?.message || err);
                return this.notSent(key, otp);
            }
        }

        // If no email provider key is configured on server
        console.warn('[OtpService] RESEND_API_KEY is not configured, so no code can be emailed.');
        return this.notSent(key, otp);
    }

    /** The email did not go out. Say so, and drop the code nobody received. */
    private notSent(key: string, otp: string): OtpResult {
        if (echoCode()) {
            return { success: true, message: 'Developer mode: use the code on the page.', otpCode: otp, emailSent: false };
        }
        this.otpStore.delete(key);
        return { success: false, message: 'We could not send the email. Please try again in a minute.', emailSent: false };
    }

    /** Checks a code and drops it after too many wrong guesses. */
    private matches(key: string, entry: OtpEntry, otp: string): boolean {
        if (entry.otp === otp.trim()) return true;
        entry.wrongGuesses += 1;
        if (entry.wrongGuesses >= this.MAX_WRONG_GUESSES) this.otpStore.delete(key);
        return false;
    }

    public verify(email: string, otp: string, purpose: OtpPurpose): OtpResult {
        const key = this.buildKey(email, purpose);
        const entry = this.otpStore.get(key);

        if (!entry) {
            return { success: false, message: 'No code found. Please ask for a new one.' };
        }

        if (Date.now() - entry.createdAt > this.OTP_EXPIRY_MS) {
            this.otpStore.delete(key);
            return { success: false, message: 'This code has expired. Please ask for a new one.' };
        }

        if (entry.purpose !== purpose) {
            return { success: false, message: 'This code cannot be used here.' };
        }

        if (!this.matches(key, entry, otp)) {
            return { success: false, message: 'That code is not right. Please try again.' };
        }

        this.otpStore.delete(key);
        console.log(`[OtpService] Code checked (${purpose})`);
        return { success: true, message: 'Code checked.' };
    }

    public verifyWithoutConsuming(email: string, otp: string, purpose: OtpPurpose): boolean {
        const key = this.buildKey(email, purpose);
        const entry = this.otpStore.get(key);

        if (!entry) return false;
        if (Date.now() - entry.createdAt > this.OTP_EXPIRY_MS) return false;
        if (entry.purpose !== purpose) return false;
        return this.matches(key, entry, otp);
    }

    public consume(email: string, purpose: OtpPurpose): void {
        this.otpStore.delete(this.buildKey(email, purpose));
    }
}

export const otpService = new OtpService();
