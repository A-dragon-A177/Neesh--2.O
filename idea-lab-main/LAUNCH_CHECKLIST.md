# Neesh Launch Checklist

> Status: Pre-launch runbook (setting **names** only — never store or commit secret values here).

## 1. Environment Variables (Names Only)

### Backend (`ai-service`)
- `NODE_ENV` (`production`)
- `PORT`
- `FRONTEND_URL`
- `TRUST_PROXY` (`true` only behind your managed reverse proxy)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_ANON_KEY`
- `SUPABASE_JWT_SECRET`
- `CORS_ALLOWED_ORIGINS` (comma-separated allowed origins)
- `HUDDLES_ENABLED` (`true` / `false`)
- `PAID_HUDDLES_ENABLED` (default `false` — keep `false` until Cashfree deferred settlement is confirmed in writing)
- `EARLY_ACCESS_ENABLED` (default `false` — 12h Scout early access applies only when ON and >=20 active SCOUT+ Explorers)
- `ALLOW_LOCAL_STORE` (must be `false` in production)
- `VIDEO_CALLS_ENABLED` (`true` only after migration `20270125000000_huddle_video_calls.sql`), with `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` for the backup
- `IDENTITY_HASH_SECRET` (random >= 16 chars, required when `HUDDLES_ENABLED=true`)
- `ADMIN_TOKEN_SECRET`
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL`
- `NOTIFY_ONLY_TO` (testing only: must NOT be set in production, it blocks email to everyone else)
- `FIREBASE_SERVICE_ACCOUNT` (phone notifications, Android only for now)
- `DISABLE_EXTERNAL_AI` (optional; `true` disables both OpenAI and Gemini external calls)
- `GEMINI_API_KEY`
- `GEMINI_CHAT_MODEL` (optional; defaults to `gemini-2.5-flash-lite`)
- `GEMINI_SEARCH_MODEL` (optional; defaults to `GEMINI_CHAT_MODEL`)
- `GEMINI_EMBEDDING_MODEL` (optional; defaults to `gemini-embedding-001`)
- `AI_SEARCH_DAILY_LIMIT` (optional integer cap; defaults to `500`)
- `AI_CHAT_DAILY_LIMIT` (optional integer cap; defaults to `500`)
- `OPENAI_API_KEY` (optional embedding/fallback key)
- `CASHFREE_APP_ID`
- `CASHFREE_SECRET_KEY`
- `CASHFREE_WEBHOOK_SECRET`
- `CASHFREE_ENV` (`SANDBOX` initially, `PRODUCTION` only after written confirmation)
- `CASHFREE_MOCK` (must be `false` / unset in production)
- `CASHFREE_DEFERRED_HOLD_CONFIRMED` (must remain `false` until Cashfree confirms Easy Split Deferred Settlement in writing)

### Frontend (Vite)
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_BACKEND_URL` / `VITE_API_URL`
- `VITE_HUDDLES_ENABLED` (`true` / `false`)
- `VITE_PAID_HUDDLES_ENABLED` (default `false`, must match backend `PAID_HUDDLES_ENABLED`)

## 2. Database Migrations (Run in Exact Timestamp Order)
1. Back up the hosted database (point-in-time snapshot + `pg_dump` schema/data backup).
2. Check for duplicates before applying unique constraints:
   - Run `supabase/checks/check_duplicate_audience_members.sql`
   - Check duplicate normalized `explorer_profiles.linkedin_profile_url` values (non-null)
3. Apply migrations in timestamp order ending with:
   - `20270105000000_part1_security_and_locks.sql`
   - `20270106000000_part2_spark_discussions.sql`
   - `20270107000000_part3_connections_leads_notifications.sql`
   - `20270108000000_part4_rag_kb_indexing.sql`
   - `20270109000000_part5_search.sql`
   - `20270111000000_part7_reports_blocks_deletion.sql`
   - `20270112000000_commit_j_safety_moderation.sql`
   - `20270113000000_commit_j_search_rag.sql`
4. Verify Row Level Security is enabled on every `public` table and `anon`/`authenticated` hold no unauthorized write access.

## 3. Backup & Undo Plan
- Take a full database backup **before** running migrations.
- If a deploy fails: roll back app container to previous SHA and keep `PAID_HUDDLES_ENABLED=false`.
- Avoid destructive down-migrations against user data; disable new routes via feature flags while restoring from snapshot only if needed.

## 4. Manual Pre-Launch Verifications
- **Legal pages:** Replace `"Draft: needs lawyer review"` placeholders on `/privacy`, `/terms`, and `/contact` with counsel-approved text and real legal entity details.
- **Cashfree:** Obtain written confirmation on Easy Split Deferred Settlement, max hold window (45 days recommended), full refund rules, vendor KYC docs, and fees before setting `CASHFREE_DEFERRED_HOLD_CONFIRMED=true` and `PAID_HUDDLES_ENABLED=true`.
- **Email (Resend):** Verify sending domain SPF/DKIM/DMARC records and confirm `RESEND_API_KEY` delivers real emails (including Day 1 / Day 7 rating warnings and Day 2 / Day 5 founder reminders).
- **Domain & SSL:** Configure custom domain, HTTPS certificates, CORS allowlist, and reverse proxy `TRUST_PROXY=true`.
- **Cron Jobs:** Verify `HuddleTimersJob`, `HuddleReconcileJob`, `PioneerGradeEvaluationJob` (Asia/Kolkata), `FounderRatingReminderJob`, `SpotlightPromotionJob`, `SparkIgnitionJob`, `DomainMetricsJob`, and `SitemapGenerationJob` are scheduled and healthy.
- **AI Providers:** Confirm `GEMINI_API_KEY` billing/quota and test live chatbot + search answers against real Spotlight content.
- **Storage Buckets:** Confirm `blog-media` and `pitch-videos` enforce 50 MB size limit and disallow `image/svg+xml`.
