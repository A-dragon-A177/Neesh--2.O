// Vercel Edge Function — Full Server-Side Rendered (SSR) HTML for static routes
//
// Serves unique <title>, <meta description>, canonical <link>, OG tags,
// and inlined semantic HTML for non-/p/ static routes (features, pricing, space, etc.)
// so crawlers get route-specific metadata and content on initial fetch.

export const config = {
  runtime: "edge",
};

// The same questions as src/content/questions.ts.
const QUESTIONS = [
  ["What is Neesh?", "Neesh is a social app for startups. Founders post ideas, share short pitch videos and hear from people who know the market. Visitors can discover new startups, ask questions and follow the ones they like."],
  ["How do I get feedback on a startup idea?", "Describe the problem in two or three sentences and ask one clear question. Share it with people who have that problem or know the market. On Neesh you do this with a free Spark. Reddit, Indie Hackers and direct calls with possible customers also work well."],
  ["Is Neesh free?", "Posting a Spark and answering one are free. A Spotlight page is also free. You pay only for extras: an Invite Pass, Sprint days to show your Spotlight to more people, and chatbot credits. Nothing renews by itself."],
  ["What is the difference between a Spark and a Spotlight?", "A Spark is a short post that tests an idea. A Spotlight is a full page that shows the startup. Most founders start with a Spark. When 5 different Explorers have answered and the founder has rated them, the Spotlight opens."],
  ["Can someone copy my startup idea?", "Yes, anyone can read a public post. Share the problem, who has it and what you want to learn. Leave out private details such as code, formulas, customer names or anything you plan to patent."],
  ["What is a Spark?", "A Spark is a short post about a startup idea, a problem or a question. Founders post Sparks to hear what people think. Any Explorer can answer in the first 48 hours, and posting is free."],
  ["What is a Spotlight?", "A Spotlight is a page for one startup. It can hold the startup's story, a pitch video and a chatbot that answers visitors. It opens after 5 different Explorers have answered the Spark and the founder has rated them."],
  ["What happens if fewer than 5 people answer my Spark?", "After 48 hours you can invite Explorers yourself with an Invite Pass. It costs $1 for 24 hours and 10 invites. Paying for a pass does not promise that people will answer."],
  ["How much do the extras cost?", "An Invite Pass costs $1 for 24 hours and 10 invites. A Sprint costs $1 a day. Chatbot credits start at $2 for 200, and one credit answers one question."],
  ["How long should a startup pitch video be?", "Neesh recommends 30 to 60 seconds. Say who the product is for, what problem it fixes and what you want the viewer to do next."],
  ["What does the chatbot do?", "The chatbot answers visitors' questions from your Spotlight page and the documents you add. You can see the questions people ask and answer the ones it could not."],
  ["Do I need an account to look around?", "No. You can read Sparks without an account. You need one to post, answer or follow."],
  ["What is an Explorer?", "An Explorer is someone who knows a field and tells founders what they think of an idea. Explorers answer Sparks, watch pitches and build a public profile that shows their work."],
  ["What is a Signature?", "A Signature is a founder's thank you for an answer that helped. Signatures count towards an Explorer's grade."],
  ["What is a Huddle?", "A Huddle is a private one to one talk between a founder and an Explorer. Founders use it to go deeper than a public answer allows."],
  ["How do I move up a grade?", "Collect Signatures, finish Huddles, keep a good rating and stay active. An admin checks each step up."],
];

const SITE = "https://neeshglobal.com";

