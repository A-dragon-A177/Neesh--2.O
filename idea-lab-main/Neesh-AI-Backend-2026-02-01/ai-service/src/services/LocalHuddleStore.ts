import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

const STORE_FILE_PATH = path.resolve(__dirname, '../../.v19-local-store.json');

export function isSchemaCacheMissingError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export interface LocalExplorerProfileSeed {
  id: string;
  user_id: string;
  display_name: string;
  domain_id: string;
  domain_name: string;
  role_title: string | null;
  role_company: string | null;
  role_status: 'VERIFIED' | 'SELF_REPORTED' | 'NONE';
  pioneer_grade: string;
  linkedin_verified: boolean;
  paid_huddles_enabled: boolean;
  free_huddles_enabled: boolean;
  fixed_price_only: boolean;
  huddles_count: number;
  prices: Array<{ durationMinutes: number; usualPricePaise: number; floorPaise: number }>;
  availability: Array<{ weekday: number; startMinute: number; endMinute: number }>;
}

const DEFAULT_LOCAL_EXPLORERS: Record<string, LocalExplorerProfileSeed> = {
  'exp-test-001': {
    id: 'exp-test-001',
    user_id: 'u-exp-test-001',
    display_name: 'Priya Sharma (@Priya_PM)',
    domain_id: '11111111-1111-1111-1111-111111111111',
    domain_name: 'SaaS',
    role_title: 'Senior Product Manager',
    role_company: 'Freshworks',
    role_status: 'VERIFIED',
    pioneer_grade: 'PRO',
    linkedin_verified: true,
    paid_huddles_enabled: true,
    free_huddles_enabled: true,
    fixed_price_only: false,
    huddles_count: 6,
    prices: [
      { durationMinutes: 30, usualPricePaise: 49900, floorPaise: 29900 },
      { durationMinutes: 60, usualPricePaise: 99900, floorPaise: 49900 },
    ],
    availability: [{ weekday: 1, startMinute: 1200, endMinute: 1320 }],
  },
  'exp-test-002': {
    id: 'exp-test-002',
    user_id: 'u-exp-test-002',
    display_name: 'Rohan Kulkarni (@Rohan_FinOps)',
    domain_id: '11111111-1111-1111-1111-111111111111',
    domain_name: 'SaaS',
    role_title: 'VP Finance Ops',
    role_company: 'Razorpay',
    role_status: 'VERIFIED',
    pioneer_grade: 'MASTER',
    linkedin_verified: true,
    paid_huddles_enabled: true,
    free_huddles_enabled: true,
    fixed_price_only: false,
    huddles_count: 9,
    prices: [
      { durationMinutes: 30, usualPricePaise: 59900, floorPaise: 29900 },
      { durationMinutes: 60, usualPricePaise: 119900, floorPaise: 59900 },
    ],
    availability: [{ weekday: 2, startMinute: 1200, endMinute: 1320 }],
  },
  'exp-test-003': {
    id: 'exp-test-003',
    user_id: 'u-exp-test-003',
    display_name: 'Ananya Nair (@Ananya_SaaS)',
    domain_id: '11111111-1111-1111-1111-111111111111',
    domain_name: 'SaaS',
    role_title: 'Growth Lead',
    role_company: 'Chargebee',
    role_status: 'SELF_REPORTED',
    pioneer_grade: 'RISING',
    linkedin_verified: true,
    paid_huddles_enabled: true,
    free_huddles_enabled: true,
    fixed_price_only: false,
    huddles_count: 3,
    prices: [{ durationMinutes: 30, usualPricePaise: 39900, floorPaise: 19900 }],
    availability: [],
  },
  'exp-test-004': {
    id: 'exp-test-004',
    user_id: 'u-exp-test-004',
    display_name: 'Vikram Seth (@Vikram_GTM)',
    domain_id: '11111111-1111-1111-1111-111111111111',
    domain_name: 'SaaS',
    role_title: 'Head of Cross-Border GTM',
    role_company: 'Stripe India',
    role_status: 'VERIFIED',
    pioneer_grade: 'PRO',
    linkedin_verified: true,
    paid_huddles_enabled: true,
    free_huddles_enabled: true,
    fixed_price_only: false,
    huddles_count: 4,
    prices: [
      { durationMinutes: 30, usualPricePaise: 79900, floorPaise: 49900 },
      { durationMinutes: 60, usualPricePaise: 149900, floorPaise: 79900 },
    ],
    availability: [],
  },
  'exp-test-005': {
    id: 'exp-test-005',
    user_id: 'u-exp-test-005',
    display_name: 'Leah Menon (@Leah_Strategy)',
    domain_id: '11111111-1111-1111-1111-111111111111',
    domain_name: 'SaaS',
    role_title: 'VP Payments Strategy',
    role_company: 'Pine Labs',
    role_status: 'VERIFIED',
    pioneer_grade: 'ELITE',
    linkedin_verified: true,
    paid_huddles_enabled: true,
    free_huddles_enabled: true,
    fixed_price_only: true,
    huddles_count: 11,
    prices: [
      { durationMinutes: 30, usualPricePaise: 150000, floorPaise: 150000 },
      { durationMinutes: 60, usualPricePaise: 250000, floorPaise: 250000 },
    ],
    availability: [],
  },
};

