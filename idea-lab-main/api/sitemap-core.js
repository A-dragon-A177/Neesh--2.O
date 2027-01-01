// /sitemap-core.xml: the main pages. No dates, because nobody records when these pages change.
import { sitemap } from "./_lib/site.js";

export const config = { runtime: "edge" };

const PAGES = ["/", "/for-founders", "/for-explorers", "/sparks", "/spotlight", "/pitches", "/explorers", "/features", "/pricing", "/explorer-faq"];

export default function handler() {
  return sitemap(PAGES.map((path) => ({ path })));
}
