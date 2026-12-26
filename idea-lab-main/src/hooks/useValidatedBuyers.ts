import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import apiClient from "@/lib/api";

export interface ValidatedBuyer {
  id: string;
  name: string;
  explorerUsername?: string | null;
  email: string;
  occupation: string | null;
  validationTier: "GOLD" | "SILVER" | "BRONZE";
  engagementScore: number | null;
  hasExplicitIntent: boolean;
  interestTagLabel?: string | null;
  interestTagPriority?: number | null;
  interestOtherText?: string | null;
  lastInteractionAt: string | null;
  inPilotCohort?: boolean;
  pilotEnrolledAt?: string | null;
  accessStatus?: "NONE" | "REQUESTED" | "ACCEPTED" | "DECLINED";
  accessNote?: string | null;
  accessMessage?: string | null;
  accessLink?: string | null;
  accessRequestedAt?: string | null;
  accessDecidedAt?: string | null;
}

export interface ValidatedBuyersData {
  buyers: ValidatedBuyer[];
  goldCount: number;
  silverCount: number;
  bronzeCount: number;
  pendingAccessCount?: number;
  totalValidated: number;
}

export const useValidatedBuyers = (projectId: string | undefined) => {
  const [data, setData] = useState<ValidatedBuyersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!projectId) {
      setLoading(false);
      return;
    }

    if (!opts?.silent) {
      setLoading(true);
    }
    setError(null);

    try {
      const response = await apiClient.get<ValidatedBuyersData>(
        `/api/projects/${projectId}/validated-buyers`
      );
      if (response && Array.isArray(response.buyers)) {
        setData(response);
        setLoading(false);
        return;
      }
      throw new Error("Invalid response from validated buyers endpoint");
    } catch (err: any) {
      console.error("[useValidatedBuyers] Backend fetch failed:", err);
      setData((prev) => prev || { buyers: [], goldCount: 0, silverCount: 0, bronzeCount: 0, totalValidated: 0 });
      setError(err instanceof Error ? err.message : "Failed to fetch validated buyers");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const togglePilotCohort = async (memberIds: string[], enroll: boolean) => {
    if (!projectId) return null;

    const prevSnapshot = data;
    setData((prev) => {
      if (!prev) return prev;
      const updatedBuyers = prev.buyers.map((b) =>
        memberIds.includes(b.id)
          ? { ...b, inPilotCohort: enroll, pilotEnrolledAt: enroll ? new Date().toISOString() : null }
          : b
      );
      return { ...prev, buyers: updatedBuyers };
    });

    try {
      const response = await apiClient.post<ValidatedBuyersData>(
        `/api/projects/${projectId}/validated-buyers/pilot-cohort`,
        { memberIds, enroll }
      );
      if (response && response.buyers) {
        setData(response);
      }
      return response;
    } catch (err: any) {
      setData(prevSnapshot);
      toast.error(err?.message || "Failed to update pilot cohort.");
      throw err;
    }
  };

  const decideAccessRequest = async (
    memberId: string,
    decision: "ACCEPT" | "DECLINE",
    opts?: { message?: string; link?: string }
  ) => {
    if (!projectId) return null;
    try {
      const res = await apiClient.post<{
        memberId: string;
        accessStatus: "ACCEPTED" | "DECLINED";
        accessMessage?: string | null;
        accessLink?: string | null;
      }>(
        `/api/projects/${projectId}/access-requests/${memberId}/decide`,
        {
          decision,
          ...(opts?.message ? { message: opts.message } : {}),
          ...(opts?.link ? { link: opts.link } : {}),
        }
      );
      await fetchData({ silent: true });
      toast.success(decision === "ACCEPT" ? "Access request accepted!" : "Access request declined.");
      return res;
    } catch (err: any) {
      toast.error(err?.message || "Failed to update access request.");
      throw err;
    }
  };

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { data, loading, error, refetch: fetchData, togglePilotCohort, decideAccessRequest };
};
