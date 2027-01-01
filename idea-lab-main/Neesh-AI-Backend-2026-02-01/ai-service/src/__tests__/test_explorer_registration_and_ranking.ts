/**
 * Tests for Explorer Ranking Algorithm + Strict Full Explorer Registration
 * + /api/dashboard/explorer isExplorer flag.
 */

import assert from 'assert';
import { computeExplorerRankScore, sortExplorersByRank } from '../services/ExplorerRanking';

function runRankingUnitTests() {
  console.log('--- Suite 1: Explorer Ranking Algorithm ---');

  const brandNew = {
    username: 'brand_new',
    pioneer_grade: 'NEW',
    avg_founder_rating: 0,
    huddles_count: 0,
    assists_count: 0,
    verified_interaction_count: 0,
  };

  const luckyOneShot = {
    username: 'lucky_one',
    pioneer_grade: 'NEW',
    avg_founder_rating: 5.0,
    huddles_count: 0,
    assists_count: 0,
    verified_interaction_count: 1,
  };

  const activeScout = {
    username: 'active_scout',
    pioneer_grade: 'SCOUT',
    avg_founder_rating: 4.2,
    huddles_count: 2,
    assists_count: 5,
    verified_interaction_count: 8,
  };

  const strongSeed = {
    username: 'strong_seed',
    pioneer_grade: 'SEED',
    avg_founder_rating: 4.6,
    huddles_count: 8,
    assists_count: 20,
    verified_interaction_count: 25,
  };

  const lowRatedSeed = {
    username: 'low_rated_seed',
    pioneer_grade: 'SEED',
    avg_founder_rating: 2.5,
    huddles_count: 8,
    assists_count: 20,
    verified_interaction_count: 25,
  };

  const topPro = {
    username: 'top_pro',
    pioneer_grade: 'PRO',
    avg_founder_rating: 4.85,
    huddles_count: 25,
    assists_count: 70,
    verified_interaction_count: 80,
  };

  assert.strictEqual(computeExplorerRankScore(brandNew), 0, 'Brand-new Explorer with 0 activity must score 0');

  const sorted = sortExplorersByRank([
    brandNew,
    luckyOneShot,
    lowRatedSeed,
    activeScout,
    strongSeed,
    topPro,
  ]);

  const order = sorted.map((x) => x.username);
  assert.deepStrictEqual(
    order,
    ['top_pro', 'strong_seed', 'low_rated_seed', 'active_scout', 'lucky_one', 'brand_new'],
    `Unexpected rank order: ${order.join(' > ')}`
  );

  // Specifically verify high-rated beats low-rated with identical volume
  assert.ok(
    computeExplorerRankScore(strongSeed) > computeExplorerRankScore(lowRatedSeed),
    'High-rated Explorer must outrank low-rated Explorer with identical volume'
  );

  // Specifically verify proven Scout beats 1-review lucky 5.0
  assert.ok(
    computeExplorerRankScore(activeScout) > computeExplorerRankScore(luckyOneShot),
    'Proven Scout must outrank lucky 1-review 5.0 Explorer'
  );

  // Tie-breakers when ratings/scores equal
  const tieA = { username: 'alpha', pioneer_grade: 'NEW', avg_founder_rating: 4.5, huddles_count: 3, assists_count: 5, verified_interaction_count: 5 };
  const tieB = { username: 'beta', pioneer_grade: 'NEW', avg_founder_rating: 4.5, huddles_count: 3, assists_count: 5, verified_interaction_count: 5 };
  assert.deepStrictEqual(
    sortExplorersByRank([tieB, tieA]).map((x) => x.username),
    ['alpha', 'beta'],
    'Tie-breaker should fall back deterministically to username'
  );

  console.log('✓ All ranking algorithm checks passed');
}

