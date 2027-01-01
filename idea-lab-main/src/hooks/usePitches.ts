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
  sparkId?: string | null;
  isSpotlight?: boolean;
  interestCount?: number;
}

function getSessionSeed(): number {
  const key = "neesh_feed_seed";
  const stored = sessionStorage.getItem(key);
  if (stored) return parseInt(stored, 10);

  const seed = Math.floor(Math.random() * 2147483647);
  sessionStorage.setItem(key, seed.toString());
  return seed;
}

const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 12000;
const RETRY_DELAY_MS = 2500;

export const usePitches = () => {
  const [pitches, setPitches] = useState<PitchFeedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isWakingServer, setIsWakingServer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const LIMIT = 20;

  const seedRef = useRef<number>(getSessionSeed());
  const seenIdsRef = useRef<Set<string>>(new Set());

  const fetchPitches = useCallback(async (reset = false) => {
    if (loading) return;
    setLoading(true);
    setError(null);
    setIsWakingServer(false);

    try {
      if (reset) {
        seenIdsRef.current = new Set();
      }
      const excludeIds = Array.from(seenIdsRef.current).join(",");

      let url = `/api/public/pitches?limit=${LIMIT}&offset=0&seed=${seedRef.current}`;
      if (excludeIds) {
        url += `&exclude=${excludeIds}`;
      }

      let data: PitchFeedItem[] | null = null;
      let lastErr: unknown = null;

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        if (attempt > 1) {
          setIsWakingServer(true);
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        }
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
          const response = await apiClient.get<PitchFeedItem[]>(url, {
            signal: controller.signal,
          });
          clearTimeout(timeoutId);
          data = Array.isArray(response) ? response : [];
          break;
        } catch (err) {
          clearTimeout(timeoutId);
          lastErr = err;
        }
      }

      if (data === null) {
        throw lastErr instanceof Error ? lastErr : new Error("Server did not respond in time.");
      }

      const uniqueFresh = data.filter((p) => {
        if (!p?.projectId || seenIdsRef.current.has(p.projectId)) return false;
        seenIdsRef.current.add(p.projectId);
        return true;
      });

      if (reset) {
        const newSeed = Math.floor(Math.random() * 2147483647);
        sessionStorage.setItem("neesh_feed_seed", newSeed.toString());
        seedRef.current = newSeed;
        setPitches(uniqueFresh);
      } else {
        setPitches((prev) => [...prev, ...uniqueFresh]);
      }
      setHasMore(data.length === LIMIT);
    } catch (err: any) {
      console.error("[usePitches] Error fetching pitch feed:", err);
      setError(err?.message || "Unable to reach server. Please try again.");
      setHasMore(false);
    } finally {
      setIsWakingServer(false);
      setLoading(false);
    }
  }, [loading, pitches]);

  const loadMore = () => fetchPitches(false);
  const refresh = () => fetchPitches(true);

  return { pitches, loading, isWakingServer, error, hasMore, loadMore, refresh };
};
