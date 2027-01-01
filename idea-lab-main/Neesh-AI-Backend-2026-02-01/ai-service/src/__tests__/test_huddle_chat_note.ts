import './testEnv';
import assert from 'assert';
import { Request, Response } from 'express';
import {
  HuddleError,
  HuddleEventRecord,
  HuddleRow,
  HuddleService,
  HuddleStateStoreAdapter,
} from '../services/HuddleService';
import {
  HuddleChatService,
  HuddleChatStoreAdapter,
  HuddleMessageRow,
} from '../services/HuddleChatService';
import { HuddleController } from '../controllers/HuddleController';

interface MockChatDb {
  huddles: Map<string, HuddleRow>;
  messages: HuddleMessageRow[];
  events: HuddleEventRecord[];
  explorerUsers: Map<string, string>;
  seq: number;
}

function makeOpenHuddle(id: string, now: Date): HuddleRow {
  const closesAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  return {
    id,
    kind: 'HUDDLE',
    founder_id: 'founder-1',
    explorer_id: 'exp-1',
    spark_id: 'spk-1',
    source_interaction_id: null,
    domain_id: 'dom-saas',
    message: 'Discuss GTM',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: now.toISOString(),
    closes_at: closesAt,
    pay_by: null,
    paid_at: now.toISOString(),
    founder_msg_count: 0,
    explorer_msg_count: 0,
    state: 'OPEN',
    version: 2,
  };
}

function attachStores(db: MockChatDb) {
  const stateStore: HuddleStateStoreAdapter = {
    async getHuddleById(huddleId: string) {
      const h = db.huddles.get(huddleId);
      return h ? { ...h } : null;
    },
    async compareAndSwapState({ huddleId, fromState, toState, expectedVersion, patch }) {
      const h = db.huddles.get(huddleId);
      if (!h || h.state !== fromState || h.version !== expectedVersion) return null;
      const next: HuddleRow = { ...h, ...patch, state: toState, version: expectedVersion + 1 };
      db.huddles.set(huddleId, next);
      return { ...next };
    },
    async insertEvent(ev) {
      db.events.push(ev);
    },
    async getExplorerUserId(explorerId: string) {
      return db.explorerUsers.get(explorerId) || null;
    },
  };

  const chatStore: HuddleChatStoreAdapter = {
    async sendMessageTransactional({ huddleId, senderId, body, now }) {
      const h = db.huddles.get(huddleId);
      if (!h) return { ok: false, status: 404, code: 'HUDDLE_NOT_FOUND', messageText: 'Huddle not found' };

      const expUser = db.explorerUsers.get(h.explorer_id);
      let role: 'FOUNDER' | 'EXPLORER';
      if (h.founder_id === senderId) role = 'FOUNDER';
      else if (expUser === senderId) role = 'EXPLORER';
      else return { ok: false, status: 404, code: 'HUDDLE_NOT_FOUND', messageText: 'Huddle not found' };

      if (h.state !== 'OPEN') {
        return { ok: false, status: 409, code: 'CHAT_NOT_OPEN', messageText: 'Huddle chat is not open' };
      }
      if (h.closes_at && now >= new Date(h.closes_at)) {
        return { ok: false, status: 409, code: 'CHAT_CLOSED', messageText: 'Huddle chat window has closed' };
      }

      const counted = body.trim().length >= 2;
      const prevFounder = h.founder_msg_count;
      const prevExplorer = h.explorer_msg_count;
      if (counted) {
        if (role === 'FOUNDER') h.founder_msg_count += 1;
        else h.explorer_msg_count += 1;
      }

      const msg: HuddleMessageRow = {
        id: `msg-${db.seq++}`,
        huddle_id: huddleId,
        sender_id: senderId,
        body,
        counted,
        created_at: new Date(now.getTime() + db.seq * 1000).toISOString(),
      };
      db.messages.push(msg);

      return {
        ok: true,
        status: 201,
        senderRole: role,
        founderMsgCount: h.founder_msg_count,
        explorerMsgCount: h.explorer_msg_count,
        prevFounderMsgCount: prevFounder,
        prevExplorerMsgCount: prevExplorer,
        messageRow: msg,
      };
    },

    async listMessages({ huddleId, before, limit }) {
      let rows = db.messages.filter((m) => m.huddle_id === huddleId);
      if (before) {
        rows = rows.filter((m) => m.created_at < before);
      }
      return rows.slice(-limit);
    },
  };

  HuddleService.setStoreAdapter(stateStore);
  HuddleChatService.setStoreAdapter(chatStore);
}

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

