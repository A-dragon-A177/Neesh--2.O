import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Star, ArrowLeft, MessageSquare, ShieldCheck, Sparkles } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import apiClient from '@/lib/api';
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
        const data = await apiClient.get<PublicBlogExcerpt>(`/api/blog/${encodeURIComponent(slug || '')}`, { skipAuth: true });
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
      <div className="min-h-screen bg-background text-muted-foreground flex items-center justify-center font-medium">
        Loading...
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center p-4">
        <h1 className="text-2xl font-extrabold mb-2">This Answer Is Not Public</h1>
        <p className="text-muted-foreground text-sm mb-6">It may be private or removed.</p>
        <Link to="/" className="text-link hover:underline flex items-center gap-1.5 text-sm font-bold">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col relative overflow-hidden">

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
        <div className="mb-6">
          <Link to="/" className="text-muted-foreground hover:text-link flex items-center gap-1.5 text-sm font-bold">
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </Link>
        </div>

        <div className="bg-card border border-border rounded-2xl p-6 sm:p-10 shadow-md space-y-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-2xl bg-tint border border-border text-link text-sm font-bold uppercase tracking-wider mb-3">
              <Sparkles className="w-3.5 h-3.5" /> {post.domain} question
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground">
              {post.domain} Question
            </h1>
            <div className="flex items-center gap-4 text-sm text-muted-foreground mt-3 pt-3 border-t border-border">
              <span>Reviewed by <strong className="text-foreground">{post.explorerDisplayName}</strong></span>
                            <span className="flex items-center gap-1 text-icon font-bold">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {post.founderRating} / 5 Rating
              </span>
                            <span>{new Date(post.createdAt).toLocaleDateString()}</span>
            </div>
          </div>

          <div className="bg-muted/50 border border-border rounded-2xl p-6 space-y-2">
            <div className="text-sm uppercase font-bold text-link tracking-wider flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /> Founder asked
            </div>
            <p className="text-foreground text-base leading-relaxed whitespace-pre-line">
              {post.question}
            </p>
          </div>

          <div className="bg-tint border border-border rounded-2xl p-6 space-y-2">
            <div className="text-sm uppercase font-bold text-link tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" /> Explorer's answer
            </div>
            <p className="text-foreground text-base leading-relaxed whitespace-pre-line">
              {post.response}
            </p>
          </div>

          <div className="pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground font-medium">
              Need feedback on your startup in {post.domain}? Post a Spark for free.
            </p>
            <Link
              to="/onboarding/founder"
              className="px-6 py-2.5 rounded-full text-sm font-extrabold bg-brand hover:bg-brand-hover text-foreground transition-all whitespace-nowrap"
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
