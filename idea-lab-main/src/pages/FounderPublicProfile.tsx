import { Rocket, Flame } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import apiClient from '@/lib/api';
import { generateShareableUrl } from '@/lib/slugify';
import { Avatar, CardSkeletons, Eyebrow, Notice, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { Button } from '@/components/ui/button';
import { ReportButton } from '@/components/safety/ReportButton';

interface FounderProfileData {
  id: string;
  name: string;
  profileImageUrl: string | null;
  bio: string | null;
  startups: Array<{
    id: string;
    title: string;
    slug: string;
    oneLineSummary: string | null;
    industry: string | null;
  }>;
  sparks: Array<{
    id: string;
    title: string;
    content: string;
    domain: string;
    sparkType: string;
    state: string;
    interactionCount: number;
    commentCount: number;
    createdAt: string;
  }>;
}

export const FounderPublicProfile: React.FC = () => {
  const { userId } = useParams<{ userId: string }>();
  const [profile, setProfile] = useState<FounderProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!userId) return;
      try {
        setLoading(true);
        setErrorMsg(null);
        const data = await apiClient.get<FounderProfileData>(`/api/public/founders/${userId}`, {
          skipAuth: true,
        });
        if (!active) return;
        setProfile(data);
        document.title = `${data.name}, founder | Neesh AI`;
      } catch (err: any) {
        if (!active) return;
        setErrorMsg(err?.message || 'Founder profile not found.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [userId]);

  const lists = profile
    ? [
        {
          title: 'Spotlights',
          empty: 'No Spotlights yet.',
          items: profile.startups.map((st) => ({
            id: st.id,
            to: new URL(generateShareableUrl(st.id, st.title)).pathname,
            tag: st.industry || 'Spotlight',
            title: st.title,
            text: st.oneLineSummary,
          })),
        },
        {
          title: 'Sparks',
          empty: 'No Sparks yet.',
          items: profile.sparks.map((sp) => ({ id: sp.id, to: `/spark/${sp.id}`, tag: sp.domain, title: sp.title, text: sp.content })),
        },
      ]
    : [];

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-2 sm:px-6 lg:px-8">
        {loading ? (
          <CardSkeletons count={2} label="Loading profile" />
        ) : errorMsg || !profile ? (
          <Notice role="alert" title="Could not open this profile" text="This founder does not exist, or the page could not load.">
            <Button asChild>
              <Link to="/sparks">See Sparks</Link>
            </Button>
          </Notice>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-6">
            <section className="hero-card rounded-3xl border border-border p-6 text-center lg:sticky lg:top-20 lg:self-start">
              <Eyebrow icon={Rocket} boxed className="mb-5">
                Founder
              </Eyebrow>
              <Avatar name={profile.name} src={profile.profileImageUrl} className="mx-auto h-24 w-24 text-4xl" />
              <h1 className="mt-4 break-words text-2xl font-extrabold tracking-tight">{profile.name}</h1>
              <p className="mt-4 break-words text-base leading-relaxed text-muted-foreground">{profile.bio || 'No bio added yet.'}</p>
              <div className="mt-5 flex justify-center">
                <ReportButton targetType="PROFILE" targetId={profile.id} blockUserId={profile.id} compact={false} />
              </div>
            </section>

            <div className="min-w-0 space-y-6">
              {lists.map((list) => (
                <section key={list.title}>
                  <SectionTitle icon={Flame} className="mb-3">
                    {list.title} <span className="text-link">{list.items.length}</span>
                  </SectionTitle>
                  {list.items.length === 0 ? (
                    <p className="rounded-3xl border border-border bg-card shadow-sm p-6 text-base text-muted-foreground">{list.empty}</p>
                  ) : (
                    <ul className="grid gap-4 md:grid-cols-2">
                      {list.items.map((item) => (
                        <li key={item.id}>
                          <Link to={item.to} className="block h-full rounded-3xl border border-border bg-card p-5 transition-shadow hover:shadow-md">
                            <Tag tone="blue">{item.tag}</Tag>
                            <h3 className="mt-3 break-words text-lg font-bold leading-snug tracking-tight">{item.title}</h3>
                            {item.text && <p className="mt-1 line-clamp-3 break-words text-sm leading-relaxed text-muted-foreground">{item.text}</p>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
};

export default FounderPublicProfile;
