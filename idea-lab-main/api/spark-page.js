// /spark/:id and /spotlight/:id with their own title, words and link preview.
import { BACKEND, SITE, appPage, escapeHtml, firstText, shortText, startupPath } from "./_lib/site.js";

export const config = { runtime: "edge" };

export default async function handler(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  const spotlight = url.searchParams.get("kind") === "spotlight";
  const name = spotlight ? "Spotlight" : "Spark";
  const path = `/${spotlight ? "spotlight" : "spark"}/${encodeURIComponent(id)}`;

  let spark = null;
  let missing = false;
  try {
    const res = await fetch(`${BACKEND}/api/sparks/${encodeURIComponent(id)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    missing = res.status === 404 || res.status === 400;
    if (res.ok) spark = await res.json();
  } catch (err) {
    console.warn("[Spark page] The server did not answer:", err?.message || err);
  }

  if (missing) {
    return appPage(url.origin, {
      status: 404,
      noindex: true,
      title: `${name} not found | Neesh AI`,
      description: "The link may be wrong, or the founder took this page down.",
      body: firstText(`<h1>We could not find this ${name}</h1><p>The link may be wrong, or the founder took it down.</p>`),
    });
  }
  if (!spark) {
    // The server is asleep or down. The app loads the page itself once the server answers.
    return appPage(url.origin, {
      title: `${name} | Neesh AI`,
      description: "Read this startup idea and tell the founder what you think.",
      canonical: SITE + path,
      cache: "no-store",
    });
  }

  const title = spark.startup_name || spark.title || name;
  const pitch = shortText(spark.one_sentence_pitch || spark.content, 400);
  const problem = shortText(spark.problem_solving, 1200);
  const answers = Number(spark.interactionCount || 0);
  // A published Spotlight has a full page at /p/. That one is the main address.
  const published = String(spark.projectStatus || "").toLowerCase() === "published" && spark.projectId;
  const canonical = spotlight && published ? startupPath(spark.projectSlug || title, spark.projectId) : path;

  return appPage(url.origin, {
    title: `${shortText(spotlight && pitch ? `${title}: ${pitch}` : title, 70)} | Neesh AI`,
    description: shortText(pitch) || (spotlight ? `See ${title} on Neesh and ask the founder a question.` : "Read this startup idea and tell the founder what you think."),
    canonical: SITE + canonical,
    type: "article",
    body: firstText(
      [
        `<p>${escapeHtml([name, spark.domain].filter(Boolean).join(" in "))}</p>`,
        `<h1 style="font-size:2rem;line-height:1.2">${escapeHtml(title)}</h1>`,
        pitch && `<p>${escapeHtml(pitch)}</p>`,
        problem && problem !== pitch && `<h2>The problem</h2><p>${escapeHtml(problem)}</p>`,
        answers > 0 && `<p>${answers} ${answers === 1 ? "person has" : "people have"} answered.</p>`,
      ]
        .filter(Boolean)
        .join(""),
    ),
  });
}
