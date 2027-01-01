import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { SECTIONS, getSection, getSectionLink, getShellMode, isSectionRoot } from "./navConfig";

const section = (id: string) => SECTIONS.find((s) => s.id === id)!;

describe("menu for each page", () => {
  it.each([
    ["/sparks", "home"],
    ["/spark/abc", "home"],
    ["/following", "home"],
    ["/pitch", "pitches"],
    ["/pitches", "pitches"],
    ["/explorers", "explore"],
    ["/explorers/ai/edwin-quillard", "explore"],
    ["/spotlight", "home"],
    ["/spotlight/abc", "home"],
    ["/founder/u1", "explore"],
    ["/explorer/asha", "explore"],
    ["/@asha", "explore"],
    ["/dashboard", "space"],
    ["/dashboard/wallet", "space"],
    ["/huddles/1/pay", "space"],
    ["/sprint/1/checkout", "space"],
    ["/profile/", "profile"],
  ])("%s belongs to %s", (path, id) => {
    expect(getShellMode(path)).toBe("app");
    expect(getSection(path)?.id).toBe(id);
  });

  it.each(["/", "/pricing", "/onboarding/founder", "/spark/new", "/spark/create", "/explorer/register", "/domain/saas"])(
    "%s uses the public top bar",
    (path) => expect(getShellMode(path)).toBe("public"),
  );

  it.each(["/login", "/signup", "/admin", "/admin/login", "/p/my-startup-1", "/project/1/preview", "/nope"])("%s has no menu", (path) =>
    expect(getShellMode(path)).toBe("bare"),
  );

  it("gives a project the slim menu", () => expect(getShellMode("/project/1")).toBe("workspace"));
});

describe("menu links", () => {
  it("sends visitors to sign in and then back", () => {
    expect(getSectionLink(section("space"), null)).toBe("/login?returnTo=%2Fdashboard%2Ffounder");
    expect(getSectionLink(section("home"), null)).toBe("/sparks");
  });

  it("opens the right space for each role", () => {
    const user = (role: string) => ({ user_metadata: { role } }) as unknown as User;
    expect(getSectionLink(section("space"), user("EXPLORER"))).toBe("/dashboard/explorer");
    expect(getSectionLink(section("space"), user("FOUNDER"))).toBe("/dashboard/founder");
  });

  it("shows tabs on main pages and a back button below them", () => {
    expect(isSectionRoot(section("home"), "/following")).toBe(true);
    expect(isSectionRoot(section("home"), "/spotlight")).toBe(true);
    expect(isSectionRoot(section("home"), "/spark/abc")).toBe(false);
    expect(isSectionRoot(section("explore"), "/explorer/asha")).toBe(false);
  });
});