function readRawStore(): Record<string, any> {
  try {
    if (fs.existsSync(STORE_FILE_PATH)) {
      return JSON.parse(fs.readFileSync(STORE_FILE_PATH, 'utf8'));
    }
  } catch {
    // ignore parse issues
  }
  return {};
}

function writeRawStore(mutator: (raw: Record<string, any>) => void): Record<string, any> {
  const raw = readRawStore();
  if (!Array.isArray(raw.huddles)) raw.huddles = [];
  if (!Array.isArray(raw.huddleOffers)) raw.huddleOffers = [];
  if (!Array.isArray(raw.huddleMessages)) raw.huddleMessages = [];
  if (!Array.isArray(raw.huddleEvents)) raw.huddleEvents = [];
  if (!Array.isArray(raw.huddleConsents)) raw.huddleConsents = [];
  mutator(raw);
  fs.writeFileSync(STORE_FILE_PATH, JSON.stringify(raw, null, 2), 'utf8');
  return raw;
}

export class LocalHuddleStore {
  public static getExplorerSeed(explorerId: string): LocalExplorerProfileSeed | null {
    if (DEFAULT_LOCAL_EXPLORERS[explorerId]) {
      return DEFAULT_LOCAL_EXPLORERS[explorerId];
    }
    const raw = readRawStore();
    const interaction = (raw.interactions || []).find((it: any) => it.explorer_id === explorerId);
    if (!interaction && !explorerId.startsWith('exp-')) {
      return null;
    }
    return {
      id: explorerId,
      user_id: explorerId.startsWith('exp-') ? `user-${explorerId}` : explorerId,
      display_name: interaction?.explorerUsername || explorerId,
      domain_id: '11111111-1111-1111-1111-111111111111',
      domain_name: 'SaaS',
      role_title: 'Domain Pioneer',
      role_company: 'Verified Explorer',
      role_status: 'SELF_REPORTED',
      pioneer_grade: interaction?.explorerGrade || 'SEED',
      linkedin_verified: true,
      paid_huddles_enabled: true,
      free_huddles_enabled: true,
      fixed_price_only: false,
      huddles_count: 0,
      prices: [
        { durationMinutes: 30, usualPricePaise: 49900, floorPaise: 19900 },
        { durationMinutes: 60, usualPricePaise: 99900, floorPaise: 39900 },
      ],
      availability: [],
    };
  }

  public static getExplorerCardBundle(explorerId: string) {
    const seed = this.getExplorerSeed(explorerId);
    if (!seed) return null;

    const raw = readRawStore();
    const assists = Number(raw.assistsCounts?.[explorerId] ?? 0);
    const completedHuddles = (raw.huddles || []).filter(
      (h: any) => h.explorer_id === explorerId && h.state === 'COMPLETED'
    );
    const domainCounts = new Map<string, { domainName: string; count: number }>();
    domainCounts.set(seed.domain_id, {
      domainName: seed.domain_name,
      count: seed.huddles_count + completedHuddles.length,
    });

    const fromPricePaise =
      seed.paid_huddles_enabled && seed.prices.length > 0
        ? Math.min(...seed.prices.map((p) => p.floorPaise))
        : null;

    return {
      displayName: seed.display_name,
      role: {
        title: seed.role_title,
        company: seed.role_company,
        status: seed.role_status,
      },
      assists,
      huddles: seed.huddles_count + completedHuddles.length,
      defaultDomainId: seed.domain_id,
      defaultDomainName: seed.domain_name,
      domainCounts,
      latestReview: null,
      fromPricePaise,
      prices: seed.prices,
      freeHuddles: seed.free_huddles_enabled,
      fixedPriceOnly: seed.fixed_price_only,
      paidHuddles: seed.paid_huddles_enabled,
      showcase: [],
    };
  }

