import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { CardSkeletons } from "@/components/feed/FeedParts";
import apiClient from "@/lib/api";
import { slugify } from "@/lib/slugify";

/** Someone opened a founder's workspace link that is not theirs: show them the public page instead. */
export function PublicSpotlightRedirect({ projectId, fallback }: { projectId?: string; fallback: ReactNode }) {
  const [to, setTo] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    if (!projectId) {
      setTo(null);
      return;
    }
    apiClient
      .get<{ id: string; title: string; slug?: string | null }>(`/api/public/projects/id/${projectId}`, { skipAuth: true })
      .then((p) => active && setTo(p?.id ? `/p/${p.slug || slugify(p.title)}-${p.id}` : null))
      .catch(() => active && setTo(null));
    return () => {
      active = false;
    };
  }, [projectId]);

  if (to === undefined) return <CardSkeletons label="Opening the Spotlight" className="mx-auto max-w-3xl p-4 md:p-8" />;
  return to ? <Navigate to={to} replace /> : <>{fallback}</>;
}
