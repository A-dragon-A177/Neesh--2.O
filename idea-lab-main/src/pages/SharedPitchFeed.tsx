import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Notice } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import type { PitchFeedItem } from "@/hooks/usePitches";
import apiClient from "@/lib/api";
import PitchFeed from "./PitchFeed";

interface SharedProject {
  title: string;
  slug: string;
  oneLineSummary: string | null;
  introduction: string | null;
  description: string | null;
  elevatorPitchUrl: string | null;
  elevatorPitchThumbnail: string | null;
  elevatorPitchDuration: number | null;
}

/** A pitch opened from a shared link: that pitch first, then the rest of the feed. */
const SharedPitchFeed = ({ projectId }: { projectId: string }) => {
  const [shared, setShared] = useState<PitchFeedItem | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [project, blog] = await Promise.all([
        apiClient.get<SharedProject>(`/api/public/projects/id/${projectId}`, { skipAuth: true }),
        apiClient.get<any>(`/api/public/projects/${projectId}/blog`, { skipAuth: true }).catch(() => null),
      ]);
      setShared({
        projectId,
        title: project.title,
        slug: project.slug,
        oneLineSummary: project.oneLineSummary || project.introduction || project.description || null,
        elevatorPitchUrl: project.elevatorPitchUrl || null,
        elevatorPitchThumbnail: project.elevatorPitchThumbnail,
        elevatorPitchDuration: project.elevatorPitchDuration,
        coverImageUrl: blog?.coverImageUrl || blog?.cover_image_url || null,
        authorName: "Founder",
        authorProfileImageUrl: null,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Please try again.");
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  if (shared) return <PitchFeed shared={shared} />;

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-background px-4 text-foreground">
      {errorMsg ? (
        <Notice role="alert" title="Could not load this pitch" text={errorMsg}>
          <Button onClick={load}>Try again</Button>
          <Button asChild variant="secondary">
            <Link to="/pitch">See other pitches</Link>
          </Button>
        </Notice>
      ) : (
        <div role="status" className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin" aria-hidden="true" />
          <p className="mt-4 text-base text-muted-foreground">Loading pitch</p>
        </div>
      )}
    </div>
  );
};

export default SharedPitchFeed;
