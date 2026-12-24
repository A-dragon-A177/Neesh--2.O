import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "./useAuth";
import apiClient from "@/lib/api";

export interface Promotion {
  id: string;
  blogId: string;
  projectId: string;
  blogTitle: string;
  coverImageUrl: string | null;
  tags: string[];
  status: string;
  createdAt: string;
}

export interface SimilarBlog {
  projectId: string;
  title: string;
  oneLineSummary: string | null;
  coverImageUrl: string | null;
  slug: string;
  authorName: string;
  matchingTags: string[];
}

export const usePromotions = () => {
  const { user } = useAuth();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastFetchedUserIdRef = useRef<string | null>(null);
  const isFetchingRef = useRef(false);

  const fetchPromotions = useCallback(async (force = false) => {
    if (!user) {
      setPromotions([]);
      lastFetchedUserIdRef.current = null;
      return;
    }

    if (!force && lastFetchedUserIdRef.current === user.id) {
      return;
    }

    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    try {
      setLoading(true);
      setError(null);
      const data = await apiClient.get<Promotion[]>('/api/promotions');
      setPromotions(Array.isArray(data) ? data : []);
      lastFetchedUserIdRef.current = user.id;
    } catch (err: any) {
      console.error("[usePromotions] Error fetching promotions:", err);
      setError(err?.message || "Failed to load promotions.");
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, [user?.id]);

  useEffect(() => {
    fetchPromotions();
  }, [fetchPromotions]);

  const submitPromotion = async (projectId: string): Promise<Promotion | null> => {
    const result = await apiClient.post<Promotion>('/api/promotions', { projectId, tags: [] });
    if (result) {
      setPromotions(prev => {
        const exists = prev.some(p => p.id === result.id || p.projectId === projectId);
        if (exists) {
          return prev.map(p => (p.id === result.id || p.projectId === projectId) ? result : p);
        }
        return [result, ...prev];
      });
    }
    await fetchPromotions(true);
    return result;
  };

  const removePromotion = async (promotionId: string): Promise<boolean> => {
    await apiClient.delete(`/api/promotions/${promotionId}`);
    setPromotions(prev => prev.filter(p => p.id !== promotionId));
    await fetchPromotions(true);
    return true;
  };

  return {
    promotions,
    loading,
    error,
    submitPromotion,
    removePromotion,
    refetch: fetchPromotions,
  };
};

export const useSimilarBlogs = (projectId: string | undefined) => {
  const [similarBlogs, setSimilarBlogs] = useState<SimilarBlog[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!projectId) return;

    const fetchSimilar = async () => {
      try {
        setLoading(true);
        const data = await apiClient.get<SimilarBlog[]>(
          `/api/public/promotions/similar/${projectId}?limit=6`,
          { skipAuth: true }
        );
        setSimilarBlogs(data);
      } catch (err) {
        console.error("[useSimilarBlogs] Error:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchSimilar();
  }, [projectId]);

  return { similarBlogs, loading };
};
