import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import compression from 'compression';
import { RagController } from './controllers/RagController';
import { PublicVisibilityService } from './services/PublicVisibilityService';

// ── Production Hardening Imports ─────────────────────────────────────
import { validateEnvironment } from './config/validateEnv';
import { requireProjectOwnership } from './middleware/projectOwnership';
import { listQuestions, teachAnswer } from './services/ChatbotQuestionsService';
import { publicRateLimiter, chatbotRateLimiter, searchRateLimiter, searchAnswerRateLimiter, aiCharacterDailyLimiter } from './middleware/publicRateLimit';
import { chatWithAiCharacter } from './controllers/AiCharacterController';
import { VideoCallController } from './controllers/VideoCallController';
import { signupRateLimiter, otpRateLimiter, passwordResetRateLimiter, adminLoginRateLimiter } from './middleware/authRateLimit';
import { requireRole } from './middleware/requireRole';
import { sanitizeChatInput } from './middleware/inputSanitizer';

// Validate required environment variables on startup (fail fast)
validateEnvironment();

const app = express();
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
const port = process.env.PORT || 3000;

app.use(compression());

// Strict approved production and staging origins (P0 CORS Hardening)
// NEVER allow arbitrary *.vercel.app origins for credentialed requests.
const approvedProductionOrigins = [
    'https://neesh.ai',
    'https://www.neesh.ai',
    'https://neeshglobal.com',
    'https://www.neeshglobal.com',
    'https://neesh-2-o.vercel.app',
    // The Android and iPhone apps send these from inside the phone.
    'https://localhost',
    'capacitor://localhost'
];

const developmentOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:7000',
    'http://localhost:7001',
    'http://localhost:8080'
];

const extraOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);

const isProduction = process.env.NODE_ENV === 'production';
const allowedOriginsSet = new Set([
    ...approvedProductionOrigins,
    ...extraOrigins,
    ...(isProduction ? [] : developmentOrigins)
]);

const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
        // Allow requests with no origin (mobile native apps, internal server-to-server, curl)
        if (!origin) return callback(null, true);

        // Check against explicitly permitted origins
        if (allowedOriginsSet.has(origin)) return callback(null, true);

        // Allow approved apex & subdomains of neesh.ai and neeshglobal.com
        if (/^https:\/\/(.*\.)?neesh\.ai$/.test(origin)) return callback(null, true);
        if (/^https:\/\/(.*\.)?neeshglobal\.com$/.test(origin)) return callback(null, true);

        // Disallow all other origins (including arbitrary third-party *.vercel.app)
        callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Requested-With', 'Range', 'Origin']
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(bodyParser.json({
    limit: '10mb',
    verify: (req: any, _res: any, buf: Buffer) => {
        req.rawBody = buf.toString();
    }
}));
app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));

import { rateLimiter } from './middleware/rateLimit';
import { tracingMiddleware } from './middleware/tracing';
app.use(tracingMiddleware);
app.use(rateLimiter);

// Apply Security Middleware to all /internal routes
import { requireInternalAuth } from './middleware/auth';
app.use('/internal', requireInternalAuth);

import { jobQueue } from './jobs/jobQueue';

app.post('/internal/jobs/enqueue', (req, res) => {
    const { jobType, payload } = req.body;
    if (!jobType) {
        return res.status(400).json({ error: 'jobType is required' });
    }
    const job = jobQueue.enqueue(jobType, payload || {});
    return res.status(202).json({
        status: 'QUEUED',
        jobId: job.id,
        type: job.type,
        createdAt: job.createdAt
    });
});

app.get('/internal/jobs/:jobId', (req, res) => {
    const job = jobQueue.getJob(req.params.jobId);
    if (!job) {
        return res.status(404).json({ error: 'Job not found' });
    }
    return res.json({
        jobId: job.id,
        type: job.type,
        status: job.status,
        attempts: job.attempts,
        error: job.error,
        updatedAt: job.updatedAt
    });
});

// Apply Supabase auth middleware to protected /api routes (exclude /api/public/* and OPTIONS preflight)
import { supabaseAuth } from './middleware/supabaseAuth';
app.use('/api', (req, res, next) => {
    // Skip auth for OPTIONS preflight requests
    if (req.method === 'OPTIONS') {
        return next();
    }
    // Private founder-only GET routes under /sparks/:id/* must always pass through supabaseAuth
    const isPrivateSparkGet =
        req.method === 'GET' &&
        /^\/sparks\/[^/]+\/(invite-status|invitable-explorers)\/?$/.test(req.path);

    // Skip auth for public endpoints
    const isPublicPath =
        req.path.startsWith('/public/') ||
        req.path.startsWith('/webhooks/') ||
        req.path.startsWith('/webhook/') ||
        req.path.startsWith('/explorer/preview-feed') ||
        req.path.startsWith('/explorer/onboarding') ||
        req.path.startsWith('/explorer/signup') ||
        req.path.startsWith('/domains') ||
        req.path.startsWith('/ssr/') ||
        req.path === '/sparks/preview' ||
        (req.method === 'GET' && req.path === '/sparks') ||
        (req.method === 'GET' && req.path.startsWith('/sparks/') && !isPrivateSparkGet) ||
        req.path.startsWith('/explorer/profile/') ||
        req.path === '/public/explorer-profiles' ||
        // Admin dashboard routes use requireAdminAuth (AdminToken or ADMIN Supabase JWT), except /admin/login
        req.path === '/admin/login' ||
        req.path.startsWith('/admin/');

    if (isPublicPath) {
        return next();
    }
    return supabaseAuth(req, res, next);
});

// ── Project Ownership Verification (Phase 1 Security Hardening) ──────
// Applies to all authenticated project-scoped routes.
// Runs AFTER supabaseAuth (so req.user is populated) but BEFORE controllers.
// Public routes are unaffected (they don't pass through supabaseAuth).
app.use('/api/projects/:id', (req, res, next) => {
    if (
        req.method === 'OPTIONS' ||
        req.path.startsWith('/public/') ||
        req.path === '/interest' ||
        req.path === '/request-access' ||
        req.path === '/access-status' ||
        req.path === '/follow' ||
        req.path === '/follow-status'
    ) {
        return next();
    }
    return requireProjectOwnership(req, res, next);
});
app.use('/api/documents/project/:projectId', (req, res, next) => {
    if (req.method === 'OPTIONS') return next();
    return requireProjectOwnership(req, res, next);
});

const ragController = new RagController();

// ── V19 Core Controllers & Jobs ──────────────────────────────────────
import { SprintController } from './controllers/SprintController';
import { WebhookController } from './controllers/WebhookController';
import { ExplorerController } from './controllers/ExplorerController';
import { computeExplorerRankScore, sortExplorersByRank } from './services/ExplorerRanking';
import { DomainController } from './controllers/DomainController';
import { ProfileSsrController } from './controllers/ProfileSsrController';
import { InteractionController } from './controllers/InteractionController';
import { DirectRequestController } from './controllers/DirectRequestController';
import { InteractionBlogController } from './controllers/InteractionBlogController';
import { DomainSsrController } from './controllers/DomainSsrController';
import { SparkController } from './controllers/SparkController';
import { SparkCommentController } from './controllers/SparkCommentController';
import { SparkInvitePassController } from './controllers/SparkInvitePassController';
import { ConnectionsController } from './controllers/ConnectionsController';
import { AccessChatController } from './controllers/AccessChatController';
import { DashboardController } from './controllers/DashboardController';
import { HelpedController } from './controllers/HelpedController';
import { HuddleSettingsController } from './controllers/HuddleSettingsController';
import { HuddleController } from './controllers/HuddleController';
import { registerHuddleNotices } from './services/HuddleNotices';
import { HuddleCompletionService } from './services/HuddleCompletionService';
import { AbuseCaseController } from './controllers/AbuseCaseController';
import { SafetyController } from './controllers/SafetyController';
import { isHuddlesEnabled, requireHuddlesEnabled } from './config/featureFlags';
import { initV19BackgroundJobs, stopV19BackgroundJobs } from './jobs';

// Public API routes (user-facing)
import { ProjectController } from './controllers/ProjectController';
const projectController = new ProjectController();

// ── V19 Sprint Endpoints ─────────────────────────────────────────────
app.post('/api/sprints/purchase', requireRole('FOUNDER', 'ADMIN'), (req, res) => SprintController.purchase(req, res));
app.get('/api/sprints/:id', (req, res) => SprintController.getById(req, res));
app.post('/api/sprints/:id/guarantee-claim', requireRole('FOUNDER', 'ADMIN'), (req, res) => SprintController.claimGuarantee(req, res));

// ── V19 Interactions Endpoints ───────────────────────────────────────
app.post('/api/interactions', requireRole('EXPLORER', 'FOUNDER', 'ADMIN'), (req, res) => InteractionController.submit(req, res));
app.post('/api/interactions/:id/respond', (req, res) => InteractionController.respond(req, res));
app.post('/api/interactions/:id/rate', (req, res) => InteractionController.rate(req, res));
app.post('/api/interactions/:id/helped', requireHuddlesEnabled, (req, res) => HelpedController.tap(req, res));
app.delete('/api/interactions/:id/helped', requireHuddlesEnabled, (req, res) => HelpedController.undo(req, res));
app.get('/api/interactions/:id', (req, res) => InteractionController.getById(req, res));

// ── V19 Direct Requests Endpoints ────────────────────────────────────
app.post('/api/direct-requests', requireRole('FOUNDER', 'ADMIN'), (req, res) => {
    if (isHuddlesEnabled()) {
        res.status(410).json({ error: 'Gone', message: 'Use Huddles' });
        return;
    }
    DirectRequestController.create(req, res);
});
app.post('/api/direct-requests/:id/accept', requireRole('EXPLORER', 'ADMIN'), (req, res) => DirectRequestController.accept(req, res));
app.post('/api/direct-requests/:id/decline', requireRole('EXPLORER', 'ADMIN'), (req, res) => DirectRequestController.decline(req, res));
app.get('/api/direct-requests/inbox', requireRole('EXPLORER', 'ADMIN'), (req, res) => DirectRequestController.getInbox(req, res));

