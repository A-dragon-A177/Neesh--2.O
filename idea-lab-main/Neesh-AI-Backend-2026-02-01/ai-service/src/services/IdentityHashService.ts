import crypto from 'crypto';

const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export class IdentityHashService {
  /**
   * Reads the required IDENTITY_HASH_SECRET from environment.
   * Never falls back to SUPABASE_SERVICE_ROLE_KEY or any hardcoded default.
   */
  public static getSecret(): string {
    const raw = (process.env.IDENTITY_HASH_SECRET || '').trim();
    if (!raw || raw.length < 16 || /^your-|placeholder|generate-/i.test(raw)) {
      throw new Error(
        'IDENTITY_HASH_SECRET must be configured (>= 16 chars) before hashing phone or payer identifiers.'
      );
    }
    return raw;
  }

  public static isSha256Hex(value: string | null | undefined): boolean {
    return typeof value === 'string' && SHA256_HEX_RE.test(value.trim());
  }

  public static normalizePhoneDigits(rawPhone: string): string {
    const digits = (rawPhone || '').replace(/\D/g, '');
    if (digits.length < 10) {
      throw new Error('A valid phone number (at least 10 digits) is required.');
    }
    return digits.slice(-10);
  }

  public static hashPhone(rawPhone: string): string {
    const normalized = this.normalizePhoneDigits(rawPhone);
    return crypto.createHmac('sha256', this.getSecret()).update(`phone:${normalized}`).digest('hex');
  }

  public static hashPayer(rawPayerIdentifier: string): string {
    const normalized = (rawPayerIdentifier || '').trim().toLowerCase();
    if (!normalized) {
      throw new Error('Cannot hash an empty payer identifier.');
    }
    return crypto.createHmac('sha256', this.getSecret()).update(`payer:${normalized}`).digest('hex');
  }

  public static hashLinkedIn(rawLinkedinUrl: string): string {
    const clean = (rawLinkedinUrl || '').trim().split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
    const match = clean.match(/linkedin\.com\/in\/([a-z0-9_\-.%]+)/i);
    const key = match?.[1] ? `https://www.linkedin.com/in/${match[1]}` : clean;
    if (!key) {
      throw new Error('Cannot hash an empty LinkedIn identifier.');
    }
    return crypto.createHmac('sha256', this.getSecret()).update(`linkedin:${key}`).digest('hex');
  }
}
