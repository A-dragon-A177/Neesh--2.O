import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { lazy, Suspense, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { AuthProvider } from "@/contexts/AuthContext";
import { SubscriptionProvider } from "@/contexts/SubscriptionContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ProtectedAdminRoute } from "@/components/ProtectedAdminRoute";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppShell } from "@/components/shell/AppShell";
import { CallProvider } from "@/components/calls/CallProvider";
import { isStoreApp } from "@/lib/platform";

// ── Backend warmup: wake Render from cold sleep immediately ──
// Fire-and-forget — runs once when the JS module loads, well before
// the user navigates to any authenticated page.
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;
if (BACKEND_URL) {
  fetch(`${BACKEND_URL}/api/public/health`, { method: 'GET', mode: 'cors' }).catch(() => { });
}

// Eagerly load only the landing page (critical path)
import Index from "@/pages/Index";
import NotFound from "@/pages/NotFound";
import { AI_CHARACTERS_ENABLED } from "@/lib/featureFlags";

// Lazy load auth pages — not needed on initial landing page render
const Login = lazy(() => import("@/pages/Login"));
const Signup = lazy(() => import("@/pages/Signup"));

// Lazy load heavier pages for faster initial load
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Project = lazy(() => import("@/pages/Project"));
const FeedbackBuilder = lazy(() => import("@/pages/FeedbackBuilder"));
const BlogPreview = lazy(() => import("@/pages/BlogPreview"));
const PublicBlog = lazy(() => import("@/pages/PublicBlog"));
const ForFounders = lazy(() => import("@/pages/ForFounders"));
const ForExplorers = lazy(() => import("@/pages/ForExplorers"));
const ExplorerFAQ = lazy(() => import("@/pages/ExplorerFAQ"));
const DomainPage = lazy(() => import("@/pages/DomainPage"));
const BlogPost = lazy(() => import("@/pages/BlogPost"));
const SeniorFastTrackScreen = lazy(() => import("@/pages/onboarding/SeniorFastTrackScreen"));
const FounderOnboarding = lazy(() => import("@/pages/onboarding/FounderOnboarding"));
const ExplorerOnboarding = lazy(() => import("@/pages/onboarding/ExplorerOnboarding"));
const FounderDashboard = lazy(() => import("@/pages/dashboard/FounderDashboard"));
const ExplorerDashboard = lazy(() => import("@/pages/dashboard/ExplorerDashboard"));
const WalletPage = lazy(() => import("@/pages/dashboard/WalletPage"));
const SparkPage = lazy(() => import("@/pages/SparkPage"));
const SparksFeed = lazy(() => import("@/pages/SparksFeed"));
const ProfileSettings = lazy(() => import("@/pages/ProfileSettings"));
const AdminDashboard = lazy(() => import("@/pages/AdminDashboard"));
const AdminLoginPage = lazy(() => import("@/pages/AdminLoginPage"));

const PricingPage = lazy(() => import("@/pages/PricingPage"));

const SprintCheckout = lazy(() => import("@/pages/SprintCheckout"));
const SprintDashboard = lazy(() => import("@/pages/SprintDashboard"));
const SpotlightPage = lazy(() => import("@/pages/SpotlightPage"));
const PitchFeed = lazy(() => import("@/pages/PitchFeed"));
const FeaturesPage = lazy(() => import("@/pages/FeaturesPage"));
const GuaranteeClaimPage = lazy(() => import("@/pages/GuaranteeClaimPage"));
const ExplorerProfilePage = lazy(() => import("@/pages/ExplorerProfilePage"));
const ExplorerMarketplace = lazy(() => import("@/pages/ExplorerMarketplace"));
const AiCharacterPage = AI_CHARACTERS_ENABLED ? lazy(() => import("@/pages/AiCharacterPage")) : null;
const AiCharacterHuddle = AI_CHARACTERS_ENABLED ? lazy(() => import("@/pages/AiCharacterHuddle")) : null;
const FollowingFeed = lazy(() => import("@/pages/FollowingFeed"));
const FounderPublicProfile = lazy(() => import("@/pages/FounderPublicProfile"));
const SearchPage = lazy(() => import("@/pages/SearchPage"));
const UnsubscribePage = lazy(() => import("@/pages/UnsubscribePage"));
const MyCasesPage = lazy(() => import("@/pages/MyCasesPage"));
const PrivacyPolicyPage = lazy(() => import("@/pages/PrivacyPolicyPage"));
const TermsPage = lazy(() => import("@/pages/TermsPage"));
const ContactPage = lazy(() => import("@/pages/ContactPage"));
const HuddleChatPage = lazy(() => import("@/components/huddles/HuddleChatPage"));
const HuddlePayPage = lazy(() => import("@/components/huddles/HuddlePayPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,       // 5 minutes — prevent refetch on remount
      gcTime: 10 * 60 * 1000,          // 10 minutes — keep data in cache
      refetchOnWindowFocus: false,      // Don't refetch just because tab regained focus
      retry: 2,                         // Retry failed requests twice
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10000), // Exponential backoff
    },
  },
});

