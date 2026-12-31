import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { isSharedPage, openedFromLink, rememberFirstPage, useBackHome } from "../sharedLink";

let user: { id: string } | null = null;
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user }) }));

const Back = () => <button onClick={useBackHome()}>Back</button>;
const open = (pages: string[]) =>
  render(
    <MemoryRouter initialEntries={pages} initialIndex={pages.length - 1}>
      <Routes>
        <Route path="/" element={<p>Landing page</p>} />
        <Route path="/sparks" element={<p>Feed</p>} />
        <Route path="/login" element={<p>Sign in page</p>} />
        <Route path="/search" element={<p>Search page</p>} />
        <Route path="/spark/:id" element={<Back />} />
      </Routes>
    </MemoryRouter>,
  );

describe("the back button on a shared link", () => {
  beforeEach(() => {
    user = null;
    sessionStorage.clear();
    window.history.replaceState({ idx: 0 }, "", "/spark/1");
    rememberFirstPage();
  });

  it("takes a visitor to the landing page", () => {
    open(["/spark/1"]);
    fireEvent.click(screen.getByText("Back"));
    expect(screen.getByText("Landing page")).toBeInTheDocument();
  });

  it("takes a member to the feed, also when they signed in on the way", () => {
    user = { id: "me" };
    window.history.replaceState({ idx: 2 }, "", "/spark/1");
    open(["/spark/1", "/login", "/spark/1"]);
    fireEvent.click(screen.getByText("Back"));
    expect(screen.getByText("Feed")).toBeInTheDocument();
  });

  it("goes one page back inside Neesh", () => {
    window.history.replaceState({ idx: 1 }, "", "/spark/2");
    open(["/search", "/spark/2"]);
    fireEvent.click(screen.getByText("Back"));
    expect(screen.getByText("Search page")).toBeInTheDocument();
  });

  it("knows which pages people share", () => {
    expect(["/spark/1", "/spotlight/1", "/p/a-1"].every(isSharedPage)).toBe(true);
    expect(["/sparks", "/spotlight", "/project/1", "/"].some(isSharedPage)).toBe(false);
    expect(openedFromLink("/spark/1")).toBe(true);
  });
});