// ── V19 Cashfree Webhook Endpoints ───────────────────────────────────
app.post('/api/webhooks/cashfree', (req, res) => WebhookController.handleCashfree(req, res));
app.post('/api/webhook/cashfree', (req, res) => WebhookController.handleCashfree(req, res));

// ── V19 Explorer & Domain Endpoints ──────────────────────────────────
app.get('/api/explorer/onboarding', (req, res) => ExplorerController.checkOnboarding(req, res));
app.post('/api/explorer/signup', (req, res) => ExplorerController.signup(req, res));
app.post('/api/explorer/linkedin-verify', (req, res) => ExplorerController.verifyLinkedIn(req, res));
app.post('/api/explorer/verify-linkedin', (req, res) => ExplorerController.verifyLinkedInUrl(req, res));
app.get('/api/explorer/check-username', (req, res) => ExplorerController.checkUsername(req, res));
app.post('/api/explorer/enroll', (req, res) => ExplorerController.enrollExplorer(req, res));
app.get('/api/explorer/founding-status', (req, res) => ExplorerController.getFoundingStatus(req, res));
app.get('/api/explorer/preview-feed', publicRateLimiter, (req, res) => ExplorerController.getPreviewFeed(req, res));
// Public Pioneer profile — no auth, rate-limited; must come BEFORE /:id generic routes
app.get('/api/explorer/profile/:username', publicRateLimiter, (req, res) => ExplorerController.getPublicProfile(req, res));
// Public paginated profile list for sitemap generation — no auth, rate-limited
app.get('/api/public/explorer-profiles', publicRateLimiter, (req, res) => ExplorerController.listPublicProfiles(req, res));

app.get('/api/public/explorers', publicRateLimiter, async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit as string, 10) || 50, 1), 100);
    const offset = Math.max(parseInt(req.query.offset as string, 10) || 0, 0);
    const domainSlug = typeof req.query.domain === 'string' ? req.query.domain.trim().toLowerCase() : '';
    const grade = typeof req.query.grade === 'string' ? req.query.grade.trim().toUpperCase() : '';
    const freeOnly = process.env.HUDDLES_ENABLED === 'true' && req.query.freeOnly === 'true';

    let query = supabase
      .from('explorer_profiles')
      .select(`
        id, user_id, username, display_name, pioneer_grade, pioneer_points,
        verified_interaction_count, avg_founder_rating, bio,
        linkedin_domain_tenure_years, fee_min_paise, fee_max_paise,
        is_founding_explorer, role_title, role_company, role_status,
        assists_count, huddles_count, paid_huddles_enabled, free_huddles_enabled, fixed_price_only,
        domains (name, slug)
      `)
      .eq('is_banned', false)
      .not('pioneer_grade', 'in', '("SUSPENDED","DELETED")');

    if (freeOnly) {
      query = query.eq('free_huddles_enabled', true);
    }

    if (grade && ['NEW', 'SCOUT', 'SEED', 'RISING', 'PRO'].includes(grade)) {
      query = query.eq('pioneer_grade', grade);
    }

    if (domainSlug) {
      const { data: dom } = await supabase
        .from('domains')
        .select('id')
        .eq('slug', domainSlug)
        .maybeSingle();
      if (dom?.id) {
        query = query.eq('domain_id', dom.id);
      }
    }

    const { data: rows, error } = await query;
    if (error) {
      return res.status(500).json({ error: error.message || 'Failed to load Explorers' });
    }

    const ranked = sortExplorersByRank(rows || []);
    const sliced = ranked.slice(offset, offset + limit);

    const profiles = sliced.map((ep: any) => ({
      id: ep.id,
      user_id: ep.user_id,
      username: ep.username,
      display_name: ep.display_name || ep.username || 'Explorer',
      pioneer_grade: ep.pioneer_grade || 'NEW',
      pioneer_points: Number(ep.pioneer_points || 0),
      rank_score: computeExplorerRankScore(ep),
      interaction_count: Number(ep.verified_interaction_count || 0),
      avg_rating: ep.avg_founder_rating !== null && ep.avg_founder_rating !== undefined ? Number(ep.avg_founder_rating) : null,
      bio: ep.bio || null,
      tenure_years: Number(ep.linkedin_domain_tenure_years || 0),
      fee_min_paise: Number(ep.fee_min_paise || 0),
      fee_max_paise: Number(ep.fee_max_paise || 0),
      is_founding_explorer: Boolean(ep.is_founding_explorer),
      role_title: ep.role_title || null,
      role_company: ep.role_company || null,
      role_status: ep.role_status || 'NONE',
      assists_count: Number(ep.assists_count || 0),
      huddles_count: Number(ep.huddles_count || 0),
      paid_huddles_enabled: Boolean(ep.paid_huddles_enabled),
      free_huddles_enabled: Boolean(ep.free_huddles_enabled),
      fixed_price_only: Boolean(ep.fixed_price_only),
      from_price_paise: null,
      domain: ep.domains ? { name: ep.domains.name, slug: ep.domains.slug } : null,
    }));

    return res.status(200).json({ profiles, total: ranked.length, offset, limit });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load Explorers' });
  }
});
app.get('/api/explorer/marketplace', publicRateLimiter, (req, res) => ExplorerController.getMarketplace(req, res));
app.post('/api/explorer/senior-fast-track/choice', requireRole('EXPLORER', 'ADMIN'), (req, res) => ExplorerController.chooseFastTrack(req, res));

// ── Stage 3: Streak, Holiday Pause, Daily Question, Threat Reports ────
app.get('/api/explorer/daily-question', requireRole('EXPLORER', 'ADMIN'), (req, res) => ExplorerController.getDailyQuestion(req, res));
app.post('/api/explorer/daily-question/answer', requireRole('EXPLORER', 'ADMIN'), (req, res) => ExplorerController.answerDailyQuestion(req, res));
app.get('/api/explorer/streak', requireRole('EXPLORER', 'ADMIN'), (req, res) => ExplorerController.getStreakSummary(req, res));
app.post('/api/explorer/holiday-pause', requireRole('EXPLORER', 'ADMIN'), (req, res) => ExplorerController.createHolidayPause(req, res));
app.post('/api/explorer/ratings/:sourceType/:sourceId/report-threat', requireRole('EXPLORER', 'ADMIN'), (req, res) => ExplorerController.reportRatingThreat(req, res));

// ── Huddles v2.1 Explorer Settings (T4) ──────────────────────────────
app.get('/api/explorer/huddle-settings', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleSettingsController.getSettings(req, res));
app.put('/api/explorer/huddle-settings', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleSettingsController.updateSettings(req, res));
app.put('/api/explorer/huddle-prices', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleSettingsController.updatePrices(req, res));
app.put('/api/explorer/availability', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleSettingsController.updateAvailability(req, res));
app.put('/api/explorer/role', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleSettingsController.updateRole(req, res));
app.post('/api/explorer/pan', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleSettingsController.submitPan(req, res));
app.get('/api/explorer/pan/status', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleSettingsController.getPanStatus(req, res));

// ── Huddles v2.1 Offers & Bargaining (T6) ────────────────────────────
app.post('/api/huddles', requireHuddlesEnabled, (req, res) => HuddleController.create(req, res));
app.get('/api/huddles', requireHuddlesEnabled, (req, res) => HuddleController.list(req, res));
app.get('/api/huddles/:id', requireHuddlesEnabled, (req, res) => HuddleController.getById(req, res));
app.post('/api/huddles/:id/counter', requireHuddlesEnabled, (req, res) => HuddleController.counter(req, res));
app.post('/api/huddles/:id/accept', requireHuddlesEnabled, (req, res) => HuddleController.accept(req, res));
app.post('/api/huddles/:id/decline', requireHuddlesEnabled, (req, res) => HuddleController.decline(req, res));
app.post('/api/huddles/:id/pay', requireHuddlesEnabled, (req, res) => HuddleController.pay(req, res));

// ── Huddles v2.1 Chat, Counters & Closing Notes (T8) ────────────────
app.post('/api/huddles/:id/messages', requireHuddlesEnabled, (req, res) => HuddleController.sendMessage(req, res));
app.get('/api/huddles/:id/messages', requireHuddlesEnabled, (req, res) => HuddleController.listMessages(req, res));
app.post('/api/huddles/:id/note', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleController.submitNote(req, res));
app.post('/api/huddles/:id/note/accept', requireHuddlesEnabled, (req, res) => HuddleController.acceptNote(req, res));
app.post('/api/huddles/:id/note/reject', requireHuddlesEnabled, (req, res) => HuddleController.rejectNote(req, res));

// ── Video calls in Huddles ───────────────────────────────────────────
app.get('/api/video-calls/status', VideoCallController.status);
app.post('/api/huddles/:id/calls', VideoCallController.start);
app.post('/api/video-calls/:id/accept', VideoCallController.accept);
app.post('/api/video-calls/:id/decline', VideoCallController.decline);
app.post('/api/video-calls/:id/end', VideoCallController.end);
app.post('/api/video-calls/:id/beat', VideoCallController.beat);

// ── Huddles v2.1 Completion, Reviews & Showcase Consent (T10) ───────
HuddleCompletionService.registerCompletionTransitionHook();
registerHuddleNotices();
app.post('/api/huddles/:id/review', requireHuddlesEnabled, (req, res) => HuddleController.submitReview(req, res));
app.put('/api/huddles/:id/showcase-consent', requireHuddlesEnabled, (req, res) => HuddleController.updateShowcaseConsent(req, res));
app.put('/api/explorer/showcase/:huddleId/pin', requireHuddlesEnabled, requireRole('EXPLORER', 'ADMIN'), (req, res) => HuddleController.pinShowcase(req, res));