async function expectError(fn: () => Promise<any>, expectedStatus: number, expectedCode?: string) {
  try {
    await fn();
    assert.fail(`Expected ${expectedStatus} (${expectedCode || ''})`);
  } catch (err) {
    assert.ok(err instanceof HuddleError, `Expected HuddleError, got ${String(err)}`);
    assert.strictEqual(err.statusCode, expectedStatus);
    if (expectedCode) assert.strictEqual(err.code, expectedCode);
  }
}

async function runTests() {
  process.env.HUDDLES_ENABLED = 'true';
  const now = new Date('2026-12-22T12:00:00.000Z');
  const db: MockChatDb = {
    huddles: new Map(),
    messages: [],
    events: [],
    explorerUsers: new Map([['exp-1', 'user-exp-1']]),
    seq: 1,
  };
  attachStores(db);

  let passed = 0;

  try {
    const hOpen = makeOpenHuddle('hdl-chat-1', now);
    db.huddles.set(hOpen.id, hOpen);

    // 1. Non-participant -> 404 (send, list, note, accept, reject)
    await expectError(
      () => HuddleChatService.sendMessage(hOpen.id, 'stranger-1', 'Hello there', now),
      404
    );
    await expectError(() => HuddleChatService.listMessages(hOpen.id, 'stranger-1'), 404);
    await expectError(
      () => HuddleChatService.submitNote(hOpen.id, 'stranger-1', { found: 'a', nextSteps: 'b' }, now),
      404
    );
    const strangerListRes = mockRes();
    await HuddleController.listMessages(
      { user: { id: 'stranger-1', email: 's@x.com', role: 'FOUNDER' }, params: { id: hOpen.id }, query: {} } as unknown as Request,
      strangerListRes.res
    );
    assert.strictEqual(strangerListRes.out.statusCode, 404);
    passed++;
    console.log('[PASS] Non-participant rejected with 404 across chat and note endpoints');

    // 2. Posting after closes_at -> 409
    const afterClose = new Date(new Date(hOpen.closes_at!).getTime() + 1000);
    await expectError(
      () => HuddleChatService.sendMessage(hOpen.id, 'founder-1', 'Late message', afterClose),
      409,
      'CHAT_CLOSED'
    );
    passed++;
    console.log('[PASS] Posting after closes_at rejected with 409 CHAT_CLOSED');

    // 3. 1-character message inserted with counted=false and does NOT increment counter
    const oneChar = await HuddleChatService.sendMessage(hOpen.id, 'founder-1', '?', now);
    assert.strictEqual(oneChar.message.counted, false);
    assert.strictEqual(oneChar.founderMsgCount, 0);
    assert.strictEqual(db.huddles.get(hOpen.id)!.founder_msg_count, 0);

    const paddedOneChar = await HuddleChatService.sendMessage(hOpen.id, 'user-exp-1', '  a  ', now);
    assert.strictEqual(paddedOneChar.message.counted, false);
    assert.strictEqual(paddedOneChar.explorerMsgCount, 0);
    passed++;
    console.log('[PASS] 1-character (and whitespace-trimmed 1-char) messages are not counted');

    // 4. Note before unlock -> 409 NOTE_NOT_UNLOCKED
    for (let i = 0; i < 4; i++) {
      await HuddleChatService.sendMessage(hOpen.id, 'founder-1', `Founder point ${i + 1}`, now);
      await HuddleChatService.sendMessage(hOpen.id, 'user-exp-1', `Explorer insight ${i + 1}`, now);
    }
    assert.strictEqual(db.huddles.get(hOpen.id)!.founder_msg_count, 4);
    assert.strictEqual(db.huddles.get(hOpen.id)!.explorer_msg_count, 4);
    await expectError(
      () =>
        HuddleChatService.submitNote(
          hOpen.id,
          'user-exp-1',
          { found: 'Key bottleneck identified', nextSteps: 'Test annual pricing tier' },
          now
        ),
      409,
      'NOTE_NOT_UNLOCKED'
    );
    passed++;
    console.log('[PASS] Note before 5+5 unlock rejected with 409 NOTE_NOT_UNLOCKED');

    // 5. 5th message from both unlocks note; submitting note while OPEN closes chat & sets auto-accept +48h
    await HuddleChatService.sendMessage(hOpen.id, 'founder-1', 'Fifth founder message', now);
    const fifthExp = await HuddleChatService.sendMessage(hOpen.id, 'user-exp-1', 'Fifth explorer message', now);
    assert.strictEqual(fifthExp.founderMsgCount, 5);
    assert.strictEqual(fifthExp.explorerMsgCount, 5);
    assert.strictEqual(fifthExp.noteUnlocked, true);

    const listRes = await HuddleChatService.listMessages(hOpen.id, 'founder-1', { limit: 5 });
    assert.strictEqual(listRes.messages.length, 5);
    assert.strictEqual(listRes.noteUnlocked, true);

    const noteTime = new Date(now.getTime() + 10 * 60 * 1000);
    const submitted = await HuddleChatService.submitNote(
      hOpen.id,
      'user-exp-1',
      {
        found: 'Enterprise onboarding friction blocks self-serve upgrades.',
        nextSteps: 'Launch guided SOC-2 checklist before pricing modal.',
        resource: 'https://neesh.ai/guide',
      },
      noteTime
    );
    assert.strictEqual(submitted.state, 'NOTE_SUBMITTED');
    assert.strictEqual(submitted.closes_at, noteTime.toISOString());
    assert.strictEqual(submitted.note_submitted_at, noteTime.toISOString());
    assert.strictEqual(
      submitted.note_auto_accept_at,
      new Date(noteTime.getTime() + 48 * 3600 * 1000).toISOString()
    );
    passed++;
    console.log('[PASS] Note submission while OPEN unlocks at 5+5, closes chat now, and sets 48h auto-accept');

    // 6. Reject without reason (or < 20 chars) -> 400
    const badRejectRes = mockRes();
    await HuddleController.rejectNote(
      {
        user: { id: 'founder-1', email: 'f@x.com', role: 'FOUNDER' },
        params: { id: hOpen.id },
        body: { reason: 'Too short' },
      } as unknown as Request,
      badRejectRes.res
    );
    assert.strictEqual(badRejectRes.out.statusCode, 400);
    assert.strictEqual(badRejectRes.out.body.error, 'INVALID_REJECT_REASON');
    passed++;
    console.log('[PASS] Reject without valid reason (>=20 chars) rejected with 400');

    // 7. Reject with valid reason -> DISPUTED + ever_disputed = true
    const disputed = await HuddleChatService.rejectNote(hOpen.id, 'founder-1', {
      reason: 'Closing note missed our core distribution question from chat.',
    });
    assert.strictEqual(disputed.state, 'DISPUTED');
    assert.strictEqual(disputed.ever_disputed, true);
    passed++;
    console.log('[PASS] Valid reject transitions to DISPUTED with ever_disputed=true');

    // 8. CLOSED_AWAITING_NOTE (Explorer >= 5 even if Founder < 5) + Founder accept -> COMPLETED + hook fired
    let completedHookCount = 0;
    const unreg = HuddleService.registerTransitionHook(({ toState }) => {
      if (toState === 'COMPLETED') completedHookCount++;
    });

    const hClosed: HuddleRow = {
      ...makeOpenHuddle('hdl-closed-1', now),
      state: 'CLOSED_AWAITING_NOTE',
      founder_msg_count: 2,
      explorer_msg_count: 5,
      note_deadline_at: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
    };
    db.huddles.set(hClosed.id, hClosed);

    await HuddleChatService.submitNote(
      hClosed.id,
      'user-exp-1',
      { found: 'ICP is Series A ops leads.', nextSteps: 'Interview 5 ops VPs this week.' },
      now
    );
    const completed = await HuddleChatService.acceptNote(hClosed.id, 'founder-1', now);
    assert.strictEqual(completed.state, 'COMPLETED');
    assert.ok(completed.completed_at);
    assert.strictEqual(completedHookCount, 1);
    unreg();
    passed++;
    console.log('[PASS] CLOSED_AWAITING_NOTE unlock (Explorer >= 5) & Founder accept -> COMPLETED');

    console.log(`\nALL_HUDDLE_CHAT_NOTE_TESTS_PASSED (${passed} test groups)`);
  } finally {
    delete process.env.HUDDLES_ENABLED;
    HuddleService.clearTransitionHooks();
    HuddleService.resetStoreAdapter();
    HuddleChatService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
