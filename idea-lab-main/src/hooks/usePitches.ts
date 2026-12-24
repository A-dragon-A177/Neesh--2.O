import { useState, useCallback, useRef } from "react";
import apiClient from "@/lib/api";

export interface PitchFeedItem {
  projectId: string;
  title: string;
  oneLineSummary: string | null;
  slug: string;
  elevatorPitchUrl: string | null;
  elevatorPitchThumbnail: string | null;
  elevatorPitchDuration: number | null;
  coverImageUrl: string | null;
  authorId?: string | null;
  authorName: string;
  authorProfileImageUrl: string | null;
  domain?: string;
  traction?: string;
  biggestUnknown?: string;
  isSparkSpotlight?: boolean;
}

function getSessionSeed(): number {
  const key = "neesh_feed_seed";
  const stored = sessionStorage.getItem(key);
  if (stored) return parseInt(stored, 10);

  const seed = Math.floor(Math.random() * 2147483647);
  sessionStorage.setItem(key, seed.toString());
  return seed;
}

export const usePitches = () => {
  const [pitches, setPitches] = useState<PitchFeedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const LIMIT = 20;

  const seedRef = useRef<number>(getSessionSeed());

  const fetchPitches = useCallback(async (reset = false) => {
    if (loading) return;
    setLoading(true);
    try {
      const currentPitches = reset ? [] : pitches;
      const excludeIds = currentPitches.map((p) => p.projectId).join(",");

      let url = `/api/public/pitches?limit=${LIMIT}&offset=0&seed=${seedRef.current}`;
      if (excludeIds) {
        url += `&exclude=${excludeIds}`;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await apiClient.get<PitchFeedItem[]>(url, {
        skipAuth: true,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const data = Array.isArray(response) ? response : [];

      if (reset) {
        const newSeed = Math.floor(Math.random() * 2147483647);
        sessionStorage.setItem("neesh_feed_seed", newSeed.toString());
        seedRef.current = newSeed;
        setPitches(data);
      } else {
        setPitches((prev) => [...prev, ...data]);
      }
      setHasMore(data.length === LIMIT);
    } catch (err) {
      console.error("[usePitches] Error fetching pitch feed:", err);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }, [loading, pitches]);

  const loadMore = () => fetchPitches(false);
  const refresh = () => fetchPitches(true);

  return { pitches, loading, hasMore, loadMore, refresh };
};
