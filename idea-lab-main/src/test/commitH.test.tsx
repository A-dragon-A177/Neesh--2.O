import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { computeEffectiveProjectStatus } from "@/hooks/useProjects";
import ValidatedBuyersList from "@/components/project/ValidatedBuyersList";

describe("Commit H frontend guards", () => {
  it("H3: never computes LOCKED from an expired timer_deadline or LOCKED status", () => {
    const expired = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    expect(computeEffectiveProjectStatus("draft", expired, null)).toBe("draft");
    expect(computeEffectiveProjectStatus("published", expired, null)).toBe("published");
    expect(computeEffectiveProjectStatus("LOCKED", expired, null)).toBe("draft");
  });

  it("H7 & H8: ValidatedBuyersList shows Explorer display name + profile link and requires private message when accepting", async () => {
    const onDecide = vi.fn().mockResolvedValue({});
    render(
      <MemoryRouter>
        <ValidatedBuyersList
          onDecideAccess={onDecide}
          buyers={[
            {
              id: "mem-1",
              name: "Meera DisplayReal",
              explorerUsername: "meera_real",
              email: "secretprefix@example.com",
              occupation: "Product Manager",
              validationTier: "GOLD",
              engagementScore: 90,
              hasExplicitIntent: true,
              accessStatus: "REQUESTED",
              lastInteractionAt: "2026-12-25T10:00:00Z",
            },
          ]}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Meera DisplayReal")).toBeInTheDocument();
    expect(screen.getByText(/View Profile \(@meera_real\)/i).closest("a")).toHaveAttribute(
      "href",
      "/explorer/meera_real"
    );
    expect(screen.queryByText(/secretprefix/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Accept$/i }));
    const confirmBtn = screen.getByRole("button", { name: /Grant Access/i });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText(/Share their invite instructions/i), {
      target: { value: "Private beta code H7" },
    });
    fireEvent.change(screen.getByPlaceholderText("https://..."), {
      target: { value: "https://neesh.ai/invite" },
    });
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    expect(onDecide).toHaveBeenCalledWith("mem-1", "ACCEPT", {
      message: "Private beta code H7",
      link: "https://neesh.ai/invite",
    });
  });
});