function makeMockRes() {
  let statusCode = 200;
  let body: any = null;
  return {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      body = payload;
      return this;
    },
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

async function runLocalDbIntegrationTests() {
  console.log('--- Suite 2: Full Explorer Registration & Dashboard Flag (Local Supabase) ---');
  const url = process.env.SUPABASE_URL || '';
  if (!url.includes('127.0.0.1') && !url.includes('localhost')) {
    console.log('⊘ Skipping DB suite (SUPABASE_URL is not local)');
    return;
  }

  const { supabase } = await import('../config/supabase');
  const { ExplorerController } = await import('../controllers/ExplorerController');
  const { DashboardController } = await import('../controllers/DashboardController');

  const suffix = Date.now().toString();
  const email = `reg_test_${suffix}@localhost.test`;
  const liUrl = `https://www.linkedin.com/in/regtest-${suffix}`;
  const username = `regtest_${suffix}`;
  const longBio =
    'I have spent eight years scaling B2B SaaS products from zero to ten million ARR across India and Southeast Asia.';

  const { data: createdAuth, error: authErr } = await supabase.auth.admin.createUser({
    email,
    password: 'LocalTestOnly!123',
    email_confirm: true,
    user_metadata: { name: 'Reg Test User' },
  });
  if (authErr || !createdAuth?.user?.id) {
    throw new Error(`Failed to create temp auth user: ${authErr?.message}`);
  }
  const userId = createdAuth.user.id;

  try {
    await supabase.from('users').upsert({
      id: userId,
      email,
      name: 'Reg Test User',
      status: 'ACTIVE',
      subscription_plan: 'FREE',
    });

    // 1. Unregistered user dashboard must report isExplorer: false and null grade
    const dashBefore = makeMockRes();
    await DashboardController.getExplorerDashboard({ user: { id: userId } } as any, dashBefore as any);
    assert.strictEqual(dashBefore.getStatus(), 200);
    assert.strictEqual(dashBefore.getBody()?.isExplorer, false, 'Unregistered user must have isExplorer: false');
    assert.strictEqual(dashBefore.getBody()?.pioneerGrade, null, 'Unregistered user must have pioneerGrade: null');

    // 2. Step 2 LinkedIn check must reject non-LinkedIn inputs AND must NOT create a partial row
    const { extractAndNormalizeLinkedIn } = await import('../controllers/ExplorerController');
    const badLinkedIns = [
      'hello',
      'asdfghjkl',
      'in/john-doe',
      'https://google.com/in/john-doe',
      'https://evil-linkedin.com/in/john-doe',
      'https://www.linkedin.com/company/acme',
      'https://www.linkedin.com/feed/',
      'https://www.linkedin.com/in/',
      'https://www.linkedin.com/in/a',
    ];
    for (const bad of badLinkedIns) {
      assert.strictEqual(
        extractAndNormalizeLinkedIn(bad).valid,
        false,
        `Should reject invalid LinkedIn input: ${bad}`
      );
      const badRes = makeMockRes();
      await ExplorerController.verifyLinkedInUrl(
        { user: { id: userId }, body: { linkedinUrl: bad } } as any,
        badRes as any
      );
      assert.strictEqual(badRes.getStatus(), 400, `verifyLinkedInUrl should return 400 for '${bad}'`);
    }
    assert.strictEqual(
      extractAndNormalizeLinkedIn('https://in.linkedin.com/in/john-doe?utm_source=share').normalizedUrl,
      'https://www.linkedin.com/in/john-doe'
    );
    assert.strictEqual(
      extractAndNormalizeLinkedIn('linkedin.com/in/john-doe/').normalizedUrl,
      'https://www.linkedin.com/in/john-doe'
    );

    const liRes = makeMockRes();
    await ExplorerController.verifyLinkedInUrl(
      { user: { id: userId }, body: { linkedinUrl: liUrl } } as any,
      liRes as any
    );
    assert.strictEqual(liRes.getStatus(), 200);
    const { data: afterStep2 } = await supabase
      .from('explorer_profiles')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    assert.strictEqual(afterStep2, null, 'Step 2 LinkedIn check must NOT insert a partial explorer_profiles row');

    // 3. Reject missing/invalid required fields on enrollExplorer
    const badCases: Array<[string, Record<string, any>]> = [
      ['missing bio', { domainSlug: 'saas', displayName: 'Reg Test', username, linkedinUrl: liUrl, roleTitle: 'PM', roleCompany: 'Acme' }],
      ['short bio', { domainSlug: 'saas', displayName: 'Reg Test', username, linkedinUrl: liUrl, roleTitle: 'PM', roleCompany: 'Acme', bio: 'Too short bio.' }],
      ['bio > 1000', { domainSlug: 'saas', displayName: 'Reg Test', username, linkedinUrl: liUrl, roleTitle: 'PM', roleCompany: 'Acme', bio: 'a'.repeat(1001) }],
      ['missing roleTitle', { domainSlug: 'saas', displayName: 'Reg Test', username, linkedinUrl: liUrl, roleCompany: 'Acme', bio: longBio }],
      ['missing roleCompany', { domainSlug: 'saas', displayName: 'Reg Test', username, linkedinUrl: liUrl, roleTitle: 'PM', bio: longBio }],
      ['missing linkedinUrl', { domainSlug: 'saas', displayName: 'Reg Test', username, roleTitle: 'PM', roleCompany: 'Acme', bio: longBio }],
      ['missing displayName', { domainSlug: 'saas', username, linkedinUrl: liUrl, roleTitle: 'PM', roleCompany: 'Acme', bio: longBio }],
      ['invalid username', { domainSlug: 'saas', displayName: 'Reg Test', username: 'bad name!', linkedinUrl: liUrl, roleTitle: 'PM', roleCompany: 'Acme', bio: longBio }],
      ['missing domain', { displayName: 'Reg Test', username, linkedinUrl: liUrl, roleTitle: 'PM', roleCompany: 'Acme', bio: longBio }],
    ];

    for (const [label, body] of badCases) {
      const res = makeMockRes();
      await ExplorerController.enrollExplorer({ user: { id: userId }, body } as any, res as any);
      assert.strictEqual(res.getStatus(), 400, `Case '${label}' should return 400, got ${res.getStatus()} (${JSON.stringify(res.getBody())})`);
    }

    // Confirm still no row created
    const { data: afterBad } = await supabase
      .from('explorer_profiles')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    assert.strictEqual(afterBad, null, 'Failed enrollments must not create any explorer_profiles row');

    // 4. Valid complete enrollment succeeds at NEW with SELF_REPORTED role and unverified LinkedIn
    const okRes = makeMockRes();
    await ExplorerController.enrollExplorer(
      {
        user: { id: userId },
        body: {
          domainSlug: 'saas',
          displayName: 'Reg Test User',
          username,
          linkedinUrl: liUrl,
          roleTitle: 'Head of Product',
          roleCompany: 'Acme SaaS',
          bio: longBio,
        },
      } as any,
      okRes as any
    );
    assert.strictEqual(okRes.getStatus(), 201, `Expected 201, got ${okRes.getStatus()}: ${JSON.stringify(okRes.getBody())}`);
    assert.strictEqual(okRes.getBody()?.pioneerGrade, 'NEW');
    assert.strictEqual(okRes.getBody()?.linkedinVerified, false);

    const { data: savedRow } = await supabase
      .from('explorer_profiles')
      .select('bio, role_title, role_company, role_status, linkedin_verified, pioneer_grade')
      .eq('user_id', userId)
      .single();
    assert.strictEqual(savedRow?.bio, longBio);
    assert.strictEqual(savedRow?.role_title, 'Head of Product');
    assert.strictEqual(savedRow?.role_company, 'Acme SaaS');
    assert.strictEqual(savedRow?.role_status, 'SELF_REPORTED');
    assert.strictEqual(savedRow?.linkedin_verified, false);
    assert.strictEqual(savedRow?.pioneer_grade, 'NEW');

    // 5. Dashboard now reports isExplorer: true and pioneerGrade: 'NEW'
    const dashAfter = makeMockRes();
    await DashboardController.getExplorerDashboard({ user: { id: userId } } as any, dashAfter as any);
    assert.strictEqual(dashAfter.getStatus(), 200);
    assert.strictEqual(dashAfter.getBody()?.isExplorer, true, 'Registered Explorer must have isExplorer: true');
    assert.strictEqual(dashAfter.getBody()?.pioneerGrade, 'NEW', 'Registered Explorer must have pioneerGrade: NEW');

    // 6. Username availability: owner sees own username as available; another user sees it taken + suggestions
    const ownCheck = makeMockRes();
    await ExplorerController.checkUsername(
      { user: { id: userId }, query: { username } } as any,
      ownCheck as any
    );
    assert.strictEqual(ownCheck.getStatus(), 200);
    assert.strictEqual(ownCheck.getBody()?.available, true, 'Owner checking own username should see available: true');

    const otherEmail = `reg_other_${suffix}@localhost.test`;
    const { data: otherAuth, error: otherAuthErr } = await supabase.auth.admin.createUser({
      email: otherEmail,
      password: 'LocalTestOnly!123',
      email_confirm: true,
    });
    if (otherAuthErr || !otherAuth?.user?.id) throw new Error('Failed creating second temp user');
    const otherUserId = otherAuth.user.id;
    try {
      const takenCheck = makeMockRes();
      await ExplorerController.checkUsername(
        { user: { id: otherUserId }, query: { username: username.toUpperCase() } } as any,
        takenCheck as any
      );
      assert.strictEqual(takenCheck.getStatus(), 200);
      assert.strictEqual(takenCheck.getBody()?.available, false, 'Taken username must return available: false (case-insensitive)');
      assert.ok(
        Array.isArray(takenCheck.getBody()?.suggestions) && takenCheck.getBody().suggestions.length > 0,
        'Taken username must return available suggestions'
      );

      const dupEnroll = makeMockRes();
      await ExplorerController.enrollExplorer(
        {
          user: { id: otherUserId },
          body: {
            domainSlug: 'saas',
            displayName: 'Second User',
            username: username.toUpperCase(),
            linkedinUrl: `https://www.linkedin.com/in/regother-${suffix}`,
            roleTitle: 'Engineer',
            roleCompany: 'Beta Corp',
            bio: longBio,
          },
        } as any,
        dupEnroll as any
      );
      assert.strictEqual(dupEnroll.getStatus(), 409, `Duplicate username enroll must return 409, got ${dupEnroll.getStatus()}`);
      assert.strictEqual(dupEnroll.getBody()?.code, 'USERNAME_TAKEN');
    } finally {
      await supabase.from('users').delete().eq('id', otherUserId);
      await supabase.auth.admin.deleteUser(otherUserId);
    }

    console.log('✓ All full registration, dashboard & username availability checks passed');
  } finally {
    const { data: ep } = await supabase.from('explorer_profiles').select('id').eq('user_id', userId).maybeSingle();
    if (ep?.id) {
      await supabase.from('founding_explorer_registrations').delete().eq('explorer_id', ep.id);
      await supabase.from('pioneer_grade_history').delete().eq('explorer_id', ep.id);
      await supabase.from('explorer_profiles').delete().eq('id', ep.id);
    }
    await supabase.from('users').delete().eq('id', userId);
    await supabase.auth.admin.deleteUser(userId);
  }
}

async function main() {
  runRankingUnitTests();
  await runLocalDbIntegrationTests();
  console.log('\nALL EXPLORER REGISTRATION & RANKING TESTS PASSED');
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
