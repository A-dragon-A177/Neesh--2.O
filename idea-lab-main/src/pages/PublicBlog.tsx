import { useEffect, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { parseShareableUrl } from "@/lib/slugify";
import BlogPreview from "./BlogPreview";
import SharedPitchFeed from "./SharedPitchFeed";
import apiClient from "@/lib/api";

const PublicBlog = () => {
  const { slugWithId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const timer = !slugWithId || !parseShareableUrl(slugWithId)
      ? setTimeout(() => {
          if (active) navigate("/", { replace: true });
        }, 0)
      : null;

    const validateAndLoad = async () => {
      if (!slugWithId) return;
      const parsed = parseShareableUrl(slugWithId);
      if (!parsed) return;

      try {
        await apiClient.get(`/api/public/projects/blog/${slugWithId}`, { skipAuth: true });
        if (!active) return;
        setProjectId(parsed.id);
        setLoading(false);
      } catch {
        if (!active) return;
        navigate("/", { replace: true });
      }
    };

    if (!timer) {
      validateAndLoad();
    }
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [slugWithId, navigate]);

  if (loading || !projectId) {
    return (
      <div role="status" className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        Loading
      </div>
    );
  }

  if (searchParams.get("view") === "reels") {
    return <SharedPitchFeed projectId={projectId} />;
  }

  return <BlogPreview publicId={projectId} />;
};

export default PublicBlog;