// ── Huddles v2.1 Explorer Card API (T11) ─────────────────────────────
app.get('/api/explorers/:id/huddle-card', requireHuddlesEnabled, (req, res) => HuddleController.getExplorerHuddleCard(req, res));

// ── V19 Spark Endpoints (Task 1 & 2) ──────────────────────────────────
app.get('/api/sparks', publicRateLimiter, (req, res) => SparkController.listSparks(req, res));
app.post('/api/sparks', (req, res) => SparkController.createSpark(req, res));
app.post('/api/sparks/:id/spotlight', requireRole('FOUNDER', 'ADMIN'), (req, res) => SparkController.createSpotlight(req, res));
app.put('/api/sparks/:id/tags', (req, res) => SparkController.updateSparkTags(req, res));
app.get('/api/sparks/:id/comments', publicRateLimiter, (req, res) => SparkCommentController.getComments(req, res));
app.post('/api/sparks/:id/comments', (req, res) => SparkCommentController.createComment(req, res));
app.patch('/api/sparks/:id/comments/:commentId', (req, res) => SparkCommentController.updateComment(req, res));
app.delete('/api/sparks/:id/comments/:commentId', (req, res) => SparkCommentController.deleteComment(req, res));
app.get('/api/founder/active-spark-passes', (req, res) => SparkInvitePassController.listActivePasses(req, res));
app.get('/api/sparks/:id/invite-status', (req, res) => SparkInvitePassController.getStatus(req, res));
app.get('/api/sparks/:id/invitable-explorers', (req, res) => SparkInvitePassController.listExplorers(req, res));
app.post('/api/sparks/:id/invite-pass', (req, res) => SparkInvitePassController.purchasePass(req, res));
app.post('/api/sparks/:id/invites', (req, res) => SparkInvitePassController.sendInvite(req, res));
// Public unauthenticated preview — rate-limited; accessible under both paths
app.get('/api/sparks/preview', publicRateLimiter, (req, res) => SparkController.getPreviewSparks(req, res));
app.get('/api/public/sparks/preview', publicRateLimiter, (req, res) => SparkController.getPreviewSparks(req, res));
app.get('/api/sparks/:id', (req, res) => SparkController.getSparkById(req, res));

// ── V19 Dashboard & Wallet Endpoints (Task 5, 6, 7) ───────────────────
app.get('/api/dashboard/founder', (req, res) => DashboardController.getFounderDashboard(req, res));
app.get('/api/dashboard/explorer', (req, res) => DashboardController.getExplorerDashboard(req, res));
app.get('/api/wallet', (req, res) => DashboardController.getWallet(req, res));

app.get('/api/domains', (req, res) => DomainController.listDomains(req, res));
app.get('/api/domains/:slug', (req, res) => DomainController.getDomainBySlug(req, res));
app.post('/api/domains/:slug/waitlist', (req, res) => DomainController.joinWaitlist(req, res));

// ── V19 Pioneer Profile SSR Endpoints ─────────────────────────────────
app.get('/explorer/:username', (req, res) => ProfileSsrController.renderProfile(req, res));
app.get('/api/ssr/explorer/:username', (req, res) => ProfileSsrController.renderProfile(req, res));

// ── V19 Domain & Blog SSR Endpoints (Task 2 & 3) ──────────────────────
app.get('/api/blog/:slug', (req, res) => InteractionBlogController.getBySlug(req, res));
app.get('/blog/:slug', (req, res) => InteractionBlogController.renderBlogSsr(req, res));
app.get('/api/ssr/blog/:slug', (req, res) => InteractionBlogController.renderBlogSsr(req, res));
app.get('/domain/:slug', (req, res) => DomainSsrController.renderDomain(req, res));
app.get('/api/ssr/domain/:slug', (req, res) => DomainSsrController.renderDomain(req, res));

app.get('/api/projects', (req, res) => projectController.getProjects(req, res));
app.post('/api/projects', (req, res) => projectController.createProject(req, res));
app.get('/api/projects/:id', (req, res) => projectController.getProject(req, res));
app.put('/api/projects/:id', (req, res) => projectController.updateProject(req, res));
app.delete('/api/projects/:id', (req, res) => projectController.deleteProject(req, res));
app.post('/api/projects/:id/publish', (req, res) => projectController.setPublishStatus(req, res, 'published'));
app.post('/api/projects/:id/unpublish', (req, res) => projectController.setPublishStatus(req, res, 'draft'));

// Document API routes
import { DocumentController, uploadMiddleware } from './controllers/DocumentController';
const documentController = new DocumentController();

app.get('/api/documents/project/:projectId', (req, res) => documentController.getProjectDocuments(req, res));
app.post('/api/documents/project/:projectId', uploadMiddleware, (req, res) => documentController.uploadDocument(req, res));
app.post('/api/documents/project/:projectId/text', (req, res) => documentController.createTextDocument(req, res));
app.post('/api/documents/:documentId/retry', (req, res) => documentController.retryDocument(req, res));
app.put('/api/documents/:documentId/replace', uploadMiddleware, (req, res) => documentController.replaceDocument(req, res));
app.patch('/api/documents/:documentId', (req, res) => documentController.renameDocument(req, res));
app.delete('/api/documents/:documentId', (req, res) => documentController.deleteDocument(req, res));
app.post('/api/documents/project/:projectId/refresh', (req, res) => documentController.refreshDocuments(req, res));

// Chat API routes
import { ChatController } from './controllers/ChatController';
const chatController = new ChatController();

app.post('/api/projects/:id/chat', sanitizeChatInput, (req, res) => chatController.chatWithProject(req, res));

// Public chat endpoint (no auth required) — dedicated 10 req/min limiter + input sanitization
app.post('/api/public/projects/:id/chat', chatbotRateLimiter, sanitizeChatInput, (req, res) => chatController.publicChatWithProject(req, res));

// Public project endpoints (no auth required)
app.post('/api/public/ai-characters/:slug/chat', chatbotRateLimiter, aiCharacterDailyLimiter, chatWithAiCharacter);
app.get('/api/public/health', (req, res) => res.json({ status: 'healthy', timestamp: new Date().toISOString() }));
app.get('/api/public/projects/id/:projectId', publicRateLimiter, (req, res) => projectController.getPublicProjectById(req, res));
app.get('/api/public/projects/blog/:slug', publicRateLimiter, (req, res) => blogController.getPublicBlog(req, res));
app.get('/api/public/projects/:projectId/blog', publicRateLimiter, (req, res) => blogController.getPublicBlog(req, res));
app.get('/api/public/projects/:projectId/early-access-price', publicRateLimiter, (req, res) => projectController.getEarlyAccessPrice(req, res));
app.get('/api/public/projects/:projectId/comments', publicRateLimiter, (req, res) => projectController.getPublicComments(req, res));
app.get('/api/public/projects/:slug', publicRateLimiter, (req, res) => projectController.getPublicProject(req, res));

import { supabase } from './config/supabase';

const FALLBACK_SPOTLIGHT_PITCHES = [
    {
        projectId: 'spk-002',
        title: 'PayLedger — Cross-Border Treasury Protocol',
        oneLineSummary: 'Instant settlement rails aggregator for SMEs paying remote contractors in Asia. Our protocol cuts foreign exchange spreads by 80% using localized liquidity corridors.',
        slug: 'payledger',
        elevatorPitchUrl: null,
        elevatorPitchThumbnail: null,
        elevatorPitchDuration: 45,
        coverImageUrl: null,
        authorName: 'Aarav Mehta',
        authorProfileImageUrl: null,
        domain: 'FinTech',
        traction: '$180k monthly transfer volume across 4 corridors',
        biggestUnknown: 'Regulatory licensing thresholds across Southeast Asian central banks',
        isSparkSpotlight: true,
    },
    {
        projectId: 'spk-001',
        title: 'NexaFlow — Real-time B2B Churn Prevention Co-pilot',
        oneLineSummary: 'AI co-pilot that detects churn risk from product telemetry in real time and triggers proactive retention playbooks automatically before customers cancel.',
        slug: 'nexaflow',
        elevatorPitchUrl: null,
        elevatorPitchThumbnail: null,
        elevatorPitchDuration: 38,
        coverImageUrl: null,
        authorName: 'Priya Nair',
        authorProfileImageUrl: null,
        domain: 'B2B SaaS',
        traction: '12 beta design partners across mid-market SaaS',
        biggestUnknown: 'Will CS teams trust automated intervention playbooks?',
        isSparkSpotlight: true,
    },
    {
        projectId: 'spk-003',
        title: 'PulseMD — Ambient Pediatric Clinical Scribe',
        oneLineSummary: 'Ambient voice-to-EMR synthesis for outpatient pediatric clinics. Doctors save 2.5 hours every evening with 98% accurate medical terminology parsing.',
        slug: 'pulsemd',
        elevatorPitchUrl: null,
        elevatorPitchThumbnail: null,
        elevatorPitchDuration: 52,
        coverImageUrl: null,
        authorName: 'Dr. Rohan Kapoor',
        authorProfileImageUrl: null,
        domain: 'HealthTech',
        traction: 'Active pilot in 3 regional pediatric centers',
        biggestUnknown: 'Hospital IT approval latency for cloud audio processing',
        isSparkSpotlight: true,
    },
    {
        projectId: 'spk-004',
        title: 'DevAgent — Automated Flaky Test Healer',
        oneLineSummary: 'Automated flaky end-to-end test healer for CI pipelines. We observe test flakiness in real time and submit targeted PR patches.',
        slug: 'devagent',
        elevatorPitchUrl: null,
        elevatorPitchThumbnail: null,
        elevatorPitchDuration: 32,
        coverImageUrl: null,
        authorName: 'Kabir Sharma',
        authorProfileImageUrl: null,
        domain: 'AI & Developer Tools',
        traction: '1,200 GitHub stars and 40 company installs',
        biggestUnknown: 'Willingness to merge automated synchronization PRs',
        isSparkSpotlight: true,
    },
    {
        projectId: 'spk-005',
        title: 'SkillSprint — Micro-credentials for Vocational Tech',
        oneLineSummary: 'Modular 14-day employer-verified learning paths for career pivoters. Candidates complete actual pull requests reviewed by senior engineers.',
        slug: 'skillsprint',
        elevatorPitchUrl: null,
        elevatorPitchThumbnail: null,
        elevatorPitchDuration: 40,
        coverImageUrl: null,
        authorName: 'Ananya Verma',
        authorProfileImageUrl: null,
        domain: 'EdTech',
        traction: '2 hiring partner commitments for top 10% cohort grads',
        biggestUnknown: 'Candidate completion rates for self-paced simulations',
        isSparkSpotlight: true,
    },
];