// Loading fallback component
const PageLoader = () => (
  <div className="min-h-screen bg-background flex items-center justify-center">
    <div className="flex flex-col items-center gap-3">
      <Loader2 className="w-8 h-8 text-primary animate-spin" />
      <p className="text-sm text-muted-foreground">Loading...</p>
    </div>
  </div>
);

const WebOnly = ({ children }: { children: ReactNode }) =>
  isStoreApp() ? <Navigate to="/" replace /> : <>{children}</>;

// React Router v6 does not match partial segment prefixes like "/@:username".
// Handle copied "/@username" profile links cleanly by redirecting to "/explorer/:username".
const CatchAllRoute = () => {
  const { pathname } = useLocation();
  const handleMatch = pathname.match(/^\/@([^/]+)\/?$/);
  if (handleMatch?.[1]) {
    return <Navigate to={`/explorer/${encodeURIComponent(handleMatch[1])}`} replace />;
  }
  return <NotFound />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <SubscriptionProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <CallProvider>
            <AppShell>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/for-founders" element={<ErrorBoundary><ForFounders /></ErrorBoundary>} />
                  <Route path="/for-explorers" element={<ErrorBoundary><ForExplorers /></ErrorBoundary>} />
                  <Route path="/explorer-faq" element={<ErrorBoundary><ExplorerFAQ /></ErrorBoundary>} />

                  <Route path="/features" element={<ErrorBoundary><FeaturesPage /></ErrorBoundary>} />
                  <Route path="/spotlight" element={<ErrorBoundary><SparksFeed initialMode="spotlights" /></ErrorBoundary>} />
                  <Route path="/spotlight-info" element={<ErrorBoundary><SparksFeed initialMode="spotlights" /></ErrorBoundary>} />

                  <Route path="/pricing" element={<WebOnly><PricingPage /></WebOnly>} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/signup" element={<Signup />} />
                  <Route path="/dashboard" element={<ProtectedRoute><ErrorBoundary><Dashboard /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/project/:id" element={<ProtectedRoute><ErrorBoundary><Project /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/project/:id/feedback" element={<ProtectedRoute><ErrorBoundary><FeedbackBuilder /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/project/:id/preview" element={<ProtectedRoute><ErrorBoundary><BlogPreview /></ErrorBoundary></ProtectedRoute>} />


                  <Route path="/p/:slugWithId" element={<ErrorBoundary><PublicBlog /></ErrorBoundary>} />
                  <Route path="/pitch" element={<ErrorBoundary><PitchFeed /></ErrorBoundary>} />
                  <Route path="/pitches" element={<ErrorBoundary><PitchFeed /></ErrorBoundary>} />
                  <Route path="/space" element={<ErrorBoundary><SparksFeed /></ErrorBoundary>} />
                  <Route path="/sparks" element={<ErrorBoundary><SparksFeed /></ErrorBoundary>} />
                  <Route path="/feed/sparks" element={<ErrorBoundary><SparksFeed /></ErrorBoundary>} />
                  <Route path="/profile" element={<ProtectedRoute><ErrorBoundary><ProfileSettings /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/admin/login" element={<ErrorBoundary><AdminLoginPage /></ErrorBoundary>} />
                  <Route path="/admin" element={<ProtectedAdminRoute><ErrorBoundary><AdminDashboard /></ErrorBoundary></ProtectedAdminRoute>} />
                  <Route path="/sprint/:spotlightId/checkout" element={<ProtectedRoute><ErrorBoundary><SprintCheckout /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/sprint/:id" element={<ProtectedRoute><ErrorBoundary><SprintDashboard /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/domain/:slug" element={<ErrorBoundary><DomainPage /></ErrorBoundary>} />
                  <Route path="/blog/:slug" element={<ErrorBoundary><BlogPost /></ErrorBoundary>} />
                  <Route path="/onboarding/senior-fast-track" element={<ErrorBoundary><SeniorFastTrackScreen /></ErrorBoundary>} />
                  <Route path="/onboarding/founder" element={<ErrorBoundary><FounderOnboarding /></ErrorBoundary>} />
                  <Route path="/create-spark" element={<ErrorBoundary><FounderOnboarding /></ErrorBoundary>} />
                  <Route path="/spark/create" element={<ErrorBoundary><FounderOnboarding /></ErrorBoundary>} />
                  <Route path="/spark/new" element={<ErrorBoundary><FounderOnboarding /></ErrorBoundary>} />
                  <Route path="/onboarding/explorer" element={<ErrorBoundary><ExplorerOnboarding /></ErrorBoundary>} />
                  <Route path="/explorer/preview-feed" element={<ErrorBoundary><ExplorerOnboarding /></ErrorBoundary>} />
                  <Route path="/explorer/onboarding" element={<ErrorBoundary><ExplorerOnboarding /></ErrorBoundary>} />
                  <Route path="/explorer/register" element={<ErrorBoundary><ExplorerOnboarding /></ErrorBoundary>} />
                  <Route path="/join-as-explorer" element={<ErrorBoundary><ExplorerOnboarding /></ErrorBoundary>} />
                  <Route path="/dashboard/founder" element={<ErrorBoundary><FounderDashboard /></ErrorBoundary>} />
                  <Route path="/dashboard/explorer" element={<ErrorBoundary><ExplorerDashboard /></ErrorBoundary>} />
                  <Route path="/dashboard/wallet" element={<ErrorBoundary><WalletPage /></ErrorBoundary>} />
                  <Route path="/spark/:id" element={<ErrorBoundary><SparkPage /></ErrorBoundary>} />
                  <Route path="/battle-of-innovation" element={<Navigate to="/" replace />} />
                  <Route path="/spotlight/:id" element={<ErrorBoundary><SpotlightPage /></ErrorBoundary>} />
                  <Route path="/guarantee-claim/:sprintId" element={<ProtectedRoute><ErrorBoundary><GuaranteeClaimPage /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/explorers" element={<ErrorBoundary><ExplorerMarketplace /></ErrorBoundary>} />
                  {AiCharacterPage && <Route path="/explorers/ai/:slug" element={<ErrorBoundary><AiCharacterPage /></ErrorBoundary>} />}
                  {AiCharacterHuddle && <Route path="/explorers/ai/:slug/huddle" element={<ErrorBoundary><AiCharacterHuddle /></ErrorBoundary>} />}
                  <Route path="/explorer/marketplace" element={<ErrorBoundary><ExplorerMarketplace /></ErrorBoundary>} />
                  <Route path="/following" element={<ErrorBoundary><FollowingFeed /></ErrorBoundary>} />
                  <Route path="/founder/:userId" element={<ErrorBoundary><FounderPublicProfile /></ErrorBoundary>} />
                  <Route path="/search" element={<ErrorBoundary><SearchPage /></ErrorBoundary>} />
                  <Route path="/unsubscribe" element={<ErrorBoundary><UnsubscribePage /></ErrorBoundary>} />
                  <Route path="/privacy" element={<ErrorBoundary><PrivacyPolicyPage /></ErrorBoundary>} />
                  <Route path="/terms" element={<ErrorBoundary><TermsPage /></ErrorBoundary>} />
                  <Route path="/contact" element={<ErrorBoundary><ContactPage /></ErrorBoundary>} />
                  <Route path="/cases" element={<ProtectedRoute><ErrorBoundary><MyCasesPage /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/huddles/:id" element={<ProtectedRoute><ErrorBoundary><HuddleChatPage /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/huddles/:id/pay" element={<ProtectedRoute><ErrorBoundary><HuddlePayPage /></ErrorBoundary></ProtectedRoute>} />
                  <Route path="/explorer/:username" element={<ErrorBoundary><ExplorerProfilePage /></ErrorBoundary>} />
                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<CatchAllRoute />} />
                </Routes>
              </Suspense>
            </AppShell>
            </CallProvider>
          </BrowserRouter>
        </TooltipProvider>
      </SubscriptionProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
