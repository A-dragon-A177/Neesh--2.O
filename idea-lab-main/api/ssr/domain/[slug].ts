export const config = {
  runtime: 'edge',
};

export default async function handler(request: Request) {
  const url = new URL(request.url);
  const pathParts = url.pathname.split('/').filter(Boolean);
  const slug = pathParts[pathParts.length - 1] || 'b2b-saas';

  const domainName = slug.replace(/-/g, ' ').toUpperCase();
  const canonicalUrl = `https://neeshglobal.com/domain/${slug}`;
  const description = `Post your ${domainName} startup idea and get responses from Explorers.`;
  const ogTitle = `${domainName} startup ideas | Neesh`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${domainName} startup ideas | Neesh</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${canonicalUrl}">
  <meta name="robots" content="index, follow">
  <meta property="og:title" content="${ogTitle}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Neesh">
</head>
<body style="background-color: #f5f5f5; color: #020617; font-family: sans-serif; margin: 0; padding: 40px 20px;">
  <div style="max-width: 800px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px;">
    <h1 style="font-size: 32px; font-weight: 800; margin: 8px 0 16px;">${domainName} startup ideas</h1>
    <p style="color: #475569; font-size: 16px; line-height: 1.6;">${description}</p>
    <div style="display: flex; gap: 12px; margin-top: 24px;">
      <a href="/signup" style="background: #94eb00; color: #0a0a0a; padding: 12px 24px; border-radius: 999px; text-decoration: none; font-weight: bold; font-size: 14px;">Post your Spark</a>
    </div>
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