// Keep the titles and descriptions the same as the ones in src/pages (useSeo and SeoHead).
const ROUTE_META = {
  "for-founders": {
    title: "Test Your Startup Idea With Real People | Neesh AI",
    description: "Post your startup idea for free, hear from people who know the market, then open a page for your startup with a pitch video.",
    canonical: `${SITE}/for-founders`,
    h1: "Find out if people want your startup idea",
    body: `
      <section>
        <h2>What you get for free</h2>
        <ol>
          <li><strong>Post your Spark:</strong> Share an idea, a problem or a question in a few lines.</li>
          <li><strong>Hear from 5 Explorers:</strong> People who know your field can answer for free in the first 48 hours.</li>
          <li><strong>Show your Spotlight:</strong> Get your own page and a short pitch video people can scroll through.</li>
          <li><strong>Let a chatbot answer:</strong> Visitors ask, the chatbot answers, and you see the questions.</li>
          <li><strong>Meet your first leads:</strong> See who is interested and say hello.</li>
        </ol>
      </section>
    `,
  },
  "for-explorers": {
    title: "Discover Startups and Help Founders | Neesh AI",
    description: "Read new startup ideas in the field you know, tell founders what you think and build a public profile for good advice.",
    canonical: `${SITE}/for-explorers`,
    h1: "Help startups in the field you know",
    body: `
      <section>
        <p>An Explorer is someone who knows a field and tells founders what they think of an idea.</p>
        <ul>
          <li><strong>Look before you join:</strong> Read real Sparks in your field without an account.</li>
          <li><strong>Earn Signatures:</strong> A founder signs your answer when it helps. Signatures move you up.</li>
          <li><strong>Get a public profile:</strong> Your answers, ratings and grade in one page you can share.</li>
          <li><strong>Talk in Huddles:</strong> Meet founders one to one and help them decide.</li>
        </ul>
      </section>
    `,
  },
  "explorer-faq": {
    title: "Questions About Neesh, Answered | Neesh AI",
    description: "What is a Spark? How does a Spotlight open? What does Neesh cost? Short answers to the things people ask most.",
    canonical: `${SITE}/explorer-faq`,
    h1: "Questions and answers",
    body: `
      <section>
        ${QUESTIONS.map(([q, a]) => `<h2>${q}</h2><p>${a}</p>`).join("")}
      </section>
    `,
  },
  "features": {
    title: "Sparks, Spotlights, Pitches and Huddles | Neesh AI",
    description: "See what you can do on Neesh: post startup ideas, build a startup page, share a pitch video, add a chatbot and talk to people one to one.",
    canonical: `${SITE}/features`,
    h1: "What you can do on Neesh",
    body: `
      <section>
        <ul>
          <li><strong>Sparks:</strong> Post an idea or a problem and get answers from people who know the field.</li>
          <li><strong>Spotlights:</strong> A page for your startup that you can share anywhere.</li>
          <li><strong>Pitches:</strong> A short video that people find while they scroll.</li>
          <li><strong>Chatbot:</strong> It answers visitors from your page and your documents.</li>
          <li><strong>Huddles:</strong> A one to one talk between a founder and an Explorer.</li>
        </ul>
      </section>
    `,
  },
  "pricing": {
    title: "Pricing: Free to Post, Pay for Extras | Neesh AI",
    description: "Posting a Spark is free. See the prices for the Invite Pass, Sprints and chatbot credits. Nothing renews by itself.",
    canonical: `${SITE}/pricing`,
    h1: "Start free, then pay as you go",
    body: `
      <section>
        <ul>
          <li><strong>Spark:</strong> Free. Any Explorer can answer in the first 48 hours.</li>
          <li><strong>Invite Pass:</strong> $1 for 24 hours and 10 invites.</li>
          <li><strong>Spotlight:</strong> Free. Sprint days are optional and cost $1 a day.</li>
          <li><strong>Chatbot credits:</strong> From $2 for 200 credits. One credit answers one question.</li>
        </ul>
      </section>
    `,
  },
  "sparks": {
    title: "New Startup Ideas and Problems | Neesh AI",
    description: "Read new startup ideas and problems in the founder's own words, and tell them what you think.",
    canonical: `${SITE}/sparks`,
    h1: "New startup ideas and problems",
    body: `
      <section>
        <p>A Spark is a short post about a startup idea, a problem or a question. Explorers who know the market answer, and a Spark can grow into a Spotlight.</p>
      </section>
    `,
  },
  "spotlight": {
    title: "Discover New Startups | Neesh AI",
    description: "Browse pages made by startup founders. Read the story, watch the pitch and ask questions.",
    canonical: `${SITE}/spotlight`,
    h1: "Discover new startups",
    body: `
      <section>
        <p>A Spotlight is a page for one startup, with its story, a pitch video and a chatbot that answers visitors. It opens after 5 different Explorers have answered the Spark and the founder has rated them.</p>
      </section>
    `,
  },
  "pitches": {
    title: "Short Startup Pitch Videos | Neesh AI",
    description: "Watch short pitch videos from startup founders, ask questions and follow the startups you like.",
    canonical: `${SITE}/pitches`,
    h1: "Short startup pitch videos",
    body: `
      <section>
        <p>Watch short videos in which founders explain what they are building. Neesh recommends 30 to 60 seconds.</p>
      </section>
    `,
  },
  "explorers": {
    title: "Find People Who Know Your Market | Neesh AI",
    description: "Find people who know your field, see their work and invite them to give feedback on your startup idea.",
    canonical: `${SITE}/explorers`,
    h1: "Find people who know your market",
    body: `
      <section>
        <p>Explorers answer Sparks, watch pitches and build a public profile that shows their work. Open a profile, then invite them to your Spark.</p>
      </section>
    `,
  },
  "login": {
    title: "Sign In to Your Dashboard | Neesh AI",
    description: "Sign in to Neesh AI to manage your Sparks, Spotlights, pitch reels and leads.",
    canonical: `${SITE}/login`,
    h1: "Sign in to Neesh",
    noindex: true,
    body: `
      <section>
        <p>New here? <a href="/signup">Create an account</a></p>
      </section>
    `,
  },
  "signup": {
    title: "Create Your Free Account | Neesh AI",
    description: "Join Neesh AI for free. Post a startup idea, hear from people who know the market, and collect early leads.",
    canonical: `${SITE}/signup`,
    h1: "Create your Neesh account",
    noindex: true,
    body: `
      <section>
        <p>Already have an account? <a href="/login">Sign in</a></p>
      </section>
    `,
  },
};

