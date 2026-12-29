// /sitemap-sparks.xml: every public Spark. The server leaves out hidden and banned ones.
import { readAll, sitemap } from "./_lib/site.js";

export const config = { runtime: "edge" };

export default async function handler() {
  const sparks = await readAll("/api/sparks", 100, (d) => d.sparks);
  return sitemap(sparks && sparks.map((s) => ({ path: `/spark/${encodeURIComponent(s.id)}`, changed: s.last_activity_at || s.created_at })));
}
