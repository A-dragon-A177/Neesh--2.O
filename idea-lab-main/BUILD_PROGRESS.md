# Neesh Final Build Progress

Branch: `feature/huddles`

## Part 1: Security and Corrections — DONE
- **Done:**
  1. Revoked direct `INSERT`/`UPDATE`/`DELETE` from `anon` and `authenticated` on `projects`, `blogs`, `documents`, `profiles`, `explorer_profiles` (`supabase/migrations/20270105000000_part1_security_and_locks.sql`); added owner-checked & ban-checked `PATCH /api/documents/:documentId` and `DELETE /api/documents/:documentId` in `DocumentController.ts`; removed Supabase direct write/read fallbacks from `useDocuments.ts`, `useBlogs.ts`, and `useProjects.ts`.
  2. Restricted pitch video URLs strictly to `${SUPABASE_URL}/storage/v1/object/public/(blog-media|pitch-videos)/<founderId>/...` in `PublicVisibilityService.ts` + `ProjectController.ts`, blocking external hosts, redirects (`redirect: 'manual'`), private/metadata IPs, path traversal, and streaming playlists (`.m3u8`/`.mpd`); capped `blog-media` and created `pitch-videos` at 50 MB without `image/svg+xml`.
  3. Split public rate limiting in `publicRateLimit.ts` + `authRateLimit.ts` + `index.ts` (`publicReadRateLimiter` 120 req/min, `chatbotRateLimiter` 10 req/min, `searchRateLimiter` 10 req/min), set `trust proxy` false unless `TRUST_PROXY=true`, and removed `x-forwarded-for` spoofing fallback.
  4. Removed `/api/projects/:id/unlock`, `/api/projects/:id/lock`, and `/api/projects/:id/timer-status` routes, controller handlers, `unlockProject`/`lockProject`/`closeProject` client helpers, and `STAGE3_ACTIVE`/`CLOSED` UI banners.
  5. Deferred chunking/RAG chatbot rewrite to Part 4 per spec.
  6. Resolved all frontend `tsc` errors (0 errors), all 7 previously failing Vitest specs, Phase 4 Tests 49–50 (`/simulation` & `/innovation-ecosystem` removed), and Phase 5 Test 44.
- **Tests run:**
  - `npx --no-install supabase db reset --yes`: passed
  - `src/__tests__/test_part1_security.ts`: 5/5 passed
  - `src/__tests__/test_commit_h_fixes.ts`: 9/9 passed
  - `src/__tests__/test_commit_g_core_loop.ts`: 6/6 passed
  - `src/__tests__/test_phase4_discovery_and_seo.ts`: 60/60 passed
  - `src/__tests__/test_phase5_onboarding_and_notifications.ts`: 51/51 passed
  - Backend `npx --no-install tsc --noEmit`: 0 errors
  - Frontend `npx --no-install tsc --noEmit -p tsconfig.app.json`: 0 errors
  - Frontend `npm run test -- --run`: 13 files, 96/96 passed
- **Not tested yet:** Live browser walkthrough & Parts 2–8 features.
- **Next step:** Part 2 (Sparks as real discussions).

## Part 2: Sparks as Real Discussions — DONE
- **Done:**
  7. Added `spark_comments` table with DB 1-level reply depth trigger + activity sync trigger + strict backend-only RLS (`supabase/migrations/20270106000000_part2_spark_discussions.sql`), `SparkCommentController` (`GET`/`POST`/`PATCH`/`DELETE /api/sparks/:id/comments`) with ban check, author ownership check, and sliding-window/duplicate anti-spam rate limiting, plus `SparkDiscussionSection` UI on `SparkPage`.
  8. Enforced complete isolation between discussion comments and `sparks.interaction_count` / rated Explorer reviews / Signatures / grades.
  9. Added `spark_type` (`idea`, `problem`, `discussion`) validation + persistence in `SparkController`, selector on `FounderOnboarding`, and badges/type filters on `SparksFeed` and `SparkPage`.
  10. Upgraded `GET /api/sparks` + `SparksFeed.tsx` with `New`, `Active`, and `My domain` tabs plus paginated infinite scroll (`limit`/`offset`/`hasMore` + `IntersectionObserver`).
  11. Added `ratedCount` ("X of 5 Explorers rated") progress card on `SparkPage` and removed the fake fallback startup on Spark load error. Also hardened `InteractionController.submit` founder resolution when `sparkId` or `spotlightId` is supplied without a hardcoded fake UUID fallback.