// Addresses that open the same page as another one.
ROUTE_META.space = ROUTE_META.sparks;
ROUTE_META["spotlight-info"] = ROUTE_META.spotlight;

// ── Discover SPA build assets from app.html, the page without home-only files ────────────────────────
async function discoverBuildAssets(origin) {
  try {
    const res = await fetch(`${origin}/app.html`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return getDefaultAssets();

    const html = await res.text();

    const jsMatches = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)];
    const js = jsMatches.map((m) => m[1]);

    const cssMatches = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)];
    const css = cssMatches.map((m) => m[1]);

    const preloadMatches = [
      ...html.matchAll(/rel="modulepreload"[^>]*href="(\/assets\/[^"]+\.js)"/g),
    ];
    const preloads = preloadMatches.map((m) => m[1]);

    return { js, css, preloads };
  } catch {
    return getDefaultAssets();
  }
}

function getDefaultAssets() {
  return { js: [], css: [], preloads: [] };
}

function escapeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

export default async function handler(request) {
  const url = new URL(request.url);
  const searchParams = url.searchParams;
  let routeName = searchParams.get("route");

  if (!routeName) {
    const cleanPath = url.pathname.replace(/^\/+|\/+$/g, "");
    routeName = cleanPath.split("/")[0] || "features";
  }

  const meta = ROUTE_META[routeName] || ROUTE_META["features"];
  const buildAssets = await discoverBuildAssets(url.origin);

  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  const canonical = escapeHtml(meta.canonical);
  const siteName = "Neesh AI";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#F5F5F5" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <link rel="icon" type="image/png" href="/neesh-ai-icon.png" />
  <link rel="icon" type="image/png" sizes="32x32" href="/neesh-ai-icon.png" />
  <link rel="icon" type="image/png" sizes="16x16" href="/neesh-ai-icon.png" />
  <link rel="apple-touch-icon" href="/neesh-ai-apple-touch-icon.png" />

  <!-- Unique Primary Meta Tags -->
  <title>${title}</title>
  <meta name="title" content="${title}" />
  <meta name="description" content="${description}" />
  <meta name="author" content="${siteName}" />

  <!-- Open Graph -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:image" content="${SITE}/neesh-ai-share.png" />
  <meta property="og:site_name" content="${siteName}" />

  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@NeeshAI" />
  <meta name="twitter:title" content="${title}" />
  <meta name="twitter:description" content="${description}" />
  <meta name="twitter:image" content="${SITE}/neesh-ai-share.png" />

  <link rel="canonical" href="${canonical}" />
  ${meta.noindex ? '<meta name="robots" content="noindex, follow" />' : ""}

  <!-- External SDKs -->
  <script src="https://sdk.cashfree.com/js/v3/cashfree.js" async></script>

  <!-- SPA Bundle Tags -->
  ${buildAssets.js.map((src) => `<script type="module" crossorigin src="${src}"></script>`).join("\n  ")}
  ${buildAssets.preloads.map((href) => `<link rel="modulepreload" crossorigin href="${href}">`).join("\n  ")}
  ${buildAssets.css.map((href) => `<link rel="stylesheet" crossorigin href="${href}">`).join("\n  ")}
</head>
<body>
  <div id="root">
    <header style="background:#f5f5f5;color:#020617;padding:1rem 1.5rem;">
      <nav aria-label="Main navigation" style="max-width:1000px;margin:0 auto;display:flex;gap:1.5rem;align-items:center;">
        <a href="/" style="color:#0068de;font-weight:bold;text-decoration:none;">Neesh AI</a>
        <a href="/features" style="color:#020617;text-decoration:none;">Features</a>
        <a href="/pricing" style="color:#020617;text-decoration:none;">Pricing</a>
        <a href="/sparks" style="color:#020617;text-decoration:none;">Sparks</a>
        <a href="/spotlight" style="color:#020617;text-decoration:none;">Spotlights</a>
        <a href="/pitches" style="color:#020617;text-decoration:none;">Pitches</a>
        <a href="/explorer-faq" style="color:#020617;text-decoration:none;">Questions</a>
        <a href="/login" style="color:#020617;text-decoration:none;">Sign in</a>
        <a href="/signup" style="color:#020617;text-decoration:none;">Create account</a>
      </nav>
    </header>

    <main style="max-width:900px;margin:2rem auto;padding:0 1.5rem;">
      <h1 style="font-size:2.25rem;font-weight:800;color:#0f172a;margin-bottom:1rem;">${escapeHtml(meta.h1)}</h1>
      <p style="font-size:1.1rem;color:#475569;margin-bottom:2rem;">${description}</p>
      ${meta.body}
    </main>

    <footer style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:2rem 1.5rem;margin-top:4rem;text-align:center;color:#475569;font-size:0.9rem;">
      <p>&copy; 2026 Neesh AI. All rights reserved.</p>
    </footer>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
