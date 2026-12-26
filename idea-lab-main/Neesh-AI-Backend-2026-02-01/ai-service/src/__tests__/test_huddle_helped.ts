import './testEnv';
import assert from 'assert';
import { Request, Response } from 'express';
import {
  HELPED_UNDO_WINDOW_MS,
  HelpedError,
  HelpedService,
  HelpedStoreAdapter,
} from '../services/HelpedService';
import { HelpedController } from '../controllers/HelpedController';
import { NotificationService } from '../services/NotificationService';
import { requireHuddlesEnabled } from '../config/featureFlags';

interface MockDb {
  nowMs: number;
  sparks: Map<string, { id: string; founder_id: string }>;
  explorers: Map<string, { id: string; user_id: string; email: string; assists_count: number }>;
  interactions: Map<
    string,
    { id: string; spark_id: string | null; explorer_id: string; interaction_type: string }
  >;
  helpedTaps: Map<
    string,
    { id: string; interaction_id: string; founder_id: string; explorer_id: string; change_note: string; created_at_ms: number; undone_at_ms: number | null }
  >;
}

function createMockDb(): MockDb {
  return {
    nowMs: 1_700_000_000_000,
    sparks: new Map([
      ['spk-1', { id: 'spk-1', founder_id: 'founder-1' }],
    ]),
    explorers: new Map([
      ['exp-1', { id: 'exp-1', user_id: 'explorer-user-1', email: 'priya@example.com', assists_count: 10 }],
      ['exp-self', { id: 'exp-self', user_id: 'founder-1', email: 'founder@example.com', assists_count: 0 }],
    ]),
    interactions: new Map([
      ['int-organic', { id: 'int-organic', spark_id: 'spk-1', explorer_id: 'exp-1', interaction_type: 'ORGANIC' }],
      ['int-paid', { id: 'int-paid', spark_id: 'spk-1', explorer_id: 'exp-1', interaction_type: 'PAID' }],
      ['int-self', { id: 'int-self', spark_id: 'spk-1', explorer_id: 'exp-self', interaction_type: 'ORGANIC' }],
      ['int-undo-late', { id: 'int-undo-late', spark_id: 'spk-1', explorer_id: 'exp-1', interaction_type: 'ORGANIC' }],
    ]),
    helpedTaps: new Map(),
  };
}