- **Tests run:**
  - `npx --no-install supabase db reset --yes`: passed
  - `src/__tests__/test_part2_sparks.ts`: 4/4 passed
  - `src/__tests__/test_part1_security.ts`: 5/5 passed
  - Backend `npx --no-install tsc --noEmit`: 0 errors
  - Frontend `npx --no-install tsc --noEmit -p tsconfig.app.json`: 0 errors
  - Frontend `npm run test -- --run`: 14 files, 98/98 passed
- **Not tested yet:** Parts 3–8 features & full end-to-end browser verification.
- **Next step:** Part 3 (Connections, Leads and Notifications).

## Part 3: Connections, Leads and Notifications — DONE
- **Done:**
  12. Added `startup_follows` and `user_bookmarks` tables (`supabase/migrations/20270107000000_part3_connections_leads_notifications.sql`) with backend-only RLS; wired `POST/DELETE /api/projects/:id/follow`, `POST/DELETE /api/bookmarks`, `GET /api/me/connections`, and `GET /api/me/following-feed` in `ConnectionsController`, plus `FollowingFeed` page and Follow/Bookmark buttons on `SparkPage`, `PitchFeed`, and `BlogPreview`.
  13. Added `users.bio` and public founder profile endpoint `GET /api/public/founders/:userId` returning only public fields (`id`, `name`, `profileImageUrl`, `bio`, open `sparks`, published `startups`) with zero `email`/`phone` or drafts, plus `FounderPublicProfile` (`/founders/:userId`) and bio editing in `ProfileSettings`.
  14. Added lead filtering (`NEW`/`ACCEPTED`/`DECLINED`), private `founder_note` (`PUT /api/projects/:projectId/leads/:memberId/note`), and formula-safe CSV export (`GET /api/projects/:projectId/leads/export.csv`) in `AudienceController`, `ValidatedBuyersList`, and `AudienceInboxTab`.
  15. Added 1:1 private access chat tables (`access_chats`, `access_chat_messages`) and `AccessChatController` spawned automatically when an Explorer's access request is accepted (reuses existing thread without touching `direct_requests`), with founder Close and Block controls and `AccessChatPanel` in `ExplorerDashboard` / `AudienceInboxTab`.
  16. Added deduplicated `in_app_notifications` table + `InAppNotificationService`, wired triggers across Spark responses, Huddle state transitions, access requests/decisions, access chat messages, Abuse/Appeal notices, and Grade/Warning updates, plus `NotificationBell` in `Navbar`.
  17. Added `notification_preferences` table with per-category email toggles (mandatory `ACCOUNT`, `PAYMENT`, `CASE` security/billing/case notices locked ON), one-click `GET/POST /api/public/unsubscribe?token=...` endpoint, `UnsubscribePage`, and `NotificationPreferencesTab` in `ProfileSettings`.
- **Tests run:**
  - `npx --no-install supabase db reset --yes`: passed
  - `src/__tests__/test_part3_connections.ts`: 4/4 passed
  - `src/__tests__/test_part1_security.ts`: 5/5 passed
  - Backend `npx --no-install tsc --noEmit`: 0 errors
  - Frontend `npx --no-install tsc --noEmit -p tsconfig.app.json`: 0 errors
  - Frontend `npm run test -- --run`: 15 files, 99/99 passed
- **Not tested yet:** Live browser walkthrough & Parts 4–8 features.
- **Next step:** Part 4 (Spotlight, Chatbot and Reels).

## Part 4: Spotlight, Chatbot and Reels — DONE
- **Done:**
  18. Enforced max 1 video section + XSS/unsafe HTML stripping on save and display (`htmlSanitizer.ts`, `sanitizeText.ts`, `BlogController`, `ProjectController`, `BlogPreview`), added editable custom section headings in `SpotlightEditorTab`, and added 1.5s debounced autosave with indicator in `Project.tsx`.
  19. Added `pdf-parse` + `mammoth` extraction, `index_status` (`PROCESSING`/`READY`/`FAILED`) + `index_error`, pasted-text ingestion (`POST /api/documents/project/:projectId/text`), retry (`POST /api/documents/:documentId/retry`), and full `project_embeddings` deletion on document delete (`20270108000000_part4_rag_kb_indexing.sql`, `DocumentController`, `useDocuments`, `KnowledgeTab`).
  20 & 5. Replaced the `substring(0, 2000)` summary prompt with full chunked RAG indexing (`SpotlightRagService`) of Spotlight pages + KB documents via `match_project_embeddings`, source citations (`sources[]`), missing-info fallback (`"The founder hasn't shared this yet"` + `canSendToFounder`), `"Send question to founder"` (`POST /api/public/projects/:projectId/ask-founder` -> `spotlight_visitor_questions` with strict RLS + founder notification), prompt-injection guards, and strict project isolation.
  21. Replaced deprecated `gemini-1.5-flash` (and old `gemini-2.0-flash` refs) with central `AI_CHAT_MODEL` / `AI_EXPANSION_MODEL` config (`config/aiModels.ts`, defaulting to `gemini-2.5-flash-lite` with `gemini-3.5-flash-lite` compatibility).
  22. Restricted `/api/public/pitches` to published, non-deleted, non-banned projects with videos, added session `exclude=` + `seenIdsRef` anti-repeat tracking, authenticated round-robin mixing of new, user-domain, and followed startups, muted autoplay with `"Tap for sound"` control, and early next-reel video preloading (`PitchFeed`, `usePitches`).
  23. Removed artificial `Math.max` view inflation in `AudienceController.getSpotlightAnalytics` and `ProjectOverview`, returning exact `pitchViews`, `interestClicks`, `accessRequestsCount`, `followsCount`, `feedbackSubmissions`, and `chatbotInteractions`.