  public static getSparkDomain(sparkId: string): { domainId: string; domainName: string } | null {
    const raw = readRawStore();
    const spark = (raw.sparks || []).find((s: any) => s.id === sparkId);
    if (!spark || !spark.domain_id) return null;
    return {
      domainId: spark.domain_id,
      domainName: spark.domain || 'Startup',
    };
  }

  public static getSparkOfferContext(sparkId: string) {
    const raw = readRawStore();
    const spark = (raw.sparks || []).find((s: any) => s.id === sparkId);
    if (!spark) return null;
    return {
      id: spark.id,
      founder_id: spark.founder_id,
      domain_id: spark.domain_id,
    };
  }

  public static countOpenNegotiations(founderUserId: string): number {
    const raw = readRawStore();
    return (raw.huddles || []).filter(
      (h: any) => h.founder_id === founderUserId && h.state === 'NEGOTIATING'
    ).length;
  }

  public static hasActiveHuddleWithPair(
    founderUserId: string,
    explorerId: string,
    activeStates: readonly string[]
  ): boolean {
    const raw = readRawStore();
    const activeSet = new Set(activeStates);
    return (raw.huddles || []).some(
      (h: any) =>
        h.founder_id === founderUserId &&
        h.explorer_id === explorerId &&
        activeSet.has(h.state)
    );
  }

  public static createHuddleWithInitialOffer(params: {
    huddle: Record<string, any>;
    offer: Record<string, any>;
  }) {
    const huddleId = randomUUID();
    const offerId = randomUUID();
    const nowIso = new Date().toISOString();

    const huddle: Record<string, any> = {
      ...params.huddle,
      id: huddleId,
      version: 0,
      created_at: nowIso,
    };
    const offer: Record<string, any> = {
      ...params.offer,
      id: offerId,
      huddle_id: huddleId,
      created_at: nowIso,
    };

    writeRawStore((raw) => {
      raw.huddles.unshift(huddle);
      raw.huddleOffers.push(offer);
      raw.huddleEvents.push({
        id: randomUUID(),
        huddle_id: huddleId,
        from_state: null,
        to_state: 'NEGOTIATING',
        actor: 'FOUNDER',
        meta: {
          round: 1,
          pricePaise: String(offer.price_paise),
          durationMinutes: offer.duration_minutes,
        },
        created_at: nowIso,
      });
    });

    return { huddle, offer };
  }

  public static getHuddleById(huddleId: string) {
    const raw = readRawStore();
    return (raw.huddles || []).find((h: any) => h.id === huddleId) || null;
  }

  public static compareAndSwapState(params: {
    huddleId: string;
    fromState: string;
    toState: string;
    expectedVersion: number;
    patch: Record<string, any>;
  }) {
    let updated: any = null;
    writeRawStore((raw) => {
      const idx = raw.huddles.findIndex((h: any) => h.id === params.huddleId);
      if (idx === -1) return;
      const current = raw.huddles[idx];
      if (current.state !== params.fromState || current.version !== params.expectedVersion) {
        return;
      }
      updated = {
        ...current,
        ...params.patch,
        state: params.toState,
        version: params.expectedVersion + 1,
      };
      raw.huddles[idx] = updated;
    });
    return updated;
  }

  public static insertEvent(event: Record<string, any>) {
    writeRawStore((raw) => {
      raw.huddleEvents.push({
        ...event,
        id: randomUUID(),
        created_at: new Date().toISOString(),
      });
    });
  }

  public static getExplorerUserId(explorerId: string): string | null {
    const seed = this.getExplorerSeed(explorerId);
    return seed ? seed.user_id : null;
  }

  public static getOffersForHuddle(huddleId: string) {
    const raw = readRawStore();
    return (raw.huddleOffers || [])
      .filter((o: any) => o.huddle_id === huddleId)
      .sort((a: any, b: any) => Number(a.round) - Number(b.round));
  }

