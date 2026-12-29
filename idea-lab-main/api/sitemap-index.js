// /sitemap.xml: points to every other sitemap.
import { SITE, xml } from "./_lib/site.js";

export const config = { runtime: "edge" };

const PARTS = ["core", "sparks", "ideas", "explorers"];

export default function handler() {
  const list = PARTS.map((p) => `  <sitemap><loc>${SITE}/sitemap-${p}.xml</loc></sitemap>`).join("\n");
  return xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list}\n</sitemapindex>`);
}
