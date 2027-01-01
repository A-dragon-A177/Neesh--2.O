import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { computeEffectiveProjectStatus } from "@/hooks/useProjects";
import { ExplorerQuickProfileModal } from "@/components/project/ExplorerQuickProfileModal";

describe("Commit H frontend guards", () => {
  it("H3: never computes LOCKED from an expired timer_deadline or LOCKED status", () => {
    const expired = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    expect(computeEffectiveProjectStatus("draft", expired, null)).toBe("draft");
    expect(computeEffectiveProjectStatus("published", expired, null)).toBe("published");
    expect(computeEffectiveProjectStatus("LOCKED", expired, null)).toBe("draft");
  });

  it("ExplorerQuickProfileModal shows Explorer display name + profile link and hides raw email", () => {
    const onToggle = vi.fn();
    render(
      <MemoryRouter>
        <ExplorerQuickProfileModal
          onClose={() => {}}
          onToggleShortlist={onToggle}
          entry={{
            id: "mem-1",
            name: "Meera DisplayReal",
            username: "meera_real",
            email: "secretprefix@example.com",
            occupation: "Product Manager",
            hasExplicitIntent: true,
            accessStatus: "REQUESTED",
            shortlisted: false,
            lastSeenAt: "2026-12-25T10:00:00Z",
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Meera DisplayReal")).toBeInTheDocument();
    expect(screen.getByText(/Full Profile/i).closest("a")).toHaveAttribute(
      "href",
      "/explorer/meera_real"
    );
    expect(screen.queryByText(/secretprefix/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Save to Shortlist/i }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
