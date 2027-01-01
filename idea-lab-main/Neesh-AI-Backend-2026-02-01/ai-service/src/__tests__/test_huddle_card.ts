import './testEnv';
import assert from 'assert';
import { Request, Response } from 'express';
import { ExplorerCardCache } from '../services/ExplorerCardCache';
import {
  CachedExplorerBundle,
  ExplorerCardService,
  ExplorerCardStoreAdapter,
} from '../services/ExplorerCardService';
import { HuddleController } from '../controllers/HuddleController';

function mockRes() {
  const out = { statusCode: 0, body: null as any };
  const res = {
    status(code: number) {
      out.statusCode = code;
      return this;
    },
    json(payload: any) {
      out.body = payload;
      return this;
    },
  } as unknown as Response;
  return { out, res };
}

async function runTests() {
  const origEnv = { ...process.env };
  process.env.HUDDLES_ENABLED = 'true';
  ExplorerCardCache.clearAll();

  let fetchCalls = 0;
  let currentBundle: CachedExplorerBundle = {
    displayName: 'Priya Sharma',
    role: { title: 'Senior PM', company: 'Freshworks', status: 'VERIFIED' },
    assists: 142,
    huddles: 12,
    defaultDomainId: 'dom-saas',
    defaultDomainName: 'B2B SaaS',
    domainCounts: new Map([
      ['dom-saas', { domainName: 'B2B SaaS', count: 7 }],
      ['dom-fintech', { domainName: 'FinTech', count: 2 }],
    ]),
    latestReview: { rating: 5, text: 'Sharpest pricing advice I received.' },
    fromPricePaise: 29900,
    prices: [
      { durationMinutes: 30, usualPricePaise: 49900, floorPaise: 29900 },
      { durationMinutes: 60, usualPricePaise: 99900, floorPaise: 49900 },
    ],
    freeHuddles: true,
    fixedPriceOnly: false,
    paidHuddles: true,
    showcase: [
      {
        found: 'Enterprise seat minimum blocked SMB trials.',
        nextSteps: 'Split self-serve tier below 10 seats.',
        resource: null,
        attribution: 'Founder · B2B SaaS · pre-seed',
        month: '2026-11',
      },
      {
        found: 'Onboarding checklist took 4 steps too many.',
        nextSteps: 'Defer billing setup until workspace creation.',
        resource: 'https://neesh.ai/docs/plg',
        attribution: 'Ravi Kumar · NexaFlow',
        month: '2026-10',
      },
    ],
  };

  const store: ExplorerCardStoreAdapter = {
    async fetchExplorerBaseBundle(explorerId) {
      fetchCalls++;
      if (explorerId === 'exp-none-role') {
        return {
          ...currentBundle,
          role: { title: null, company: null, status: 'NONE' },
        };
      }
      return explorerId === 'exp-1' ? { ...currentBundle } : null;
    },
    async fetchSparkDomain(sparkId) {
      if (sparkId === 'spk-fintech') return { domainId: 'dom-fintech', domainName: 'FinTech' };
      if (sparkId === 'spk-saas') return { domainId: 'dom-saas', domainName: 'B2B SaaS' };
      return null;
    },
  };

  ExplorerCardService.setStoreAdapter(store);
  let passed = 0;

  try {
    // 1. Exact JSON shape & domainHuddles matching viewing Spark's domain
    const t0 = 1_700_000_000_000;
    const cardSaas = await ExplorerCardService.getHuddleCard('exp-1', 'spk-saas', t0);
    assert.strictEqual(fetchCalls, 1);
    assert.strictEqual(cardSaas.displayName, 'Priya Sharma');
    assert.strictEqual(cardSaas.role.status, 'VERIFIED');
    assert.strictEqual(cardSaas.assists, 142);
    assert.strictEqual(cardSaas.huddles, 12);
    assert.deepStrictEqual(cardSaas.domainHuddles, {
      domainId: 'dom-saas',
      domainName: 'B2B SaaS',
      count: 7,
    });
    assert.strictEqual(cardSaas.fromPricePaise, 29900);
    assert.strictEqual(cardSaas.prices.length, 2);
    assert.strictEqual(cardSaas.showcase.length, 2);
    passed++;
    console.log('[PASS] Exact huddle-card JSON shape & domainHuddles for viewing Spark');

    // 2. Cache hit within 60s (even with different sparkId -> resolves right domain count without re-fetching base bundle)
    const cardFintech = await ExplorerCardService.getHuddleCard('exp-1', 'spk-fintech', t0 + 30_000);
    assert.strictEqual(fetchCalls, 1);
    assert.deepStrictEqual(cardFintech.domainHuddles, {
      domainId: 'dom-fintech',
      domainName: 'FinTech',
      count: 2,
    });
    passed++;
    console.log('[PASS] 60s cache keyed by Explorer ID hits within TTL while resolving sparkId domain');

    // 3. Cache invalidation (T10 consent withdrawal) forces fresh read immediately
    currentBundle = { ...currentBundle, showcase: currentBundle.showcase.slice(1) };
    ExplorerCardCache.invalidate('exp-1');
    const afterWithdraw = await ExplorerCardService.getHuddleCard('exp-1', 'spk-saas', t0 + 31_000);
    assert.strictEqual(fetchCalls, 2);
    assert.strictEqual(afterWithdraw.showcase.length, 1);
    passed++;
    console.log('[PASS] Cache invalidation refreshes showcase immediately');

    // 4. Cache expiry after 60s refreshes cleanly
    await ExplorerCardService.getHuddleCard('exp-1', 'spk-saas', t0 + 31_000 + 60_000);
    assert.strictEqual(fetchCalls, 3);
    passed++;
    console.log('[PASS] 60s TTL expiration triggers fresh load');

    // 5. role.status = NONE hides role title/company via HTTP controller
    const resObj = mockRes();
    await HuddleController.getExplorerHuddleCard(
      { params: { id: 'exp-none-role' }, query: {} } as unknown as Request,
      resObj.res
    );
    assert.strictEqual(resObj.out.statusCode, 200);
    assert.deepStrictEqual(resObj.out.body.role, { title: null, company: null, status: 'NONE' });
    passed++;
    console.log('[PASS] role.status=NONE hides role details');

    console.log(`\nALL_HUDDLE_CARD_TESTS_PASSED (${passed} test groups)`);
  } finally {
    process.env = origEnv;
    ExplorerCardCache.clearAll();
    ExplorerCardService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
