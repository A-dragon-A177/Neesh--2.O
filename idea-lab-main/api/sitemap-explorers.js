// /sitemap-explorers.xml: public Explorer profiles.
import { readAll, sitemap } from "./_lib/site.js";

export const config = { runtime: "edge" };

export default async function handler() {
  const people = await readAll("/api/public/explorer-profiles", 200, (d) => d);
  return sitemap(people && people.map((p) => ({ path: `/explorer/${encodeURIComponent(p.username)}`, changed: p.updated_at })));
}