  public static updateOfferStatus(offerId: string, status: string) {
    writeRawStore((raw) => {
      const o = raw.huddleOffers.find((row: any) => row.id === offerId);
      if (o) o.status = status;
    });
  }

  public static insertCounterOffer(offer: Record<string, any>) {
    const inserted = {
      ...offer,
      id: randomUUID(),
      created_at: new Date().toISOString(),
    };
    writeRawStore((raw) => {
      raw.huddleOffers.push(inserted);
    });
    return inserted;
  }

  public static listHuddlesForUser(userId: string, asRole: 'founder' | 'explorer', tab?: string) {
    const raw = readRawStore();
    let list = (raw.huddles || []).filter((h: any) => {
      if (asRole === 'founder') return h.founder_id === userId;
      const seed = this.getExplorerSeed(h.explorer_id);
      return seed?.user_id === userId || h.explorer_id === userId;
    });

    const normalizedTab = (tab || '').toLowerCase();
    if (normalizedTab === 'offers') {
      list = list.filter((h: any) => ['NEGOTIATING', 'AGREED'].includes(h.state));
    } else if (normalizedTab === 'upcoming') {
      list = list.filter((h: any) => h.state === 'SCHEDULED');
    } else if (normalizedTab === 'open') {
      list = list.filter((h: any) => h.state === 'OPEN');
    } else if (normalizedTab === 'awaiting_note') {
      list = list.filter((h: any) =>
        ['CLOSED_AWAITING_NOTE', 'NOTE_SUBMITTED', 'DISPUTED'].includes(h.state)
      );
    } else if (normalizedTab === 'history') {
      list = list.filter((h: any) =>
        ['COMPLETED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'REFUNDED', 'NOT_COMPLETED'].includes(h.state)
      );
    }

    return list.sort(
      (a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  }

  public static countMessagesForHuddle(huddleId: string): number {
    const raw = readRawStore();
    return (raw.huddleMessages || []).filter((m: any) => m.huddle_id === huddleId).length;
  }

  public static sendMessageTransactional(params: {
    huddleId: string;
    senderId: string;
    body: string;
    now: Date;
  }) {
    let result: any = { ok: false, status: 404, code: 'NOT_FOUND', messageText: 'Huddle not found' };
    writeRawStore((raw) => {
      const idx = raw.huddles.findIndex((h: any) => h.id === params.huddleId);
      if (idx === -1) return;
      const h = raw.huddles[idx];
      const seed = this.getExplorerSeed(h.explorer_id);
      const isFounder = h.founder_id === params.senderId;
      const isExplorer = seed?.user_id === params.senderId;
      if (!isFounder && !isExplorer) {
        result = { ok: false, status: 404, code: 'NOT_FOUND', messageText: 'Not a participant' };
        return;
      }
      if (h.state !== 'OPEN' || (h.closes_at && params.now >= new Date(h.closes_at))) {
        result = { ok: false, status: 409, code: 'CHAT_CLOSED', messageText: 'Huddle chat is closed' };
        return;
      }
      const trimmed = (params.body || '').trim();
      const counted = trimmed.length >= 2;
      const prevF = Number(h.founder_msg_count || 0);
      const prevE = Number(h.explorer_msg_count || 0);
      if (counted) {
        if (isFounder) h.founder_msg_count = prevF + 1;
        else h.explorer_msg_count = prevE + 1;
      }
      const msgRow = {
        id: randomUUID(),
        huddle_id: params.huddleId,
        sender_id: params.senderId,
        body: params.body,
        counted,
        created_at: params.now.toISOString(),
      };
      raw.huddleMessages.push(msgRow);
      result = {
        ok: true,
        status: 201,
        senderRole: isFounder ? 'FOUNDER' : 'EXPLORER',
        founderMsgCount: h.founder_msg_count,
        explorerMsgCount: h.explorer_msg_count,
        prevFounderMsgCount: prevF,
        prevExplorerMsgCount: prevE,
        messageRow: msgRow,
      };
    });
    return result;
  }

  public static listMessages(huddleId: string, before?: string, limit = 50) {
    const raw = readRawStore();
    let msgs = (raw.huddleMessages || []).filter((m: any) => m.huddle_id === huddleId);
    if (before) {
      msgs = msgs.filter((m: any) => m.created_at < before);
    }
    msgs.sort((a: any, b: any) => a.created_at.localeCompare(b.created_at));
    return msgs.slice(-limit);
  }
}
