export const config = {
  runtime: 'edge',
};

export default async function handler(request: Request) {
  const url = new URL(request.url);
  const pathParts = url.pathname.split('/').filter(Boolean);
  const slug = pathParts[pathParts.length - 1] || 'sample';

  const canonicalUrl = `https://neeshglobal.com/blog/${slug}`;
  const title = `Startup questions and answers | Neesh`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <link rel="canonical" href="${canonicalUrl}">
  <meta name="description" content="Read questions and answers about a startup on Neesh.">
  <meta name="robots" content="index, follow">
  <meta property="og:title" content="${title}">
  <meta property="og:type" content="article">
  <meta property="og:url" content="${canonicalUrl}">
</head>
<body style="background-color: #f5f5f5; color: #020617; font-family: sans-serif; padding: 40px 20px;">
  <div style="max-width: 800px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px;">
    <h1 style="font-size: 24px; font-weight: bold; margin: 12px 0 20px;">${title}</h1>
    <p style="color: #475569;">Questions and answers about a startup.</p>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}

