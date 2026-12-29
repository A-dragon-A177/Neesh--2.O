import { shareLink } from "@/lib/share";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { Award, MessageSquare, Share2, User, Users } from "lucide-react";
import { toast } from "sonner";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { Button } from "@/components/ui/button";
import { Avatar, CardSkeletons, Eyebrow, Notice, SectionTitle, Stat, Tag } from "@/components/feed/FeedParts";
import { PioneerGradeBadge } from "@/components/pioneer/PioneerGradeBadge";
import { useSeo } from "@/components/SeoHead";
import apiClient from "@/lib/api";
import { ReportButton } from "@/components/safety/ReportButton";
import { GRADE_LADDER_CONFIG } from "@/constants/gradeLadder";
import { shareOrigin } from "@/lib/platform";

function formatFeeRange(minPaise: number, maxPaise: number): string {
  if (!minPaise && !maxPaise) return "Free only";
  const fmt = (p: number) => `₹${Math.round(p / 100).toLocaleString("en-IN")}`;
  return `${fmt(minPaise)} to ${fmt(maxPaise)}`;
}

interface ExplorerProfile {
  id: string;
  user_id?: string;
  username: string;
  display_name: string;
  pioneer_grade: string;
  pioneer_points: number;
  bio: string | null;
  linkedin_domain_tenure_years: number;
  domain: { name: string; slug: string } | null;
  interaction_count: number;
  avg_rating: number | null;
  fee_min_paise: number;
  fee_max_paise: number;
  is_founding_explorer: boolean;
  linkedin_verified?: boolean;
}

const ExplorerProfilePage = () => {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ExplorerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Strip leading @ if present (from /@:username route)
  const cleanUsername = username?.replace(/^@/, "") ?? "";

  const field = profile?.domain?.name;
  useSeo(
    profile
      ? {
          title: `${profile.display_name}, ${field ? `${field} ` : ""}Explorer | Neesh AI`,
          description: `${profile.display_name} gives feedback to startups${field ? ` in ${field}` : ""}. See their answers and Signatures.`,
          path: `/explorer/${profile.username}`,
          ogType: "profile",
        }
      : null,
  );

  const load = useCallback(() => {
    if (!cleanUsername) return;
    setLoading(true);
    setError(null);
    apiClient
      .get<ExplorerProfile>(`/api/explorer/profile/${cleanUsername}`)
      .then(setProfile)
      .catch(() => setError("This profile does not exist, or it could not load."))
      .finally(() => setLoading(false));
  }, [cleanUsername]);

  useEffect(load, [load]);

  const handleShare = () => shareLink(`${shareOrigin()}/explorer/${cleanUsername}`, profile?.display_name || cleanUsername);

  const grade = profile ? GRADE_LADDER_CONFIG[profile.pioneer_grade as keyof typeof GRADE_LADDER_CONFIG] : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-2 sm:px-6 lg:px-8">
        {loading ? (
          <CardSkeletons count={2} label="Loading profile" />
        ) : error || !profile ? (
          <Notice role="alert" title="Could not open this profile" text={error ?? undefined}>
            <Button onClick={load}>Try again</Button>
            <Button variant="secondary" onClick={() => navigate("/explorers")}>
              See all Explorers
            </Button>
          </Notice>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-6">
            <section className="hero-card rounded-3xl border border-border p-6 text-center lg:sticky lg:top-20 lg:self-start">
              <Eyebrow icon={Users} boxed className="mb-5">
                Explorer
              </Eyebrow>
              <Avatar name={profile.display_name} className="mx-auto h-24 w-24 text-4xl" />
              <h1 className="mt-4 break-words text-2xl font-extrabold tracking-tight">{profile.display_name}</h1>
              <p className="break-words text-sm text-muted-foreground">@{profile.username}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                <PioneerGradeBadge grade={profile.pioneer_grade} size="sm" />
                {profile.domain && <Tag tone="blue">{profile.domain.name}</Tag>}
                {profile.is_founding_explorer && <Tag tone="solid">Founding Explorer</Tag>}
              </div>
              <p className="mt-3 text-[13px] text-muted-foreground">
                {profile.linkedin_verified ? "LinkedIn verified" : "LinkedIn not verified yet"}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button variant="secondary" onClick={handleShare}>
                  <Share2 aria-hidden="true" /> Share
                </Button>
                <ReportButton targetType="PROFILE" targetId={profile.id} blockUserId={profile.user_id} compact={false} />
              </div>
            </section>

            <div className="min-w-0 space-y-4">
              <section className="rounded-3xl border border-border bg-card shadow-sm p-6">
                <SectionTitle icon={User}>About</SectionTitle>
                <p className="mt-2 whitespace-pre-wrap break-words text-base leading-relaxed text-muted-foreground">
                  {profile.bio && profile.bio.trim() ? profile.bio : "No bio added yet."}
                </p>
              </section>

              <section className="rounded-3xl border border-border bg-card shadow-sm p-6">
                <SectionTitle icon={Award}>Experience</SectionTitle>
                <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Stat value={profile.interaction_count} label="Responses to founders" />
                  <Stat value={profile.linkedin_domain_tenure_years} label="Years in the field" />
                  {profile.avg_rating !== null && <Stat value={Number(profile.avg_rating).toFixed(1)} label="Average rating of 5" />}
                </dl>
              </section>

              <section className="rounded-3xl border border-link/25 bg-tint p-6">
                <SectionTitle icon={MessageSquare}>
                  Huddle price: <span className="text-link">{grade?.priceLabel || formatFeeRange(profile.fee_min_paise, profile.fee_max_paise)}</span>
                </SectionTitle>
                <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                  A Huddle is a private chat between a founder and an Explorer. The limit comes from this Explorer's grade
                  {grade ? `, ${grade.label}` : ""}.
                </p>
                <Link to="/explorers" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-link hover:underline">
                  Find and invite Explorers
                </Link>
              </section>
            </div>
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
};

export default ExplorerProfilePage;
