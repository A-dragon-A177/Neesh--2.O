import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CheckCircle2, Flame, Layers, Lock } from 'lucide-react';
import { PageHero } from '@/components/feed/FeedParts';
import { PublicPage, panel } from '@/components/PublicPage';
import { Button } from '@/components/ui/button';
import { useSeo } from '@/components/SeoHead';
import apiClient from '@/lib/api';
import { ALL_DOMAINS } from '@/lib/domains';

export const DomainPage: React.FC = () => {
  const { slug = 'b2b-saas' } = useParams<{ slug: string }>();

  const [domainData, setDomainData] = useState<{
    name: string;
    slug: string;
    isOpen: boolean;
    activeFounderCount: number;
    neededFounders: number;
    message: string;
    activeSpotlightCount: number;
    activeExplorerCount: number;
    weeklyInteractionCount: number;
    gradeBreakdown: Record<string, number>;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchDomain = async () => {
      try {
        const json = await apiClient.get<any>(`/api/domains/${encodeURIComponent(slug)}`, { skipAuth: true });
        if (json && isMounted) {
          setDomainData(json);
        }
      } catch (err) {
        console.error('Failed to load domain data:', err);
      }
    };

    fetchDomain();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  const matchedCatalog = ALL_DOMAINS.find(
    (d) => d.slug === slug.toLowerCase() || d.aliases?.includes(slug.toLowerCase())
  );
  const domainName = domainData?.name || matchedCatalog?.name || slug.replace(/-/g, ' ');
  useSeo({
    title: `${domainName} Startups and Ideas | Neesh AI`,
    description: `New ${domainName} startup ideas and pages on Neesh. Read them and tell the founders what you think.`,
    path: `/domain/${slug}`,
  });
  // The counts from this address are only used while a domain is still closed.
  const isOpen = domainData?.isOpen ?? true;
  const activeFounders = domainData?.activeFounderCount ?? 0;
  const neededFounders = domainData?.neededFounders ?? 5;

  return (
    <PublicPage>
      <PageHero
        card
        icon={Layers}
        label="Field"
        title={`${domainName}`}
        accent="Startups"
        text={`Post an idea in ${domainName} and hear from people who work in it, or help founders with what you know.`}
      >
        <Button asChild size="lg">
          <Link to="/onboarding/founder">
            <Flame aria-hidden="true" /> Post Your Spark
          </Link>
        </Button>
        {isOpen ? (
          <Button asChild size="lg" variant="outline">
            <Link to="/onboarding/explorer">Join as an Explorer</Link>
          </Button>
        ) : (
          <Button asChild size="lg" variant="outline">
            <Link to={`/domain/${slug}/waitlist`}>Join the waitlist</Link>
          </Button>
        )}
      </PageHero>
      <div className={`${panel} flex items-start gap-4`}>
        {isOpen ? <CheckCircle2 className="h-7 w-7 shrink-0 text-icon" aria-hidden="true" /> : <Lock className="h-7 w-7 shrink-0 text-icon" aria-hidden="true" />}
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">{isOpen ? 'Open for Explorers' : `${activeFounders} of ${neededFounders} founders so far`}</h2>
          <p className="mt-1 text-base leading-relaxed text-muted-foreground">
            {isOpen ? 'You can join and answer Sparks in this field today.' : `Explorers can join once ${neededFounders} founders are active in ${domainName}.`}
          </p>
        </div>
      </div>
    </PublicPage>
  );
};

export default DomainPage;
