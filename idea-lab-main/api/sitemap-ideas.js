// /sitemap-ideas.xml: every published Spotlight page. Pages that are taken down leave the list by themselves.
import { readAll, sitemap, startupPath } from "./_lib/site.js";

export const config = { runtime: "edge" };

export default async function handler() {
  const pages = await readAll("/api/public/spotlights", 60, (d) => d.spotlights);
  return sitemap(pages && pages.map((p) => ({ path: startupPath(p.slug === p.id ? p.title : p.slug, p.id), changed: p.updatedAt || p.createdAt })));
}
