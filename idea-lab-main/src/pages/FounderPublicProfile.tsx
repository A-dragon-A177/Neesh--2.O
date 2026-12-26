import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import apiClient from '@/lib/api';
import { generateShareableUrl } from '@/lib/slugify';
import { Loader2, AlertCircle, User, Flame, Star, ArrowRight } from 'lucide-react';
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
        document.title = `${data.name} — Founder on Neesh`;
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

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <Navbar />
      <main className="flex-1 pt-24 pb-20 px-4 sm:px-6 max-w-5xl mx-auto w-full">
        {loading ? (
          <div className="py-20 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-[#0E7C86]" /> Loading founder profile...
          </div>
        ) : errorMsg || !profile ? (
          <div className="p-10 text-center border border-slate-200 rounded-sm bg-slate-50 space-y-3">
            <AlertCircle className="w-10 h-10 text-slate-400 mx-auto" />
            <h1 className="text-lg font-extrabold text-slate-900">Founder Not Found</h1>
            <p className="text-xs text-slate-600">{errorMsg || 'This profile is unavailable.'}</p>
            <Link to="/sparks" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E7C86] hover:underline">
              Browse Sparks <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 bg-gradient-to-br from-white via-[#F6FBFC] to-white shadow-sm flex flex-col sm:flex-row items-start sm:items-center gap-5">
              {profile.profileImageUrl ? (
                <img
                  src={profile.profileImageUrl}
                  alt={profile.name}
                  className="w-20 h-20 rounded-full object-cover border-2 border-[#85CED1] shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-[#85CED1]/20 border border-[#85CED1] flex items-center justify-center text-[#0E7C86] shrink-0">
                  <User className="w-9 h-9" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E7C86]">
                  Founder Profile
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950">{profile.name}</h1>
                {profile.bio ? (
                  <p className="text-sm text-slate-700 leading-relaxed max-w-2xl">{profile.bio}</p>
                ) : (
                  <p className="text-xs text-slate-400">No bio added yet.</p>
                )}
              </div>
              <ReportButton targetType="PROFILE" targetId={profile.id} blockUserId={profile.id} compact={false} />
            </div>

            <section className="space-y-4">
              <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
                <Star className="w-5 h-5 text-amber-500" /> Published Spotlights ({profile.startups.length})
              </h2>
              {profile.startups.length === 0 ? (
                <div className="p-6 border border-dashed border-slate-200 rounded-sm text-xs text-slate-500">
                  No published Spotlights yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {profile.startups.map((st) => {
                    const path = new URL(generateShareableUrl(st.id, st.title)).pathname;
                    return (
                      <Link
                        key={st.id}
                        to={path}
                        className="border border-slate-200 hover:border-[#85CED1] rounded-sm p-5 bg-white shadow-sm transition-colors"
                      >
                        <div className="text-[10px] font-bold uppercase text-[#0E7C86]">{st.industry || 'Spotlight'}</div>
                        <h3 className="text-base font-extrabold text-slate-950 mt-1">{st.title}</h3>
                        {st.oneLineSummary && (
                          <p className="text-xs text-slate-600 mt-1.5 line-clamp-3">{st.oneLineSummary}</p>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="space-y-4">
              <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
                <Flame className="w-5 h-5 text-[#0E7C86]" /> Sparks ({profile.sparks.length})
              </h2>
              {profile.sparks.length === 0 ? (
                <div className="p-6 border border-dashed border-slate-200 rounded-sm text-xs text-slate-500">
                  No Sparks posted yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {profile.sparks.map((sp) => (
                    <Link
                      key={sp.id}
                      to={`/spark/${sp.id}`}
                      className="border border-slate-200 hover:border-[#85CED1] rounded-sm p-5 bg-slate-50/50 transition-colors"
                    >
                      <div className="flex items-center justify-between text-[11px] mb-1.5">
                        <span className="font-bold text-[#0E7C86]">{sp.domain}</span>
                        <span className="text-slate-500 uppercase font-bold">{sp.sparkType}</span>
                      </div>
                      <h3 className="text-sm font-extrabold text-slate-950">{sp.title}</h3>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-3">{sp.content}</p>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
};

export default FounderPublicProfile;
