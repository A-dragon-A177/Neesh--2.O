import './testEnv';
import assert from 'assert';
import {
  ALLOWED_TRANSITIONS,
  HuddleError,
  HuddleEventRecord,
  HuddleRow,
  HuddleService,
  HuddleState,
  HuddleStateStoreAdapter,
  TERMINAL_HUDDLE_STATES,
} from '../services/HuddleService';

interface MockStateDb {
  huddles: Map<string, HuddleRow>;
  events: HuddleEventRecord[];
  explorerUsers: Map<string, string>;
}

function makeHuddle(id: string, state: HuddleState): HuddleRow {
  return {
    id,
    kind: 'HUDDLE',
    founder_id: 'founder-1',
    explorer_id: 'exp-1',
    spark_id: 'spk-1',
    source_interaction_id: null,
    domain_id: 'dom-1',
    message: 'Need GTM advice',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: null,
    agreed_duration_minutes: null,
    starts_at: null,
    closes_at: null,
    pay_by: null,
    paid_at: null,
    founder_msg_count: 0,
    explorer_msg_count: 0,
    state,
    version: 0,
  };
}

function createMemoryStore(db: MockStateDb): HuddleStateStoreAdapter {
  return {
    async getHuddleById(huddleId: string) {
      const row = db.huddles.get(huddleId);
      return row ? { ...row } : null;
    },
    async compareAndSwapState({ huddleId, fromState, toState, expectedVersion, patch }) {
      const row = db.huddles.get(huddleId);
      if (!row || row.kind !== 'HUDDLE' || row.state !== fromState || row.version !== expectedVersion) {
        return null;
      }
      const next: HuddleRow = {
        ...row,
        ...patch,
        state: toState,
        version: expectedVersion + 1,
      };
      db.huddles.set(huddleId, next);
      return { ...next };
    },
    async insertEvent(event: HuddleEventRecord) {
      db.events.push({ ...event, created_at: new Date().toISOString() });
    },
    async getExplorerUserId(explorerId: string) {
      return db.explorerUsers.get(explorerId) || null;
    },
  };
}

async function runTests() {
  const db: MockStateDb = {
    huddles: new Map(),
    events: [],
    explorerUsers: new Map([['exp-1', 'user-exp-1']]),
  };
  HuddleService.setStoreAdapter(createMemoryStore(db));
  let passed = 0;

  try {
    // 1. Walk EVERY allowed transition in ALLOWED_TRANSITIONS
    let edgeCount = 0;
    for (const [fromState, targets] of Object.entries(ALLOWED_TRANSITIONS) as Array<[HuddleState, readonly HuddleState[]]>) {
      for (const toState of targets) {
        const id = `hdl-${fromState}-${toState}`;
        db.huddles.set(id, makeHuddle(id, fromState));
        const res = await HuddleService.transition(id, toState, 'SYSTEM', {}, { testEdge: `${fromState}->${toState}` });
        assert.strictEqual(res.state, toState);
        assert.strictEqual(res.version, 1);
        edgeCount++;
      }
    }
    assert.strictEqual(db.events.length, edgeCount);
    passed++;
    console.log(`[PASS] Walked all ${edgeCount} allowed transitions and logged ${db.events.length} huddle_events`);

    // 2. Confirm repeated transition is an idempotent no-op (no version bump, no extra event)
    const idempId = 'hdl-NEGOTIATING-AGREED';
    const eventsBefore = db.events.length;
    const repeatRes = await HuddleService.transition(idempId, 'AGREED', 'SYSTEM');
    assert.strictEqual(repeatRes.state, 'AGREED');
    assert.strictEqual(repeatRes.version, 1);
    assert.strictEqual(db.events.length, eventsBefore);
    passed++;
    console.log('[PASS] Repeated transition is idempotent no-op');

    // 3. Disallowed transitions throw INVALID_STATE (including from terminal states)
    const negId = 'hdl-bad';
    db.huddles.set(negId, makeHuddle(negId, 'NEGOTIATING'));
    let disallowedCode = '';
    try {
      await HuddleService.transition(negId, 'COMPLETED', 'SYSTEM');
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      disallowedCode = err.code;
    }
    assert.strictEqual(disallowedCode, 'INVALID_STATE');

    for (const term of TERMINAL_HUDDLE_STATES) {
      const termId = `hdl-term-${term}`;
      db.huddles.set(termId, makeHuddle(termId, term));
      let code = '';
      try {
        await HuddleService.transition(termId, 'OPEN', 'SYSTEM');
      } catch (err) {
        assert.ok(err instanceof HuddleError);
        code = err.code;
      }
      assert.strictEqual(code, 'INVALID_STATE');
    }
    passed++;
    console.log('[PASS] Disallowed & terminal-state transitions throw INVALID_STATE');

    // 4. Optimistic locking conflict detection
    const raceId = 'hdl-race';
    db.huddles.set(raceId, makeHuddle(raceId, 'NEGOTIATING'));
    const store = createMemoryStore(db);
    const conflictingAdapter: HuddleStateStoreAdapter = {
      ...store,
      async compareAndSwapState(params) {
        // Simulate another actor moving NEGOTIATING -> DECLINED concurrently
        db.huddles.set(raceId, { ...makeHuddle(raceId, 'DECLINED'), version: 1 });
        return store.compareAndSwapState(params);
      },
    };
    HuddleService.setStoreAdapter(conflictingAdapter);
    let raceErrCode = '';
    try {
      await HuddleService.transition(raceId, 'AGREED', 'FOUNDER');
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      raceErrCode = err.code;
    }
    assert.strictEqual(raceErrCode, 'INVALID_STATE');
    HuddleService.setStoreAdapter(store);
    passed++;
    console.log('[PASS] Optimistic version lock rejects stale concurrent transition');

    // 5. getForParticipant enforces participant-only visibility (404 for strangers)
    const founderView = await HuddleService.getForParticipant(negId, 'founder-1');
    assert.strictEqual(founderView.role, 'FOUNDER');
    const explorerView = await HuddleService.getForParticipant(negId, 'user-exp-1');
    assert.strictEqual(explorerView.role, 'EXPLORER');
    let strangerStatus = 0;
    try {
      await HuddleService.getForParticipant(negId, 'stranger-user');
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      strangerStatus = err.statusCode;
    }
    assert.strictEqual(strangerStatus, 404);
    passed++;
    console.log('[PASS] getForParticipant allows founder/explorer and throws 404 for non-participants');

    // 6. Transition hook fires on actual transition and NOT on idempotent repeat
    let hookCalls = 0;
    const unreg = HuddleService.registerTransitionHook(() => {
      hookCalls++;
    });
    const hookId = 'hdl-hook';
    db.huddles.set(hookId, makeHuddle(hookId, 'SCHEDULED'));
    await HuddleService.transition(hookId, 'OPEN', 'SYSTEM');
    await HuddleService.transition(hookId, 'OPEN', 'SYSTEM');
    assert.strictEqual(hookCalls, 1);
    unreg();
    passed++;
    console.log('[PASS] Transition hook fires once per real state change');

    console.log(`\nALL_HUDDLE_STATE_MACHINE_TESTS_PASSED (${passed} assertions)`);
  } finally {
    HuddleService.clearTransitionHooks();
    HuddleService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