function createTransactionalAdapter(db: MockDb): HelpedStoreAdapter {
  return {
    async tapHelped(founderUserId: string, interactionId: string, changeNote?: string) {
      const cleanNote = String(changeNote || '').replace(/[\r\n]+/g, ' ').trim();
      if (cleanNote.length < 10 || cleanNote.length > 200) {
        return { ok: false, status: 400, code: 'INVALID_CHANGE_NOTE', message: 'What I will change note must be 10-200 chars' };
      }
      const interaction = db.interactions.get(interactionId);
      if (!interaction) {
        return { ok: false, status: 404, code: 'INTERACTION_NOT_FOUND', message: 'Interaction not found' };
      }
      if (interaction.interaction_type !== 'ORGANIC' || !interaction.spark_id) {
        return { ok: false, status: 400, code: 'NOT_ORGANIC_SPARK_COMMENT', message: 'Must be ORGANIC Spark comment' };
      }
      const spark = db.sparks.get(interaction.spark_id);
      if (!spark || spark.founder_id !== founderUserId) {
        return { ok: false, status: 403, code: 'NOT_SPARK_OWNER', message: 'Only Spark owner can tap Helped' };
      }
      const explorer = db.explorers.get(interaction.explorer_id);
      if (!explorer) {
        return { ok: false, status: 404, code: 'EXPLORER_NOT_FOUND', message: 'Explorer not found' };
      }
      if (explorer.user_id === founderUserId) {
        return { ok: false, status: 403, code: 'SELF_TAP_FORBIDDEN', message: 'Founder and Explorer cannot be same user' };
      }
      if (db.helpedTaps.has(interactionId)) {
        return { ok: false, status: 409, code: 'ALREADY_HELPED', message: 'Already tapped Helped' };
      }

      const tapId = `tap-${db.helpedTaps.size + 1}`;
      db.helpedTaps.set(interactionId, {
        id: tapId,
        interaction_id: interactionId,
        founder_id: founderUserId,
        explorer_id: explorer.id,
        change_note: cleanNote,
        created_at_ms: db.nowMs,
        undone_at_ms: null,
      });
      explorer.assists_count += 1;

      return {
        ok: true,
        status: 201,
        tapId,
        interactionId,
        explorerId: explorer.id,
        explorerUserId: explorer.user_id,
        explorerEmail: explorer.email,
        assistsCount: explorer.assists_count,
      };
    },

    async undoHelped(founderUserId: string, interactionId: string) {
      const tap = db.helpedTaps.get(interactionId);
      if (!tap) {
        return { ok: false, status: 404, code: 'HELPED_NOT_FOUND', message: 'No Helped tap found' };
      }
      if (tap.founder_id !== founderUserId) {
        return { ok: false, status: 403, code: 'NOT_SPARK_OWNER', message: 'Only owner can undo' };
      }
      if (tap.undone_at_ms !== null) {
        return { ok: false, status: 409, code: 'ALREADY_UNDONE', message: 'Already undone' };
      }
      if (db.nowMs - tap.created_at_ms > HELPED_UNDO_WINDOW_MS) {
        return { ok: false, status: 409, code: 'UNDO_WINDOW_EXPIRED', message: '10-minute undo window expired' };
      }
      tap.undone_at_ms = db.nowMs;
      const explorer = db.explorers.get(tap.explorer_id)!;
      explorer.assists_count = Math.max(0, explorer.assists_count - 1);

      return {
        ok: true,
        status: 200,
        tapId: tap.id,
        interactionId,
        explorerId: tap.explorer_id,
        assistsCount: explorer.assists_count,
      };
    },
  };
}