import { LocalV19Store } from './services/LocalV19Store';
import { isLocalStoreEnabled } from './config/featureFlags';

import { SPARK_FEED_STATES } from './constants/sparkStates';

app.get('/api/public/spotlights', publicRateLimiter, async (req, res) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit as string, 10) || 24, 1), 60);
        const offset = Math.max(parseInt(req.query.offset as string, 10) || 0, 0);
        const domainFilter = typeof req.query.domain === 'string' ? req.query.domain.trim().toLowerCase() : '';
        const queryFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
        const sortBy = typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : 'newest';

        let viewerId: string | null = null;
        const authHdr = String(req.headers.authorization || '');
        if (authHdr.startsWith('Bearer ')) {
            const token = authHdr.slice(7).trim();
            if (token) {
                try {
                    const { data: viewerRes } = await supabase.auth.getUser(token);
                    if (viewerRes?.user?.id) viewerId = viewerRes.user.id;
                } catch { }
            }
        }

        const { SafetyEnforcementService } = await import('./services/SafetyEnforcementService');
        const [
            projectsRes,
            blogsRes,
            spotlightsRes,
            interactionsRes,
            membersRes,
            clustersRes,
            usersRes,
            explorerProfilesRes,
            bannedIds,
            hiddenSpotlights,
            blockedUserIds,
        ] = await Promise.all([
            supabase
                .from('projects')
                .select('id, title, slug, one_line_summary, introduction, industry, status, elevator_pitch_url, elevator_pitch_thumbnail, pitch_view_count, owner_id, deleted, created_at, updated_at')
                .order('updated_at', { ascending: false }),
            supabase.from('blogs').select('project_id, heading, cover_image_url'),
            supabase.from('spotlights').select('id, spark_id, project_id, state'),
            supabase.from('interactions').select('id, spark_id, spotlight_id'),
            supabase.from('audience_members').select('project_id, interested_at, feedback_submitted_at, total_questions'),
            supabase.from('question_clusters').select('project_id'),
            supabase.from('users').select('id, name, profile_image_url'),
            supabase.from('explorer_profiles').select('user_id, display_name'),
            PublicVisibilityService.getBannedUserIds(),
            SafetyEnforcementService.getHiddenTargetIds('SPOTLIGHT'),
            SafetyEnforcementService.getBlockedUserIdsFor(viewerId),
        ]);

        if (projectsRes.error) {
            return res.status(500).json({ error: projectsRes.error.message || 'Failed to fetch Spotlights' });
        }

        const visibleProjects = (projectsRes.data || []).filter(
            (p: any) =>
                PublicVisibilityService.isProjectStatusPublished(p) &&
                !bannedIds.has(String(p.owner_id || '')) &&
                !hiddenSpotlights.has(String(p.id)) &&
                !blockedUserIds.has(String(p.owner_id || ''))
        );

        const blogByProject = new Map<string, any>((blogsRes.data || []).map((b: any) => [b.project_id, b]));
        const spotlightByProject = new Map<string, any>();
        for (const sp of spotlightsRes.data || []) {
            if (sp.project_id) spotlightByProject.set(sp.project_id, sp);
        }

        const interactionsBySpotlight = new Map<string, number>();
        const interactionsBySpark = new Map<string, number>();
        for (const row of (interactionsRes.data || []) as any[]) {
            if (row.spotlight_id) {
                interactionsBySpotlight.set(row.spotlight_id, (interactionsBySpotlight.get(row.spotlight_id) || 0) + 1);
            }
            if (row.spark_id) {
                interactionsBySpark.set(row.spark_id, (interactionsBySpark.get(row.spark_id) || 0) + 1);
            }
        }

        const membersCountMap = new Map<string, number>();
        const memberInteractionsMap = new Map<string, number>();
        const interestCountMap = new Map<string, number>();
        for (const m of (membersRes.data || []) as any[]) {
            if (!m.project_id) continue;
            membersCountMap.set(m.project_id, (membersCountMap.get(m.project_id) || 0) + 1);
            if (m.interested_at) {
                interestCountMap.set(m.project_id, (interestCountMap.get(m.project_id) || 0) + 1);
            }
            if (m.interested_at || m.feedback_submitted_at || Number(m.total_questions || 0) > 0) {
                memberInteractionsMap.set(m.project_id, (memberInteractionsMap.get(m.project_id) || 0) + 1);
            }
        }

        const clustersCountMap = new Map<string, number>();
        for (const c of (clustersRes.data || []) as any[]) {
            if (c.project_id) {
                clustersCountMap.set(c.project_id, (clustersCountMap.get(c.project_id) || 0) + 1);
            }
        }

        const userNameMap = new Map<string, { name: string; avatar: string | null }>();
        for (const u of (usersRes.data || []) as any[]) {
            userNameMap.set(u.id, {
                name: String(u.name || '').trim(),
                avatar: u.profile_image_url || null,
            });
        }
        const explorerNameMap = new Map<string, string>(
            ((explorerProfilesRes.data || []) as any[])
                .filter((ep) => ep.user_id && ep.display_name)
                .map((ep) => [ep.user_id, String(ep.display_name).trim()])
        );

        let items = visibleProjects.map((p: any) => {
            const blog = blogByProject.get(p.id);
            const sp = spotlightByProject.get(p.id);
            const pitchViews = Number(p.pitch_view_count || 0);
            const membersCount = membersCountMap.get(p.id) || 0;
            const clustersCount = clustersCountMap.get(p.id) || 0;
            const views = Math.max(pitchViews, membersCount, clustersCount);

            const explorerInts =
                (sp?.id ? interactionsBySpotlight.get(sp.id) || 0 : 0) +
                (sp?.spark_id ? interactionsBySpark.get(sp.spark_id) || 0 : 0);
            const audienceInts = memberInteractionsMap.get(p.id) || 0;
            const interactionCount = explorerInts + audienceInts;

            const ownerUser = userNameMap.get(p.owner_id);
            const authorName = ownerUser?.name || explorerNameMap.get(p.owner_id) || 'Founder';

            return {
                id: p.id,
                spotlightId: sp?.id || null,
                sparkId: sp?.spark_id || null,
                title: blog?.heading || p.title,
                slug: p.slug || p.id,
                oneLineSummary: p.one_line_summary || p.introduction || null,
                coverImageUrl: blog?.cover_image_url || p.elevator_pitch_thumbnail || null,
                domain: p.industry || 'Spotlight',
                status: p.status,
                views,
                interactionCount,
                interestCount: interestCountMap.get(p.id) || 0,
                hasPitchVideo: Boolean(p.elevator_pitch_url && String(p.elevator_pitch_url).trim()),
                authorId: p.owner_id || null,
                authorName,
                authorProfileImageUrl: ownerUser?.avatar || null,
                createdAt: p.created_at,
                updatedAt: p.updated_at || p.created_at,
            };
        });

        if (domainFilter && domainFilter !== 'all') {
            const normalizedFilter = domainFilter.replace(/[^a-z0-9]/g, '');
            items = items.filter((item: any) => {
                const domNorm = String(item.domain || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                return domNorm === normalizedFilter || String(item.domain || '').toLowerCase().includes(domainFilter);
            });
        }

        if (queryFilter) {
            items = items.filter((item: any) =>
                `${item.title} ${item.oneLineSummary || ''} ${item.domain || ''} ${item.authorName || ''}`
                    .toLowerCase()
                    .includes(queryFilter)
            );
        }

        if (sortBy === 'views') {
            items.sort((a: any, b: any) => b.views - a.views || (new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()));
        } else if (sortBy === 'interactions') {
            items.sort((a: any, b: any) => b.interactionCount - a.interactionCount || b.views - a.views);
        }

        const page = items.slice(offset, offset + limit);
        return res.json({
            spotlights: page,
            total: items.length,
            hasMore: offset + page.length < items.length,
            nextOffset: offset + page.length,
        });
    } catch (error) {
        console.error('[SpotlightFeed] error fetching spotlights:', error);
        return res.status(500).json({ error: 'Failed to fetch Spotlights' });
    }
});

