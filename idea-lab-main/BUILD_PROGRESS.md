# Commit L Progress (`feature/huddles`)

## Completed & Committed
- **FIX 6 (`2ce6d621`):** New migration `20270115000000_commit_l_is_active_filter.sql` adds `COALESCE(pe.is_active, true) = true` to both `match_public_search_embeddings` and `match_project_embeddings` (5-arg). Applied cleanly via `npx supabase db reset --yes`.
- **FIX 5 (`868d0bc0`):** `SafetyEnforcementService.removeStoragePrefixFiles` now takes `folderPrefix` and `SafetyController.deleteMyAccount` deletes `avatars/<userId>-*` and `branding/<userId>-*` from the **`blog-media`** bucket (plus recursive `blog-media/<userId>/...`).
- **FIX 4 (`2941a969`):** Upheld `REEL` reports now hide startups in `SearchService` (fresh & cached); upheld `PROFILE` reports and blocked users return `404` on `/api/public/founders/:userId`; blocked users are filtered out of `SearchService`; upheld `CHAT` messages are redacted in `HuddleChatService.listMessages`.
- **FIX 2 (`46d6a765`):** `AdminSafetyQueuesTab` now uses `adminApi` (`AdminToken`) for loading and every action; `adminFetch` redirects `401` to `/admin/login`; `ProtectedAdminRoute` enforces a single rule (`isAdmin` / valid `AdminToken`).
- **FIX 3 (`4398954c`):** Removed `adminLogin` call from `src/pages/Login.tsx`; added dedicated `/admin/login` (`src/pages/AdminLoginPage.tsx`) registered in `src/App.tsx`.
- **FIX 7 (`a6d5c84b`):** Removed `"$1/day"` from `SprintPricingSection.tsx` (kept Sprint code); hid paid Huddles prices/settings when `isPaidHuddlesEnabled()` is false across `ExplorerProfilePage`, `ExplorerFAQ`, `ForExplorers`, `HuddlePayPage`, and `ExplorerHuddleSettingsTab` (and sourced `ExplorerFAQ` rows from `VISIBLE_GRADE_ROWS` in `gradeLadder.ts`).
- **FIX 1 (partial):** Added `scripts/run-all-tests.js` and `npm run test:all` in `ai-service/package.json`.

## Remaining (to continue next turn)
- **FIX 1:** Update the 12 outdated backend tests (`test_huddles_e2e`, `test_huddle_offers`, `test_stage4_local_supabase`, `test_part6_grades_ui`, `test_part8_launch`, `test_huddle_helped`, `test_stage1_local_supabase`, `test_phase1_database_and_core_backend`, `test_phase4_discovery_and_seo`, `test_phase6_e2e_smoke`, `test_huddle_admin`, `test_huddles_hardening_regression`) and run `npm run test:all` until `0 failures`.
- **Final browser checks (a–e):** Verify live in a real browser with `ALLOW_LOCAL_STORE=false` and save screenshots for each of (a)–(e).
