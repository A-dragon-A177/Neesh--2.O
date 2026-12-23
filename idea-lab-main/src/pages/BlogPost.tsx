import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Star, ArrowLeft, MessageSquare, ShieldCheck, Sparkles } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { PublicBlogExcerpt } from '@/types/blog';

export const BlogPost: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();

  const [post, setPost] = useState<PublicBlogExcerpt | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchPost = async () => {
      try {
        const res = await fetch(`/api/blog/${slug}`);
        if (!res.ok) {
          throw new Error('Case study not found');
        }
        const data = await res.json();
        if (isMounted) {
          setPost(data);
          document.title = `${data.domain} Startup Question | Neesh`;
        }
      } catch (err: any) {
        if (isMounted) setError(err.message || 'Failed to load post');
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchPost();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-slate-600 flex items-center justify-center font-medium">
        Loading Case Study...
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="min-h-screen bg-white text-slate-950 flex flex-col justify-center items-center p-4">
        <h1 className="text-2xl font-extrabold mb-2">Q&A Case Study Not Found</h1>
        <p className="text-slate-600 text-sm mb-6">This interaction may not be eligible for public display.</p>
        <Link to="/" className="text-[#0E7C86] hover:underline flex items-center gap-1.5 text-sm font-bold">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
        <div className="mb-6">
          <Link to="/" className="text-slate-600 hover:text-[#0E7C86] flex items-center gap-1.5 text-xs font-bold">
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </Link>
        </div>

        <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-10 shadow-[0_12px_32px_rgba(133,206,209,0.16)] space-y-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-wider mb-3">
              <Sparkles className="w-3.5 h-3.5" /> {post.domain} Q&A Case Study
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950">
              {post.domain} Hypothesis Validation
            </h1>
            <div className="flex items-center gap-4 text-xs text-slate-600 mt-3 pt-3 border-t border-slate-200">
              <span>Reviewed by <strong className="text-slate-950">{post.explorerDisplayName}</strong></span>
              <span>·</span>
              <span className="flex items-center gap-1 text-amber-600 font-bold">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {post.founderRating} / 5 Rating
              </span>
              <span>·</span>
              <span>{new Date(post.createdAt).toLocaleDateString()}</span>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-sm p-6 space-y-2">
            <div className="text-xs uppercase font-bold text-[#0E7C86] tracking-wider flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /> Founder Question
            </div>
            <p className="text-slate-800 text-base leading-relaxed whitespace-pre-line">
              {post.question}
            </p>
          </div>

          <div className="bg-[#85CED1]/10 border border-[#85CED1] rounded-sm p-6 space-y-2">
            <div className="text-xs uppercase font-bold text-[#0E7C86] tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" /> Pioneer Assessment
            </div>
            <p className="text-slate-800 text-base leading-relaxed whitespace-pre-line">
              {post.response}
            </p>
          </div>

          <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-xs text-slate-600 font-medium">
              Need feedback on your startup in {post.domain}? Get 3+ Pioneer interactions guaranteed.
            </p>
            <Link
              to="/onboarding/founder"
              className="px-6 py-2.5 rounded-sm text-sm font-extrabold bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 transition-all whitespace-nowrap"
            >
              Post your Spark
            </Link>
          </div>
        </div>
      </main>

      <FooterSection />
    </div>
  );
};

export default BlogPost;