app.get('/api/public/pitches', publicRateLimiter, async (req, res) => {
    try {
        const limit = parseInt(req.query.limit as string) || 30;
        const offset = parseInt(req.query.offset as string) || 0;
        const excludeRaw = typeof req.query.exclude === 'string' ? req.query.exclude : '';
        const excludeIds = new Set(
            excludeRaw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
        );

        // Optional authenticated visitor context for Reel personalization (domain + followed startups)
        let viewerId: string | null = null;
        let viewerDomainName: string | null = null;
        const followedProjectIds = new Set<string>();
        const authHdr = String(req.headers.authorization || '');
        if (authHdr.startsWith('Bearer ')) {
            const token = authHdr.slice(7).trim();
            if (token) {
                try {
                    const { data: viewerRes } = await supabase.auth.getUser(token);
                    if (viewerRes?.user?.id) {
                        viewerId = viewerRes.user.id;
                        const [followsRes, explorerDomRes] = await Promise.all([
                            supabase.from('startup_follows').select('project_id').eq('user_id', viewerId),
                            supabase.from('explorer_profiles').select('primary_domain_id, domains(name)').eq('user_id', viewerId).maybeSingle(),
                        ]);
                        for (const f of followsRes.data || []) {
                            if (f.project_id) followedProjectIds.add(f.project_id);
                        }
                        viewerDomainName = String((explorerDomRes.data as any)?.domains?.name || '').trim().toLowerCase() || null;
                    }
                } catch { }
            }
        }

        const { SafetyEnforcementService } = await import('./services/SafetyEnforcementService');
        const [promotionsRes, blogsRes, projectsRes, spotlightsRes, usersRes, explorerProfilesRes, interestRowsRes, bannedIds, hiddenReels, hiddenSpotlights, blockedUserIds] = await Promise.all([
            supabase.from('blog_promotions').select('*').eq('status', 'ACTIVE').order('created_at', { ascending: false }),
            supabase.from('blogs').select('id, heading, project_id, cover_image_url'),
            supabase.from('projects').select('id, title, slug, one_line_summary, introduction, industry, status, elevator_pitch_url, elevator_pitch_thumbnail, elevator_pitch_duration, owner_id, deleted, created_at').order('created_at', { ascending: false }),
            supabase.from('spotlights').select('id, spark_id, project_id, founder_id, domain_id, elevator_pitch_video_url, elevator_pitch_text, state'),
            supabase.from('users').select('id, name, profile_image_url'),
            supabase.from('explorer_profiles').select('user_id, display_name'),
            supabase.from('audience_members').select('project_id').not('interested_at', 'is', null),
            PublicVisibilityService.getBannedUserIds(),
            SafetyEnforcementService.getHiddenTargetIds('REEL'),
            SafetyEnforcementService.getHiddenTargetIds('SPOTLIGHT'),
            SafetyEnforcementService.getBlockedUserIdsFor(viewerId),
        ]);

        const dbError =
            promotionsRes.error ||
            blogsRes.error ||
            projectsRes.error ||
            spotlightsRes.error ||
            usersRes.error;
        if (dbError && !isLocalStoreEnabled()) {
            console.error('[PitchController] database error fetching pitches:', dbError);
            return res.status(500).json({ error: dbError.message || 'Failed to fetch pitches' });
        }

        const promotions: any[] = promotionsRes.data || [];
        const blogs: any[] = blogsRes.data || [];
        // H1 + H9 + K1 + K2b: Only published, non-deleted, non-banned, non-hidden, non-blocked projects appear in reels
        const projects: any[] = (projectsRes.data || []).filter(
            (p: any) =>
                PublicVisibilityService.isProjectStatusPublished(p) &&
                !bannedIds.has(String(p.owner_id || '')) &&
                !hiddenReels.has(String(p.id)) &&
                !hiddenSpotlights.has(String(p.id)) &&
                !blockedUserIds.has(String(p.owner_id || ''))
        );
        const spotlights: any[] = spotlightsRes.data || [];
        const users: any[] = usersRes.data || [];
        const explorerProfiles: any[] = explorerProfilesRes.data || [];

        const interestCountMap = new Map<string, number>();
        for (const r of (interestRowsRes.data || []) as any[]) {
            if (r.project_id) {
                interestCountMap.set(r.project_id, (interestCountMap.get(r.project_id) || 0) + 1);
            }
        }

        const projectMap = new Map<string, any>(projects.map((p: any) => [p.id, p]));
        const blogByProjectMap = new Map<string, any>(blogs.map((b: any) => [b.project_id, b]));
        const spotlightByProjectMap = new Map<string, any>();
        const spotlightBySparkMap = new Map<string, any>();
        for (const sp of spotlights) {
            if (sp.project_id) spotlightByProjectMap.set(sp.project_id, sp);
            if (sp.spark_id) spotlightBySparkMap.set(sp.spark_id, sp);
        }

        const userMap = new Map<string, { id: string; name: string; emailPrefix: string; profile_image_url: string | null }>();
        for (const u of users) {
            const emailPrefix = String(u.email?.split('@')[0] || '').trim();
            userMap.set(u.id, {
                id: u.id,
                name: String(u.name || emailPrefix || '').trim(),
                emailPrefix,
                profile_image_url: u.profile_image_url || null,
            });
        }
        const explorerNameMap = new Map<string, string>(
            explorerProfiles
                .filter((ep: any) => ep.user_id && ep.display_name)
                .map((ep: any) => [ep.user_id, String(ep.display_name).trim()])
        );

        const needsAuthNameLookup = (uid?: string | null) => {
            if (!uid) return false;
            const entry = userMap.get(uid);
            return !entry?.name || (entry.emailPrefix && entry.name === entry.emailPrefix);
        };

        // Collect all founder/owner user IDs needing real display names from auth.users if missing or only email prefix
        const ownerIdsToResolve = new Set<string>();
        for (const p of projects) {
            if (p.owner_id && needsAuthNameLookup(p.owner_id)) ownerIdsToResolve.add(p.owner_id);
        }
        if (ownerIdsToResolve.size > 0) {
            await Promise.all(
                Array.from(ownerIdsToResolve).slice(0, 50).map(async (uid) => {
                    try {
                        const { data: authRes } = await supabase.auth.admin.getUserById(uid);
                        const au = authRes?.user;
                        if (au) {
                            const meta = au.user_metadata || {};
                            const emailPrefix = String(au.email?.split('@')[0] || '').trim();
                            const resolved =
                                String(meta.full_name || meta.name || explorerNameMap.get(uid) || userMap.get(uid)?.name || emailPrefix || '').trim();
                            if (resolved) {
                                const prev = userMap.get(uid);
                                userMap.set(uid, {
                                    id: uid,
                                    name: resolved,
                                    emailPrefix,
                                    profile_image_url: prev?.profile_image_url || meta.avatar_url || null,
                                });
                            }
                        }
                    } catch {
                        // non-blocking
                    }
                })
            );
        }

        const resolveFounder = (uid?: string | null) => {
            if (!uid) return { id: null, name: 'Founder', profile_image_url: null };
            const u = userMap.get(uid);
            const name = u?.name || explorerNameMap.get(uid) || 'Founder';
            return { id: uid, name, profile_image_url: u?.profile_image_url || null };
        };

        const items: any[] = [];
        const seenIds = new Set<string>(excludeIds);
        const seenSparkIds = new Set<string>();

        const buildProjectReelItem = (project: any, promoBlog?: any) => {
            if (!project || seenIds.has(project.id)) return null;
            const linkedSpot = spotlightByProjectMap.get(project.id);
            if (linkedSpot?.spark_id && seenSparkIds.has(linkedSpot.spark_id)) return null;
            if (linkedSpot?.spark_id && excludeIds.has(linkedSpot.spark_id)) return null;

            const videoUrl = project.elevator_pitch_url || linkedSpot?.elevator_pitch_video_url || null;
            // Item 22: Show ONLY published projects with videos in Reels
            if (!videoUrl || !String(videoUrl).trim()) return null;

            seenIds.add(project.id);
            if (linkedSpot?.spark_id) {
                seenSparkIds.add(linkedSpot.spark_id);
                seenIds.add(linkedSpot.spark_id);
            }

            const blog = promoBlog || blogByProjectMap.get(project.id);
            const author = resolveFounder(project.owner_id);

            return {
                projectId: project.id,
                sparkId: linkedSpot?.spark_id || null,
                isSpotlight: Boolean(linkedSpot) || String(project.status || '').toLowerCase() === 'published',
                title: blog?.heading || project.title,
                oneLineSummary: project.one_line_summary || project.introduction || null,
                slug: project.slug || project.id,
                elevatorPitchUrl: videoUrl,
                elevatorPitchThumbnail: project.elevator_pitch_thumbnail || null,
                elevatorPitchDuration: project.elevator_pitch_duration || null,
                coverImageUrl: blog?.cover_image_url || null,
                authorId: author.id,
                authorName: author.name,
                authorProfileImageUrl: author.profile_image_url,
                domain: project.industry || 'Spotlight',
                interestCount: interestCountMap.get(project.id) || 0,
            };
        };

        // 1. Active promoted elevator pitches with videos
        for (const promo of promotions) {
            const blog = blogs.find((b: any) => b.id === promo.blog_id);
            if (!blog) continue;
            const project = projectMap.get(blog.project_id);
            const item = buildProjectReelItem(project, blog);
            if (item) items.push(item);
        }

        // 2. Collect remaining published video Spotlights and mix new, user's domain, and followed startups
        const followedBucket: any[] = [];
        const domainBucket: any[] = [];
        const freshBucket: any[] = [];

        for (const project of projects) {
            const item = buildProjectReelItem(project);
            if (!item) continue;
            if (followedProjectIds.has(project.id)) {
                followedBucket.push(item);
            } else if (viewerDomainName && String(project.industry || '').toLowerCase().includes(viewerDomainName)) {
                domainBucket.push(item);
            } else {
                freshBucket.push(item);
            }
        }

        // Round-robin mix: new startup -> domain startup -> followed startup -> repeat
        while (freshBucket.length > 0 || domainBucket.length > 0 || followedBucket.length > 0) {
            if (freshBucket.length > 0) items.push(freshBucket.shift()!);
            if (domainBucket.length > 0) items.push(domainBucket.shift()!);
            if (followedBucket.length > 0) items.push(followedBucket.shift()!);
        }

        if (items.length === 0) {
            return res.json([]);
        }

        return res.json(items.slice(offset, offset + limit));
    } catch (error) {
        console.error('[PitchController] error fetching pitches:', error);
        return res.status(500).json({ error: 'Failed to fetch pitches' });
    }
});

