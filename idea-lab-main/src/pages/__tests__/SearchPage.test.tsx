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

  it("explains the best matches first, then lists the rest", async () => {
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
          {
            id: "s2",
            entityType: "SPARK",
            title: "ShelfWise",
            domain: "Retail",
            summary: "Reorder reminders",
            whyMatched: "About stock and inventory",
            url: "/spark/s2",
            score: 0.5,
          },
        ],
        answer: {
          intro: 'I found 1 Spotlight and 1 Spark on Neesh about "manage stock".',
          picks: [
            {
              index: 1,
              id: "p1",
              entityType: "SPOTLIGHT",
              title: "StockSense Kirana",
              url: "/p/stocksense-p1",
              says: "Stock tracking for small shops",
              saysFrom: "Summary",
              why: "This fits because it covers stock and inventory.",
              gap: null,
              next: "Open the Spotlight to read more or ask the founder.",
            },
          ],
          voices: [],
          guide: null,
          related: ["shops and retail"],
        },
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
      expect(screen.getByText(/it covers stock and inventory/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open the Spotlight StockSense Kirana" })).toHaveAttribute("href", "/p/stocksense-p1");
      expect(screen.getByRole("heading", { name: "More on this topic" })).toBeInTheDocument();
      expect(screen.getByText("About stock and inventory")).toBeInTheDocument();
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

  it("shows the results first, then the linked AI answer", async () => {
    let finish: (v: unknown) => void = () => {};
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url.startsWith("/api/domains")) return Promise.resolve({ domains: [] });
      if (url.startsWith("/api/public/search/answer")) return new Promise((r) => (finish = r));
      const result = { id: "s1", entityType: "SPARK", title: "Last Loaf", domain: "Food", summary: "Unsold bread", whyMatched: "About food", url: "/spark/s1", score: 1 };
      return Promise.resolve({ query: "app to stop food waste", filters: { domain: null, type: "all" }, results: [result], postSparkCta: null, postSparkUrl: null, aiNext: true });
    });
    render(
      <MemoryRouter initialEntries={["/search?q=app+to+stop+food+waste"]}>
        <SearchPage />
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: "Last Loaf" })).toBeInTheDocument();
    expect(screen.getByText("Written by AI")).toBeInTheDocument();
    finish({ answer: { sentences: [{ text: "Last Loaf sells unsold bread.", sources: [{ title: "Last Loaf", url: "/spark/s1" }] }] }, extra: [] });
    expect(await screen.findByText(/sells unsold bread/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Last Loaf" })).toHaveAttribute("href", "/spark/s1");
  });

  it("keeps the results when the AI answer fails", async () => {
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url.startsWith("/api/domains")) return Promise.resolve({ domains: [] });
      if (url.startsWith("/api/public/search/answer")) return Promise.reject(new Error("down"));
      const result = { id: "s1", entityType: "SPARK", title: "Last Loaf", domain: "Food", summary: "Unsold bread", whyMatched: "About food", url: "/spark/s1", score: 1 };
      return Promise.resolve({ query: "app to stop food waste", filters: { domain: null, type: "all" }, results: [result], postSparkCta: null, postSparkUrl: null, aiNext: true });
    });
    render(
      <MemoryRouter initialEntries={["/search?q=app+to+stop+food+waste"]}>
        <SearchPage />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.queryByText("Written by AI")).not.toBeInTheDocument());
    expect(await screen.findByRole("heading", { name: "Last Loaf" })).toBeInTheDocument();
  });
});