function mockRes() {
  const out = { statusCode: 200, body: null as any };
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
  const db = createMockDb();
  HelpedService.setStoreAdapter(createTransactionalAdapter(db));
  NotificationService.sentNotificationsLog = [];
  let passed = 0;

  try {
    // 1. Feature flag off returns 404
    delete process.env.HUDDLES_ENABLED;
    const flagRes = mockRes();
    let flagNextCalled = false;
    requireHuddlesEnabled({} as Request, flagRes.res, () => {
      flagNextCalled = true;
    });
    assert.strictEqual(flagNextCalled, false);
    assert.strictEqual(flagRes.out.statusCode, 404);
    passed++;
    console.log('[PASS] Feature flag off blocks endpoint with 404');

    const VALID_NOTE = 'Updating hero copy and adding a shorter signup step.';

    // 2. Non-owner tap returns 403
    const nonOwnerRes = mockRes();
    await HelpedController.tap(
      { user: { id: 'founder-other', email: 'other@x.com', role: 'FOUNDER' }, params: { id: 'int-organic' }, body: { changeNote: VALID_NOTE } } as unknown as Request,
      nonOwnerRes.res
    );
    assert.strictEqual(nonOwnerRes.out.statusCode, 403);
    passed++;
    console.log('[PASS] Non-owner tap rejected with 403');

    // 3. Self-tap (same user as Explorer) returns 403
    const selfRes = mockRes();
    await HelpedController.tap(
      { user: { id: 'founder-1', email: 'f@x.com', role: 'FOUNDER' }, params: { id: 'int-self' }, body: { changeNote: VALID_NOTE } } as unknown as Request,
      selfRes.res
    );
    assert.strictEqual(selfRes.out.statusCode, 403);
    passed++;
    console.log('[PASS] Self-tap (founder == explorer) rejected with 403');

    // 4. Non-ORGANIC interaction rejected with 400
    const nonOrganicRes = mockRes();
    await HelpedController.tap(
      { user: { id: 'founder-1', email: 'f@x.com', role: 'FOUNDER' }, params: { id: 'int-paid' }, body: { changeNote: VALID_NOTE } } as unknown as Request,
      nonOrganicRes.res
    );
    assert.strictEqual(nonOrganicRes.out.statusCode, 400);
    passed++;
    console.log('[PASS] Non-ORGANIC interaction rejected with 400');

    // 5. Valid tap -> 201, assists_count increments, HELPED notification sent
    const tapRes = mockRes();
    await HelpedController.tap(
      { user: { id: 'founder-1', email: 'f@x.com', role: 'FOUNDER' }, params: { id: 'int-organic' }, body: { changeNote: VALID_NOTE } } as unknown as Request,
      tapRes.res
    );
    assert.strictEqual(tapRes.out.statusCode, 201);
    assert.strictEqual(tapRes.out.body.assistsCount, 11);
    assert.strictEqual(db.explorers.get('exp-1')!.assists_count, 11);
    await new Promise((r) => setTimeout(r, 100));
    assert.strictEqual(NotificationService.sentNotificationsLog.length, 1);
    assert.strictEqual(NotificationService.sentNotificationsLog[0].type, 'HELPED');
    assert.strictEqual(NotificationService.sentNotificationsLog[0].to, 'priya@example.com');
    passed++;
    console.log('[PASS] Valid tap increments assists_count to 11 and dispatches HELPED notification');

    // 6. Duplicate tap -> 409, assists_count unchanged
    const dupRes = mockRes();
    await HelpedController.tap(
      { user: { id: 'founder-1', email: 'f@x.com', role: 'FOUNDER' }, params: { id: 'int-organic' }, body: { changeNote: VALID_NOTE } } as unknown as Request,
      dupRes.res
    );
    assert.strictEqual(dupRes.out.statusCode, 409);
    assert.strictEqual(db.explorers.get('exp-1')!.assists_count, 11);
    passed++;
    console.log('[PASS] Duplicate tap rejected with 409 (assists_count unchanged)');

    // 7. Undo within 10 minutes (at +5 min) -> 200, assists_count decrements
    db.nowMs += 5 * 60 * 1000;
    const undoOkRes = mockRes();
    await HelpedController.undo(
      { user: { id: 'founder-1', email: 'f@x.com', role: 'FOUNDER' }, params: { id: 'int-organic' } } as unknown as Request,
      undoOkRes.res
    );
    assert.strictEqual(undoOkRes.out.statusCode, 200);
    assert.strictEqual(undoOkRes.out.body.assistsCount, 10);
    assert.strictEqual(db.explorers.get('exp-1')!.assists_count, 10);
    passed++;
    console.log('[PASS] Undo within 10 minutes succeeds and decrements assists_count to 10');

    // 8. Second tap after undo is NOT allowed -> 409
    const retapRes = mockRes();
    await HelpedController.tap(
      { user: { id: 'founder-1', email: 'f@x.com', role: 'FOUNDER' }, params: { id: 'int-organic' }, body: { changeNote: VALID_NOTE } } as unknown as Request,
      retapRes.res
    );
    assert.strictEqual(retapRes.out.statusCode, 409);
    assert.strictEqual(db.explorers.get('exp-1')!.assists_count, 10);
    passed++;
    console.log('[PASS] Second tap after undo rejected with 409');

    // 9. Undo after 10 minutes -> 409, assists_count stays incremented
    await HelpedService.tap('founder-1', 'int-undo-late', VALID_NOTE);
    assert.strictEqual(db.explorers.get('exp-1')!.assists_count, 11);
    db.nowMs += 10 * 60 * 1000 + 1;
    let lateCode = 0;
    try {
      await HelpedService.undo('founder-1', 'int-undo-late');
    } catch (err) {
      assert.ok(err instanceof HelpedError);
      lateCode = err.statusCode;
    }
    assert.strictEqual(lateCode, 409);
    assert.strictEqual(db.explorers.get('exp-1')!.assists_count, 11);
    passed++;
    console.log('[PASS] Undo after 10 minutes rejected with 409 (assists_count stays 11)');

    console.log(`\nALL_HUDDLE_HELPED_TESTS_PASSED (${passed} assertions)`);
  } finally {
    HelpedService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