// Blog API routes (authenticated)
import { BlogController } from './controllers/BlogController';
const blogController = new BlogController();

app.get('/api/projects/:projectId/blog', (req, res) => blogController.getBlog(req, res));
app.put('/api/projects/:projectId/blog', (req, res) => blogController.upsertBlog(req, res));

// Audience routes (authenticated)
import { AudienceController } from './controllers/AudienceController';
const audienceController = new AudienceController();

app.get('/api/projects/:projectId/audience', (req, res) => audienceController.getAudience(req, res));
app.post('/api/projects/:id/interest', (req, res) => audienceController.recordInterest(req, res));
app.post('/api/projects/:id/request-access', (req, res) => audienceController.requestAccess(req, res));
app.get('/api/projects/:id/access-status', (req, res) => audienceController.getAccessStatus(req, res));
app.post('/api/projects/:id/access-requests/:memberId/decide', (req, res) => audienceController.decideAccessRequest(req, res));
app.put('/api/projects/:projectId/leads/:memberId/note', (req, res) => audienceController.saveLeadNote(req, res));
app.get('/api/projects/:projectId/leads/export.csv', (req, res) => audienceController.exportLeadsCsv(req, res));
app.post('/api/projects/:id/follow', (req, res) => ConnectionsController.followProject(req, res));
app.delete('/api/projects/:id/follow', (req, res) => ConnectionsController.unfollowProject(req, res));
app.post('/api/bookmarks', (req, res) => ConnectionsController.addBookmark(req, res));
app.delete('/api/bookmarks/:targetType/:targetId', (req, res) => ConnectionsController.removeBookmark(req, res));
app.get('/api/me/connections', (req, res) => ConnectionsController.getMyConnections(req, res));
app.get('/api/me/following-feed', (req, res) => ConnectionsController.getFollowingFeed(req, res));
app.get('/api/public/founders/:userId', publicRateLimiter, (req, res) => ConnectionsController.getPublicFounderProfile(req, res));
app.get('/api/access-chats', (req, res) => AccessChatController.listChats(req, res));
app.get('/api/access-chats/:chatId', (req, res) => AccessChatController.getChat(req, res));
app.post('/api/access-chats/:chatId/messages', (req, res) => AccessChatController.sendMessage(req, res));
app.post('/api/access-chats/:chatId/close', (req, res) => AccessChatController.closeOrBlockChat(req, res, 'CLOSED'));
app.post('/api/access-chats/:chatId/block', (req, res) => AccessChatController.closeOrBlockChat(req, res, 'BLOCKED'));
app.get('/api/notifications', (req, res) => ConnectionsController.listNotifications(req, res));
app.post('/api/notifications/:id/read', (req, res) => ConnectionsController.markRead(req, res));
app.post('/api/notifications/devices', (req, res) => ConnectionsController.saveDevice(req, res));
app.post('/api/notifications/devices/remove', (req, res) => ConnectionsController.removeDevice(req, res));
app.post('/api/notifications/read-all', (req, res) => ConnectionsController.markAllRead(req, res));
app.get('/api/notification-preferences', (req, res) => ConnectionsController.getPreferences(req, res));
app.put('/api/notification-preferences', (req, res) => ConnectionsController.updatePreferences(req, res));
app.get('/api/public/unsubscribe', publicRateLimiter, (req, res) => ConnectionsController.publicUnsubscribe(req, res));
app.post('/api/public/unsubscribe', publicRateLimiter, (req, res) => ConnectionsController.publicUnsubscribe(req, res));
app.get('/api/projects/:projectId/visitor-questions', supabaseAuth, (req, res) => audienceController.listVisitorQuestions(req, res));
app.post('/api/projects/:projectId/visitor-questions/:questionId/reply', supabaseAuth, (req, res) => audienceController.replyVisitorQuestion(req, res));
// What visitors asked the Spotlight chatbot. The ownership check on /api/projects/:id keeps this to the founder.
app.get('/api/projects/:projectId/chatbot-questions', supabaseAuth, async (req, res) => {
    try {
        return res.json(await listQuestions(req.params.projectId));
    } catch (error) {
        console.error('[ChatbotQuestions] list error:', (error as Error).message);
        return res.status(500).json({ error: 'Could not load the questions' });
    }
});
app.post('/api/projects/:projectId/chatbot-questions/:questionId/answer', supabaseAuth, async (req, res) => {
    const answer = String(req.body?.answer || '').trim();
    if (answer.length < 2 || answer.length > 2000) {
        return res.status(400).json({ error: 'Write an answer of 2 to 2000 characters' });
    }
    try {
        const taught = await teachAnswer(req.params.projectId, req.params.questionId, req.user!.id, answer);
        return taught ? res.json(taught) : res.status(404).json({ error: 'Question not found' });
    } catch (error) {
        console.error('[ChatbotQuestions] answer error:', (error as Error).message);
        return res.status(500).json({ error: 'Could not save your answer' });
    }
});
app.get('/api/public/projects/:id/faqs', publicRateLimiter, async (req, res) => {
    try {
        const projectId = String(req.params.id || '').trim();
        const visible = await PublicVisibilityService.getPublicProjectIfVisible(projectId);
        if (!visible) {
            return res.status(404).json({ error: 'Spotlight not found' });
        }
        const { data: answered } = await supabase
            .from('spotlight_visitor_questions')
            .select('id, question, answer, answered_at')
            .eq('project_id', projectId)
            .eq('status', 'ANSWERED')
            .not('answer', 'is', null)
            .order('answered_at', { ascending: false })
            .limit(20);
        return res.json({ faqs: answered || [] });
    } catch {
        return res.json({ faqs: [] });
    }
});
/** The optional signed-in person, so blocks count in search. Search also works logged out. */
async function searchParams(req: any) {
    const text = (v: unknown) => (typeof v === 'string' ? v : null);
    let viewerUserId: string | null = req.user?.id || null;
    const authHdr = String(req.headers.authorization || '');
    if (!viewerUserId && authHdr.startsWith('Bearer ')) {
        try {
            const { data: vr } = await supabase.auth.getUser(authHdr.slice(7).trim());
            viewerUserId = vr?.user?.id || null;
        } catch {}
    }
    return { query: text(req.query.q) || '', domain: text(req.query.domain), type: text(req.query.type) || 'all', viewerUserId };
}
app.get('/api/public/search', searchRateLimiter, async (req, res) => {
    try {
        const { searchService } = await import('./services/SearchService');
        return res.json(await searchService.search(await searchParams(req)));
    } catch (error) {
        console.error('[Search] public search error:', error);
        return res.status(500).json({ error: 'Search temporarily unavailable' });
    }
});
// The written answer comes after the results, so AI never slows the search down.
app.get('/api/public/search/answer', searchAnswerRateLimiter, async (req, res) => {
    try {
        const { searchService } = await import('./services/SearchService');
        const params = await searchParams(req);
        return res.json(await searchService.writtenAnswer({ ...params, person: params.viewerUserId || `ip:${req.ip}` }));
    } catch (error) {
        console.error('[Search] written answer error:', (error as Error)?.message);
        return res.json({ answer: null, extra: [], limitReached: false });
    }
});
app.post('/api/public/projects/:projectId/feedback', (req, res) => audienceController.submitPublicFeedback(req, res));
app.post('/api/public/projects/:projectId/comments', (req, res) => audienceController.submitPublicFeedback(req, res));
app.post('/api/public/projects/:projectId/interest', (req, res) => audienceController.recordInterest(req, res));
app.post('/api/public/projects/:projectId/ask-founder', chatbotRateLimiter, (req, res) => audienceController.askFounderFromSpotlight(req, res));
app.get('/api/public/projects/:projectId/interest-count', (req, res) => audienceController.getInterestCount(req, res));
app.get('/api/public/projects/:projectId/check-interest', (req, res) => audienceController.checkUserInterest(req, res));

// User / subscription routes (authenticated)
import { UserController } from './controllers/UserController';
const userController = new UserController();

app.get('/api/users/subscription', (req, res) => userController.getSubscription(req, res));
app.get('/api/users/me', (req, res) => userController.getCurrentUser(req, res));
app.put('/api/users/me', (req, res) => userController.updateProfile(req, res));
app.put('/api/users/subscription/upgrade', requireRole('ADMIN'), (req, res) => userController.upgradeToPro(req, res));
app.put('/api/users/branding', (req, res) => userController.updateBranding(req, res));

// API Key management routes
import { ApiKeyController } from './controllers/ApiKeyController';
const apiKeyController = new ApiKeyController();

app.get('/api/user/api-keys', (req, res) => apiKeyController.getUserApiKeys(req, res));
app.post('/api/user/api-keys', (req, res) => apiKeyController.saveApiKey(req, res));
app.delete('/api/user/api-keys/:provider', (req, res) => apiKeyController.deleteApiKey(req, res));

// Public OTP endpoints (no auth required)
import { OtpController } from './controllers/OtpController';
const otpController = new OtpController();

app.post('/api/public/otp/send', otpRateLimiter, (req, res) => otpController.sendOtp(req, res));
app.post('/api/public/otp/verify', otpRateLimiter, (req, res) => otpController.verifyOtp(req, res));
app.post('/api/public/otp/reset-password', passwordResetRateLimiter, (req, res) => otpController.resetPassword(req, res));
app.post('/api/public/auth/signup', signupRateLimiter, (req, res) => otpController.directSignup(req, res));
// Unauthenticated account takeover endpoint removed (returns 401 Unauthorized per PRD AC.1)
app.post('/api/public/auth/confirm-user', (req, res) => {
    return res.status(401).json({ error: 'Unauthorized: Endpoint deprecated. Unauthenticated user confirmation is forbidden.' });
});
// Admin-only user confirmation requiring ADMIN role
app.post('/api/admin/users/confirm', supabaseAuth, requireRole('ADMIN'), (req, res) => otpController.confirmUser(req, res));

