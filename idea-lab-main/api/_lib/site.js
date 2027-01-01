// Shared by the sitemap and page functions. Vercel does not publish folders that start with "_".

export const SITE = (process.env.SITE_URL || "https://neeshglobal.com").replace(/\/+$/, "");

export const BACKEND = (
  process.env.VITE_BACKEND_URL ||
  process.env.BACKEND_URL ||
  "https://neesh-backend-1036329841804.asia-south1.run.app"
).replace(/\/+$/, "");

export function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Cuts long text at the end of a word. Same as shortText in src/components/SeoHead.tsx. */
export function shortText(text, max = 150) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 2).replace(/\s+\S*$/, "")}...`;
}

/** Same as src/lib/slugify.ts. */
export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The address of a published Spotlight page. */
export const startupPath = (slug, projectId) => `/p/${[slugify(slug), projectId].filter(Boolean).join("-")}`;

/**
 * Reads every page of a public list. `pick` returns the rows of one answer.
 * Returns null when the first page cannot be read, so callers never publish an empty list by mistake.
 */
export async function readAll(path, limit, pick, maxPages = 50) {
  const rows = [];
  for (let page = 0; page < maxPages; page++) {
    try {
      const res = await fetch(`${BACKEND}${path}?limit=${limit}&offset=${rows.length}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const found = pick(await res.json()) || [];
      rows.push(...found);
      if (found.length < limit) break;
    } catch (err) {
      console.warn(`[Sitemap] Could not read ${path}:`, err?.message || err);
      if (page === 0) return null;
      break;
    }
  }
  return rows;
}

/** items: { path, changed }. Leave `changed` out when the real date is not known. */
export function sitemap(items) {
  if (!items) {
    // 503 tells search engines to keep the old list and try again later.
    return new Response("The list could not load. Please try again later.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "600" },
    });
  }
  const urls = items.map(({ path, changed }) => {
    const day = changed && !Number.isNaN(Date.parse(changed)) ? new Date(changed).toISOString().slice(0, 10) : "";
    return `  <url><loc>${escapeHtml(SITE + path)}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>`;
  });
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`);
}

export function xml(body) {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

/**
 * The app's own page with a new title, description and first text.
 * Visitors get the working app. Search engines and link previews get the words.
 */
export async function appPage(origin, { title, description, canonical, image, type = "website", noindex, body, status = 200, cache }) {
  let html = "";
  try {
    const res = await fetch(`${origin}/app.html`, { signal: AbortSignal.timeout(3000) });
    if (res.ok) html = await res.text();
  } catch (err) {
    console.warn("[Page] Could not read app.html:", err?.message || err);
  }
  if (!html.includes('<div id="root"></div>')) {
    html = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body><div id="root"></div></body></html>`;
  }

  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    ...[
      ["name", "title", title],
      ["name", "description", description],
      ["property", "og:title", title],
      ["property", "og:description", description],
      ["property", "og:type", type],
      ["property", "og:image", image || `${SITE}/neesh-ai-share.png`],
      ["property", "og:url", canonical],
      ["name", "twitter:card", "summary_large_image"],
      ["name", "twitter:title", title],
      ["name", "twitter:description", description],
      ["name", "twitter:image", image || `${SITE}/neesh-ai-share.png`],
      ["name", "robots", noindex ? "noindex, follow" : ""],
    ]
      .filter(([, , value]) => value)
      .map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`),
    canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : "",
  ].join("\n    ");

  html = html
    .replace(/\s*<title>[\s\S]*?<\/title>/i, "")
    .replace(/\s*<meta\s+(?:name|property)="(?:title|description|robots|og:(?:title|description|type|image|url)|twitter:(?:card|title|description|image))"[^>]*>/gi, "")
    // Functions, so "$" in a founder's text is never read as a pattern.
    .replace("</head>", () => `    ${tags}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${body || ""}</div>`);

  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": cache || "public, max-age=0, s-maxage=300, stale-while-revalidate=600",
    },
  });
}

const link = (to, label) => `<a href="${to}" style="color:#0068de;font-weight:600">${label}</a>`;

/** Plain first text, shown for a moment until the app starts. */
export const firstText = (inner) =>
  `<main style="max-width:768px;margin:0 auto;padding:3rem 1.25rem;font-family:Inter,system-ui,sans-serif;color:#020617;line-height:1.6">${inner}<p style="margin-top:2rem;display:flex;gap:1.25rem;flex-wrap:wrap">${link("/", "Neesh AI")}${link("/sparks", "New startup ideas")}${link("/spotlight", "Spotlights")}</p></main>`;
