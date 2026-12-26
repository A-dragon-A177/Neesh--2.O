import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SearchPage from "../SearchPage";
import apiClient from "@/lib/api";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, loading: false }),
}));

vi.mock("@/lib/api", () => ({
  default: {
    get: vi.fn(),
  },
}));

describe("Part 5 SearchPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows matching startups first with whyMatched, then cited AI answer", async () => {
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url.startsWith("/api/domains")) return Promise.resolve({ domains: [] });
      return Promise.resolve({
        query: "manage stock",
        filters: { domain: null, type: "all" },
        results: [
          {
            id: "p1",
            entityType: "SPOTLIGHT",
            title: "StockSense Kirana",
            domain: "SaaS",
            summary: "Stock tracking for small shops",
            whyMatched: 'Matched in Spotlight summary: "...manage stock..."',
            url: "/p/stocksense-p1",
            score: 0.9,
          },
        ],
        aiAnswer: "Stock tracking for small shops — [StockSense Kirana](/p/stocksense-p1) [1]",
        citations: [
          {
            index: 1,
            title: "StockSense Kirana",
            url: "/p/stocksense-p1",
            entityType: "SPOTLIGHT",
            excerpt: "Stock tracking for small shops",
          },
        ],
        weakMatch: false,
        weakMatchMessage: null,
        postSparkCta: null,
        postSparkUrl: null,
        aiUnavailable: false,
        dailyLimitReached: false,
        cached: false,
      });
    });

    render(
      <MemoryRouter initialEntries={["/search?q=manage+stock"]}>
        <SearchPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "StockSense Kirana" })).toBeInTheDocument();
      expect(screen.getByText(/Matched in Spotlight summary/)).toBeInTheDocument();
      expect(screen.getByText(/Explained Answer/)).toBeInTheDocument();
    });
  });

  it("renders Post this as a Spark CTA when weakMatch is true", async () => {
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url.startsWith("/api/domains")) return Promise.resolve({ domains: [] });
      return Promise.resolve({
        query: "quantum banana",
        filters: { domain: null, type: "all" },
        results: [],
        aiAnswer: null,
        citations: [],
        weakMatch: true,
        weakMatchMessage: "No strong startup matches found for that search yet.",
        postSparkCta: "Post this as a Spark",
        postSparkUrl: "/onboarding/founder?q=quantum%20banana",
        aiUnavailable: false,
        dailyLimitReached: false,
        cached: false,
      });
    });

    render(
      <MemoryRouter initialEntries={["/search?q=quantum+banana"]}>
        <SearchPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Post this as a Spark")).toBeInTheDocument();
    });
  });
});