// ── Admin Dashboard Auth + Grade Review + Huddle Admin Routes ─────────
import { requireAdminAuth, signAdminToken } from './middleware/adminTokenAuth';
import { HuddleAdminController } from './controllers/HuddleAdminController';

app.post('/api/admin/login', adminLoginRateLimiter, (req, res) => {
    try {
        const { username, password } = req.body || {};
        const expectedUsername = process.env.ADMIN_USERNAME;
        const expectedPassword = process.env.ADMIN_PASSWORD;
        if (!expectedUsername || !expectedPassword) {
            return res.status(503).json({ error: 'Admin auth not configured on this server' });
        }
        if (!username || !password) {
            return res.status(401).json({ error: 'Invalid admin credentials' });
        }
        // Constant-time comparison prevents timing-based brute-force on credentials.
        // Pad to equal length before timingSafeEqual to avoid length-leaking short-circuits.
        const maxLen = Math.max(username.length, expectedUsername.length, password.length, expectedPassword.length) + 1;
        const pad = (s: string) => { const b = Buffer.alloc(maxLen, 0); Buffer.from(s).copy(b); return b; };
        const usernameMatch =
            crypto.timingSafeEqual(pad(username), pad(expectedUsername)) &&
            username.length === expectedUsername.length;
        const passwordMatch =
            crypto.timingSafeEqual(pad(password), pad(expectedPassword)) &&
            password.length === expectedPassword.length;
        if (!usernameMatch || !passwordMatch) {
            return res.status(401).json({ error: 'Invalid admin credentials' });
        }
        const token = signAdminToken('admin', 'Admin');
        return res.status(200).json({ token, displayName: 'Admin' });
    } catch (err: any) {
        return res.status(500).json({ error: err.message || 'Internal server error' });
    }
});

app.get('/api/admin/grade-reviews', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    ExplorerController.listGradeReviewCandidates(req, res));

app.post('/api/admin/grade-approve/:id', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    ExplorerController.approveGradeAdvancement(req, res));

app.post('/api/admin/grade-reject/:id', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    ExplorerController.rejectGradeAdvancement(req, res));

// ── Huddles v2.1 Admin Endpoints (T12) ────────────────────────────────
app.get('/api/admin/huddles/disputes', requireHuddlesEnabled, requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.listDisputes(req, res));
app.post('/api/admin/huddles/:id/resolve', requireHuddlesEnabled, requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.resolveDispute(req, res));
app.get('/api/admin/roles/pending', requireHuddlesEnabled, requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.listPendingRoles(req, res));
app.post('/api/admin/roles/:explorerId', requireHuddlesEnabled, requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.decideRole(req, res));
app.get('/api/admin/huddles/flags', requireHuddlesEnabled, requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.getFlags(req, res));

// ── Stage 2: Trusted Founders Admin Endpoints ──────────────────────────
app.get('/api/admin/founder-trust', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.listFounderTrust(req, res));
app.post('/api/admin/founder-trust/:founderId/checks', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.recordFounderTrustCheck(req, res));
app.post('/api/admin/founder-trust/:founderId/decision', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.decideFounderTrust(req, res));

// ── Stage 3: Senior Lane & Threat Decisions (Admin Only) ──────────────
app.get('/api/admin/senior-lane', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.listSeniorLane(req, res));
app.post('/api/admin/senior-lane/:explorerId', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.grantSeniorLane(req, res));
app.get('/api/admin/warning-alerts', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.listWarningAlerts(req, res));
app.get('/api/admin/threats', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.listPendingThreats(req, res));
app.post('/api/admin/threats/:reportId/decide', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    HuddleAdminController.decideThreat(req, res));

// ── Stage 4: Abuse Cases, Appeals, Payout Reviews & Complaints ─────────
app.post('/api/admin/abuse-cases', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    AbuseCaseController.openAndApply(req, res));
app.post('/api/admin/abuse-cases/:id/decide', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    AbuseCaseController.decideCase(req, res));
app.post('/api/admin/abuse-cases/:id/appeal-decide', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    AbuseCaseController.decideAppeal(req, res));
app.post('/api/admin/complaints', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    AbuseCaseController.createAndDecideComplaint(req, res));
app.get('/api/admin/payout-reviews', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    AbuseCaseController.listPayoutReviews(req, res));
app.post('/api/admin/payout-reviews/:explorerId/decide', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    AbuseCaseController.decidePayoutReview(req, res));
app.get('/api/admin/refund-failures', requireAdminAuth, requireRole('ADMIN'), (req, res) =>
    AbuseCaseController.listRefundFailures(req, res));
app.get('/api/cases', (req, res) => AbuseCaseController.listMyCases(req, res));
app.get('/api/cases/:id', (req, res) => AbuseCaseController.getMyCase(req, res));
app.post('/api/cases/:id/appeal', (req, res) => AbuseCaseController.fileAppeal(req, res));

// ── Part 7: Reports, Blocks, Unified Safety Queues, Export & Account Deletion ─
app.post('/api/reports', (req, res) => SafetyController.submitReport(req, res));
app.get('/api/admin/reports', requireAdminAuth, requireRole('ADMIN'), (req, res) => SafetyController.listReportsAdmin(req, res));
app.post('/api/admin/reports/:id/decide', requireAdminAuth, requireRole('ADMIN'), (req, res) => SafetyController.decideReportAdmin(req, res));
app.post('/api/admin/reports/:id/restore', requireAdminAuth, requireRole('ADMIN'), (req, res) => SafetyController.restoreReportAdmin(req, res));
app.post('/api/admin/safety-queues/identity/:id/decide', requireAdminAuth, requireRole('ADMIN'), (req, res) => SafetyController.decideIdentityMatchAdmin(req, res));
app.post('/api/admin/safety-queues/refunds/:huddleId/retry', requireAdminAuth, requireRole('ADMIN'), (req, res) => SafetyController.retryRefundAdmin(req, res));
app.get('/api/admin/safety-queues', requireAdminAuth, requireRole('ADMIN'), (req, res) => SafetyController.getAdminSafetyQueues(req, res));
app.get('/api/blocks', (req, res) => SafetyController.listMyBlocks(req, res));
app.post('/api/blocks', (req, res) => SafetyController.blockUser(req, res));
app.delete('/api/blocks/:blockedUserId', (req, res) => SafetyController.unblockUser(req, res));
app.get('/api/me/export', (req, res) => SafetyController.exportMyData(req, res));
app.post('/api/me/delete', (req, res) => SafetyController.deleteMyAccount(req, res));

// Notifications stub routes (not yet implemented)
app.get('/api/projects/:projectId/notifications', (req, res) => {
    res.json({ clusters: [], count: 0, unansweredCount: 0 });
});
app.get('/api/projects/:projectId/notifications/count', (req, res) => {
    res.json({ count: 0 });
});
app.get('/api/notifications/clusters/:clusterId', (req, res) => {
    res.status(404).json({ error: 'Not found' });
});
app.post('/api/notifications/clusters/:clusterId/reply', (req, res) => {
    res.json({ clusterId: req.params.clusterId, answeredCount: 0, totalCount: 0, clusterStatus: 'unanswered' });
});

// FAQ stub routes
app.get('/api/projects/:projectId/faqs', (req, res) => {
    res.json({ faqs: [], count: 0 });
});
app.post('/api/projects/:projectId/faqs', (req, res) => {
    res.status(501).json({ error: 'Not implemented' });
});
app.put('/api/faqs/:faqId', (req, res) => {
    res.status(501).json({ error: 'Not implemented' });
});
app.delete('/api/faqs/:faqId', (req, res) => {
    res.json({ success: true });
});

// Questions stub routes
app.get('/api/projects/:projectId/questions/unanswered', (req, res) => {
    res.json({ questions: [], count: 0 });
});
app.put('/api/questions/:questionId/resolve', (req, res) => {
    res.json({ success: true });
});

// Validated Buyers endpoint
app.get('/api/projects/:projectId/validated-buyers', (req, res) => audienceController.getValidatedBuyers(req, res));

// Audience member detail & question answering endpoints
app.get('/api/audience/:memberId', (req, res) => audienceController.getMemberDetail(req, res));
app.put('/api/audience/questions/:questionId/answer', (req, res) => audienceController.answerQuestion(req, res));

// Spotlight analytics endpoint (dynamic calculated from real audience interactions)
app.get('/api/projects/:projectId/spotlight-analytics', (req, res) => audienceController.getSpotlightAnalytics(req, res));
app.post('/api/public/projects/:projectId/record-pitch-view', (req, res) => audienceController.recordPitchView(req, res));

