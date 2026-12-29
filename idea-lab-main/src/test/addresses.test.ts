import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const vercel = JSON.parse(read("vercel.json")) as { rewrites: { source: string; destination: string }[] };

const rules = vercel.rewrites.map((r) => ({
  to: r.destination,
  re: new RegExp(`^${r.source.replace(/\./g, (d, i, s) => (s[i + 1] === "*" ? d : "\\.")).replace(/:\w+\*/g, ".*").replace(/:\w+/g, "[^/]+")}$`),
}));
const answer = (address: string) => rules.find((r) => r.re.test(address))?.to ?? "";

const pages = [...read("src/App.tsx").matchAll(/<Route path="([^"*]+)"/g)].map((m) => m[1].replace(/:\w+/g, "abc-123"));

describe("web addresses", () => {
  it("finds the pages in App.tsx", () => expect(pages.length).toBeGreaterThan(50));

  // Add a new page to App.tsx and forget vercel.json, and visitors would get "404 not found".
  it.each(pages.filter((p) => p !== "/"))("vercel.json knows %s", (page) => {
    expect(answer(page)).toMatch(/^\/(app\.html|api\/(ssr|static-ssr|spark-page))/);
  });

  it.each(["/nope", "/assets/old-file.js", "/sparks/extra", "/project", "/spark"])("%s is not found", (address) => {
    expect(answer(address)).toBe("/api/not-found");
  });

  it("gives every rule a real file", () => {
    for (const { destination } of vercel.rewrites) {
      const name = destination.split("?")[0];
      if (name.startsWith("/api/")) expect(fs.existsSync(path.join(root, `${name}.js`)), name).toBe(true);
    }
  });
});