- **Tests run:**
  - `npx --no-install supabase db reset --yes`: passed
  - `src/__tests__/test_part4_spotlight_rag_reels.ts`: 6/6 passed
  - `src/__tests__/test_part1_security.ts`: 5/5 passed
  - `src/__tests__/test_commit_h_fixes.ts`: 9/9 passed
  - Backend `npx --no-install tsc --noEmit`: 0 errors
  - Frontend `npx --no-install tsc --noEmit -p tsconfig.app.json`: 0 errors
  - Frontend `npm run test -- --run`: 16 files, 102/102 passed
- **Not tested yet:** Live Gemini chat/embedding responses (test suite verified grounded RAG retrieval + Postgres pgvector RPC without live `GEMINI_API_KEY`); live browser walkthrough & Parts 5–8 features.
- **Next step:** Part 5 (Search with Explained Answers).

## Part 5: Search with Explained Answers — DONE
- **Done:**
  24. Added single top search bar in `Navbar` (desktop + mobile) routing to `/search?q=...` and `SearchPage`.
  25. Added `SearchService` (`GET /api/public/search`, `searchRateLimiter` 10 req/min) doing hybrid keyword + semantic search over published Spotlights, public Spotlight page content, and open Sparks only; strictly excludes drafts, banned founders, leads, chats, and private notes; added `projects.kb_searchable_in_search` (default `false`) opt-in toggle in `KnowledgeTab` / `ProjectController` (`20270109000000_part5_search.sql`).
  26. Rendered matching startups first with explicit 1-line `whyMatched` reasons, followed by a concise cited AI answer with inline markdown links and citation pills.
  27. Added weak-match fallback (`weakMatch: true`) with `"Post this as a Spark"` CTA linking to `/onboarding/founder?q=...` prefilling the Spark draft.
  28. Added AI-down resilience (returns direct matches even when AI fails/is disabled), Postgres + in-memory response cache (`search_query_cache`, strict RLS, invalidated on opt-in change), and daily AI budget cap (`AI_SEARCH_DAILY_LIMIT` tracked in `search_ai_daily_usage` with strict RLS).
  29. Added Domain and Type (`All` / `Spotlights` / `Sparks`) filters working completely logged-out.
- **Tests run:**
  - `npx --no-install supabase db reset --yes`: passed
  - `src/__tests__/test_part5_search.ts`: 3/3 passed (with `DISABLE_EXTERNAL_AI=true` for deterministic cited summary + cache/RLS checks)
  - `src/__tests__/test_part1_security.ts`: 5/5 passed
  - Backend `npx --no-install tsc --noEmit`: 0 errors
  - Frontend `npx --no-install tsc --noEmit -p tsconfig.app.json`: 0 errors
  - Frontend `npx vitest run src/pages/__tests__/SearchPage.test.tsx`: 2/2 passed (prior full Vitest run had 16/17 passing before the single `getByRole` selector fix in `SearchPage.test.tsx`)
- **Not tested yet:** Live Gemini search summary response (verified deterministic fallback + AI-down behavior); live browser walkthrough & Parts 6–8 features.
- **Next step:** Part 6 (Grade Screens / Stage 5).