// Unified Audience Directory (Viewers, Interacted with Tags, Shortlist) — no Gold/Silver/Bronze
app.get('/api/projects/:projectId/audience-directory', async (req, res) => {
    try {
        const { projectId } = req.params;
        const [{ data: members, error: memErr }, { data: explorerRows }] = await Promise.all([
            supabase
                .from('audience_members')
                .select(`
                    id, project_id, name, email, occupation, requester_user_id,
                    first_interaction_at, last_interaction_at, total_questions, total_feedback,
                    feedback_text, feedback_submitted_at, has_explicit_intent,
                    interest_tag_id, interest_tag_label, interest_tag_priority, interest_other_text,
                    interested_at, in_pilot_cohort, pilot_enrolled_at,
                    access_status, access_note, access_requested_at, access_decided_at, founder_note
                `)
                .eq('project_id', projectId)
                .order('last_interaction_at', { ascending: false }),
            supabase
                .from('explorer_profiles')
                .select(`
                    id, user_id, username, display_name, pioneer_grade, bio,
                    role_title, role_company, role_status,
                    assists_count, huddles_count, verified_interaction_count, avg_founder_rating,
                    domains (name, slug)
                `),
        ]);

        if (memErr) {
            return res.status(500).json({ error: memErr.message || 'Failed to load audience directory' });
        }

        const explorerByUserId = new Map<string, any>();
        for (const ep of (explorerRows || []) as any[]) {
            if (ep.user_id) explorerByUserId.set(String(ep.user_id), ep);
        }

        const entries = ((members || []) as any[]).map((m) => {
            const ep = m.requester_user_id ? explorerByUserId.get(String(m.requester_user_id)) : null;
            const interacted = Boolean(
                m.interested_at ||
                m.has_explicit_intent ||
                m.interest_tag_label ||
                m.feedback_submitted_at ||
                (m.access_status && m.access_status !== 'NONE')
            );
            return {
                id: m.id,
                // Never send emails to this list. Some old rows have an email saved as the name.
                name: ep?.display_name || (String(m.name || '').includes('@') ? '' : m.name) || 'Explorer',
                occupation: m.occupation || null,
                userId: m.requester_user_id || ep?.user_id || null,
                explorerId: ep?.id || null,
                username: ep?.username || null,
                grade: ep?.pioneer_grade || null,
                bio: ep?.bio || null,
                domainName: ep?.domains?.name || null,
                roleTitle: ep?.role_title || null,
                roleCompany: ep?.role_company || null,
                roleStatus: ep?.role_status || 'NONE',
                assistsCount: Number(ep?.assists_count || 0),
                huddlesCount: Number(ep?.huddles_count || 0),
                interactionCount: Number(ep?.verified_interaction_count || 0),
                avgRating: ep?.avg_founder_rating !== null && ep?.avg_founder_rating !== undefined ? Number(ep.avg_founder_rating) : null,
                hasInteracted: interacted,
                hasExplicitIntent: Boolean(m.has_explicit_intent || m.interested_at),
                interestTagLabel: m.interest_tag_label || null,
                interestTagId: m.interest_tag_id || null,
                interestOtherText: m.interest_other_text || null,
                interestedAt: m.interested_at || null,
                feedbackText: m.feedback_text || null,
                feedbackSubmittedAt: m.feedback_submitted_at || null,
                totalQuestions: Number(m.total_questions || 0),
                totalFeedback: Number(m.total_feedback || 0),
                shortlisted: Boolean(m.in_pilot_cohort),
                shortlistedAt: m.pilot_enrolled_at || null,
                accessStatus: m.access_status || 'NONE',
                accessNote: m.access_note || null,
                founderNote: m.founder_note || null,
                firstSeenAt: m.first_interaction_at || null,
                lastSeenAt: m.last_interaction_at || m.first_interaction_at || null,
            };
        });

        const tagCounts = new Map<string, number>();
        for (const e of entries) {
            if (e.interestTagLabel) {
                tagCounts.set(e.interestTagLabel, (tagCounts.get(e.interestTagLabel) || 0) + 1);
            }
        }

        return res.json({
            viewers: entries,
            interacted: entries.filter((e) => e.hasInteracted),
            shortlisted: entries.filter((e) => e.shortlisted),
            tags: Array.from(tagCounts.entries()).map(([label, count]) => ({ label, count })),
        });
    } catch (err: any) {
        return res.status(500).json({ error: err?.message || 'Failed to load audience directory' });
    }
});

app.post('/api/projects/:projectId/audience-directory/shortlist', async (req, res) => {
    try {
        const { projectId } = req.params;
        const memberId = String(req.body?.memberId || '').trim();
        const shortlisted = Boolean(req.body?.shortlisted);
        if (!memberId) {
            return res.status(400).json({ error: 'memberId is required' });
        }

        const { error } = await supabase
            .from('audience_members')
            .update({
                in_pilot_cohort: shortlisted,
                pilot_enrolled_at: shortlisted ? new Date().toISOString() : null,
            })
            .eq('id', memberId)
            .eq('project_id', projectId);

        if (error) {
            return res.status(500).json({ error: error.message || 'Failed to update shortlist' });
        }

        return res.json({ success: true, memberId, shortlisted });
    } catch (err: any) {
        return res.status(500).json({ error: err?.message || 'Failed to update shortlist' });
    }
});

// RAG Chatbot Credits endpoints (Higgsfield-style credit packs)
import { ChatbotCreditsService, ChatbotCreditsError } from './services/ChatbotCreditsService';
app.get('/api/projects/:projectId/chatbot-credits', async (req, res) => {
    try {
        const status = await ChatbotCreditsService.getStatus(req.params.projectId);
        return res.json(status);
    } catch (err: any) {
        return res.status(500).json({ error: err?.message || 'Failed to load chatbot credits' });
    }
});
app.post('/api/projects/:projectId/chatbot-credits/purchase', async (req, res) => {
    try {
        const packId = String(req.body?.packId || '').trim();
        const result = await ChatbotCreditsService.purchasePack(req.params.projectId, req.user?.id, packId);
        return res.status(201).json(result);
    } catch (err: any) {
        if (err instanceof ChatbotCreditsError) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        return res.status(500).json({ error: err?.message || 'Failed to purchase chatbot credits' });
    }
});

// Links stub routes
app.get('/api/projects/:projectId/links', (req, res) => {
    res.json([]);
});
app.post('/api/projects/:projectId/links', (req, res) => {
    res.status(501).json({ error: 'Not implemented' });
});
app.delete('/api/projects/:projectId/links/:linkId', (req, res) => {
    res.json({ success: true });
});

// Promotion API routes
import { PromotionController } from './controllers/PromotionController';

const promotionController = new PromotionController();

app.get('/api/promotions', (req, res) =>
    promotionController.getPromotions(req, res)
);

app.post('/api/promotions', (req, res) =>
    promotionController.createPromotion(req, res)
);

app.delete('/api/promotions/:promotionId', (req, res) =>
    promotionController.removePromotion(req, res)
);

// Blog branding stub route
app.get('/api/public/blog-branding/:projectId', (req, res) => {
    res.json({ botName: null, botAvatarUrl: null });
});

// Public health check endpoint
app.get('/', (req, res) => {
    res.json({
        status: 'OK',
        service: 'Neesh AI Service',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        service: 'ai-service',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

// Internal debug endpoint to test Gemini models
app.get('/internal/debug/gemini-models', async (req, res) => {
    try {
        const apiKey = process.env.GEMINI_API_KEY;

        if (!apiKey) {
            return res.status(500).json({ error: 'No GEMINI_API_KEY found' });
        }

        const response = await fetch(`https://generativelanguage.googleapis.com/v1/models?key=${apiKey}`);
        const data = await response.json();

        if (!response.ok) {
            return res.json({
                apiKeyStatus: 'invalid',
                error: data.error || 'API key validation failed'
            });
        }

        const availableModels = data.models?.map((model: any) => model.name) || [];

        res.json({
            apiKeyStatus: 'valid',
            availableModels,
            totalModels: availableModels.length,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error('[API] /ai-models error:', error);
        res.status(500).json({
            error: 'Internal server error',
            apiKeyStatus: 'unknown'
        });
    }
});

// Internal API routes
app.post('/internal/ingest/:projectId', (req, res) => ragController.ingestProject(req, res));
app.post('/internal/query', (req, res) => ragController.queryVectorStore(req, res));
app.post('/internal/chat', (req, res) => ragController.chatWithProject(req, res));

// RAG Analytics + Cache Management routes
app.get('/internal/projects/:projectId/rag-analytics', (req, res) => ragController.getProjectRagAnalytics(req, res));
app.get('/internal/rag-analytics/global', (req, res) => ragController.getGlobalRagAnalytics(req, res));
app.get('/internal/rag-analytics/cache', (req, res) => ragController.getCacheStats(req, res));
app.delete('/internal/projects/:projectId/cache', (req, res) => ragController.invalidateProjectCache(req, res));

// Learning Loop Routes
import { LearningController } from './controllers/LearningController';
const learningController = new LearningController();
app.post('/internal/feedback', (req, res) => learningController.submitFeedback(req, res));
app.post('/internal/manual-answer', (req, res) => learningController.submitManualAnswer(req, res));
app.get('/internal/notifications/:projectId', (req, res) => learningController.getNotifications(req, res));

// Insight Routes
import { InsightController } from './controllers/InsightController';
const insightController = new InsightController();
app.get('/internal/projects/:projectId/health', (req, res) => insightController.getProjectHealth(req, res));
app.get('/internal/projects/:projectId/readiness', (req, res) => insightController.getReadiness(req, res));
app.get('/internal/projects/:projectId/risks', (req, res) => insightController.getRisks(req, res));


// Metrics Endpoint (Internal Gated)
import { metricsRegistry } from './services/MetricsRegistry';
app.get('/internal/metrics', (req, res) => {
    return res.json(metricsRegistry.getMetricsSnapshot());
});

// ── Graceful Shutdown (Phase 2 Infrastructure Hardening) ─────────────
const server = app.listen(port, () => {
    console.log(`AI Service running on port ${port}`);
    import('./services/SearchService').then(({ searchService }) => searchService.warm()).catch(() => {});
});

function gracefulShutdown(signal: string) {
    stopV19BackgroundJobs();
    console.log(`[Shutdown] ${signal} received. Closing server gracefully...`);
    server.close(() => {
        console.log('[Shutdown] HTTP server closed. All in-flight requests completed.');
        process.exit(0);
    });
    // Force shutdown after 30 seconds if connections don't drain
    setTimeout(() => {
        console.error('[Shutdown] Forced shutdown after 30s timeout');
        process.exit(1);
    }, 30000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