## Part 6: Grade Screens (Stage 5) — DONE
- **Done:**
  30. Replaced broken `else { gradeProgressPercent = 100 }` fallback in `DashboardController.getExplorerDashboard` with real `GRADE_LADDER` calculation (`NEW` Explorer at 0 activity now reports `0%`), returning `nextMissingLine`, `underReview`, `uncountedSignatures`, and `metrics` (`signatures`, `huddles`, `paidHuddles`, `rating`, `daysOnNeesh`, `streakDays`, `missesLeft`) without exposing anti-cheating thresholds; removed fake `'RISING' / 62%` catch fallback in `ExplorerDashboard.tsx` and rendered the Progress Card with `"Do today's action"` CTA and `"Counts once this founder is verified"` note.
  31. Added anonymized `warningBanner` (`currentRating`, `requiredRating`, `reviewDate`, `recentFeedback` without naming any founder) in `DashboardController` and rendered it on `ExplorerDashboard`.
  32. Added single canonical frontend config `src/constants/gradeLadder.ts` mirroring backend `gradeRules.ts` v3 FINAL and updated `ForExplorers.tsx` & `PricingPage.tsx` to remove stale `"3 free interactions"`, `"₹100–₹500"`, and `"₹3,000–₹10,000"` text.
  33. Added 12-hour early Sparks access for `SCOUT+` (founders always see their own immediately; `NEW` and logged-out visitors see new Sparks after 12h) in `SparkController.listSparks`, and added/registered `FounderRatingReminderJob` (`0 9 * * *` daily) sending deduplicated Day 2 and Day 5 rating/Helped reminders.
- **Tests run:**
  - `src/__tests__/test_part6_grades_ui.ts`: 3/3 passed
  - `src/__tests__/test_part2_sparks.ts`: 4/4 passed (after updating Item 10 pagination check to authenticate as founder under Item 33 12h window)
  - Backend `npx --no-install tsc --noEmit`: 0 errors
  - Frontend `npx --no-install tsc --noEmit -p tsconfig.app.json`: 0 errors
  - Frontend `npm run test -- --run`: 17 files, 104/104 passed
- **Not tested yet:** Live Resend email delivery for Day 2/5 reminders; live browser walkthrough.
- **Next step:** Part 7 (Safety and Admin Screens).

## Part 7: Safety and Admin Screens — DONE
- **Done:**
  34. Added `MyCasesPage` at `/cases` showing case reason, evidence, deadline, decision, and 14-day appeal form (accessible to banned accounts).
  35. Added `GET /api/admin/safety-queues` and `AdminSafetyQueuesTab` in `AdminDashboard` consolidating Abuse Cases, Appeals, Complaints, Payout Name Reviews, Identity Matches, Failed Refunds, and Content Reports (alongside Huddle Disputes, Grade Reviews, and Founder Trust), requiring reason + confirmation before every decision.
  36. Added `content_reports` and `user_blocks` tables with strict RLS (`20270111000000_part7_reports_blocks_deletion.sql`), `SafetyController` report/block/admin-decide endpoints, and reusable `ReportButton` component mounted on `FounderPublicProfile`.
  37. Added `GET /api/me/export` (JSON download) and `POST /api/me/delete` (immediate soft hide of profile, Sparks, Spotlights, and comments; keeps only required payment/ledger and ban records; `users.status = 'DISABLED'` + `deleted_at`) plus `AccountDataSection` in `ProfileSettings`.
  38. Audited admin report decisions into `security_audit_log` (actor, target, reason, timestamp inside `metadata`).
- **Tests run:**
  - `npx --no-install supabase db reset --yes`: passed
  - `src/__tests__/test_part7_safety_admin.ts`: 4/4 passed
- **Not tested yet:** Live browser walkthrough & Part 8 build.
- **Next step:** Part 8 (Launch Clean-Up).

## Part 8: Launch Clean-Up — DONE
- **Done:**
  39. Replaced invented `"20.9k+"`, `"10.5k+"`, and `"100k+"` marketing stats in `AudienceSignalsSection.tsx` and `PitchShowcaseSection.tsx` with honest labels.
  40. Kept direct `<2 min` `"Post a Spark"` / `"Post Spark"` onboarding flow in `Navbar` and landing CTAs.
  41. Added separate `PAID_HUDDLES_ENABLED` / `VITE_PAID_HUDDLES_ENABLED` switch defaulting strictly to `false`, enforced on the server in `HuddleOfferService` (`403 PAID_HUDDLES_DISABLED`) while keeping Free Huddles working.
  42. Added `PrivacyPolicyPage` (`/privacy`), `TermsPage` (`/terms`), and `ContactPage` (`/contact`) marked `"Draft: needs lawyer review"` with no invented company details, linked from `FooterSection`.
  43. Verified `SeoHead` / `BlogMetaTags` metadata wiring on new legal pages and Spotlight previews.
  44. Created `LAUNCH_CHECKLIST.md` (setting names only, migrations order, duplicate check, backup/undo, Cashfree/email/domain/cron/AI/storage manual steps).
- **Tests run:** Final combined verification executed below.
