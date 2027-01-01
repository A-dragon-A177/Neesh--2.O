# Site fixes

Found by reading the code on `feature/redesign-lime` and opening the live site on 29 December 2026. Fixes marked "Done" are in the code but not online.

## Fix first

### 1. The home page is empty for tools that do not run code

**Done in the code on 29 December 2026. Not online yet.**

`index.html` holds only an empty box that the app fills in later. Google can usually run the app. Many AI tools cannot, so they see a title and nothing else.

**Fix:** send the home page through `api/static-ssr.js`, as `/features` already is, with the real landing page words. Do the same for `/for-founders`, `/for-explorers`, `/explorer-faq`, `/sparks`, `/spotlight` and `/explorers`.

Vercel serves a real `index.html` file before it looks at the rewrite rules, so a rule for `/` alone may do nothing. Building the home page text into `index.html` avoids this.

### 2. Two web addresses are in use

**Half done. The code now uses `https://neeshglobal.com` everywhere. In the Vercel project that holds the domain, open Settings, then Domains, make `neeshglobal.com` the main address and send `www.neeshglobal.com` to it. First add `https://neeshglobal.com` to the allowed login addresses in Supabase. People signed in on the www address will need to sign in again.**

The live site sends `neeshglobal.com` to `www.neeshglobal.com`. Every page in the code says the main address is `neeshglobal.com`, without www. Search engines get two different answers.

**Fix:** in the Vercel domain settings, make `neeshglobal.com` the main address and send www to it. No code change is needed. Also set `SITE_URL` to `https://neeshglobal.com`.

### 3. Made-up startups can be shown as real

**Done in the code on 29 December 2026. Not online yet.**

`api/ideas-ssr.js` shows three invented startups when the server is empty or down: AI Niche Validator, Autonomous Drone Delivery and Fintech Micro-Invest. It also adds general text about features to startups that have no description.

**Fix:** remove them. Show "No ideas here yet" with a button to post one, and mark the empty page noindex.

### 4. The sitemap address is wrong

**Done in the code on 29 December 2026. Not online yet.**

`public/robots.txt` points to `https://neesh.ai/sitemap.xml`. That address does not exist and the domain belongs to someone else.

**Fix:** use [ready-files/robots.txt](ready-files/robots.txt).

### 5. The live site is an older version

The site online has the title "Neesh AI – Validate Your Ideas with AI" on every page checked, and its `/sitemap.xml` returns the home page. None of the work here counts until the new version is published.

### 16. The security rule blocks the live server

**Open. Must be fixed before this version goes online.**

`vercel.json` lists the servers the site may talk to (`connect-src`). The live site uses `https://neeshai-prod-2.onrender.com`, which is not in the list. With this version online, pages would open but no data would load. The site that is online now does not have the rule yet, so it works.

**Fix:** add `https://neeshai-prod-2.onrender.com` to `connect-src` in `vercel.json`. In Vercel, check that `VITE_BACKEND_URL` has the same address, because the page previews and sitemaps use it too.

## Fix next

### 6. Google cannot find Sparks, Spotlights and Explorers in the sitemap

**Done in the code on 29 December 2026. Not online yet.** `/sitemap.xml` now points to four lists: main pages, Sparks, Spotlight pages and Explorers. If the server is down, a list says "try later" and is never shown empty.

`/sitemap.xml` lists only the main pages. The ideas and Explorer sitemaps exist, but nothing points to them.

**Fix:**
- Serve [ready-files/sitemap.xml](ready-files/sitemap.xml) at `/sitemap.xml`.
- In the main list, add `/for-founders`, `/for-explorers`, `/explorer-faq`, `/sparks`, `/spotlight` and `/explorers`.
- In the main list, remove `/login` and `/signup`.
- Add a sitemap for public Sparks and Spotlights.
- Show the real date each page changed. It always says today.

### 7. Explorer links in the sitemap use the wrong address

**Done in the code on 29 December 2026. Not online yet.** `/@name` also sends people to `/explorer/name` before the app loads.

The sitemap lists `/@name`. The app then moves people to `/explorer/name` using code.

**Fix:** list `/explorer/name` directly in `api/sitemap-explorers.js`.

### 8. Two addresses lead to missing pages

**Done in the code on 29 December 2026. Not online yet.** `/ideas` and its field pages now go to `/sparks`, and `/simulation` goes to `/for-founders`.

`/ideas` and `/simulation` have text for search engines, but the app has no such pages. Someone who opens `/simulation` sees "not found" once the app loads.

**Fix:** redirect `/simulation` to `/for-founders`. Redirect `/ideas` to `/sparks`, or build it as a real page. Then take the old address out of the sitemap.

### 9. Most pages describe themselves as the home page

**Done for the public pages, together with the page titles.**

Most pages change only their title. Their description, sharing text and main address stay the same as the home page. Google may treat them as copies of it.

**Fix:** use the `SeoHead` component on every public page, with the words in [02-page-titles-and-descriptions.md](02-page-titles-and-descriptions.md). Add a noindex option to it.

### 10. Missing pages look like real pages

**Done in the code on 29 December 2026. Not online yet.** `vercel.json` now lists every page the app has. When you add a page to `src/App.tsx`, add it there too. The test `src/test/addresses.test.ts` fails if you forget.

A wrong address on the live site answers "200 OK" and not "404 not found".

**Fix:** return a real 404 for addresses the app does not know. At least add noindex to the not found page.

### 11. Shared links to Sparks and Spotlights show general text

**Done in the code on 29 December 2026. Not online yet.** `api/spark-page.js` prepares both. The picture is still the general Neesh one, because Sparks have no picture of their own. Founder names and answers are not included.

`/spark/:id` and `/spotlight/:id` are not prepared for search engines or link previews. A link shared on WhatsApp or LinkedIn shows the home page title and picture.

**Fix:** prepare these pages on the server, as `/p/` pages already are. This also helps every founder who shares a page.

## Fix later

### 12. The old Spotlight description

`SpotlightInfoPage` still has "Auto-Generated Startup Spotlights" as its title. The code at `/spotlight-info` now opens the Spotlight list. Decide which it should be, then use the matching title.

### 13. Field and blog pages

`api/ssr/domain/` and `api/ssr/blog/` contain pages for search engines, but no rule in `vercel.json` sends visitors to them. Connect them when there is enough content. Do not publish many near-empty field pages.

### 14. Page speed

- The payment script loads on every page. Load it only at checkout.
- `public/` holds a 16 MB loading animation that nothing in the site's code uses. Remove it if you do not need it.

### 15. Data for search engines

Add the blocks in `ready-files/`:

| File | Where |
|---|---|
| `home.json` | Home page, in place of the two blocks there now |
| `spark-page.template.json` | Each Spark page |
| `explorer-page.template.json` | Each Explorer profile |
| `pitch-video.template.json` | Each page with a pitch video |

Only include facts that people can see on the page. This data can help Google show richer results. Google says AI answers do not need it.

Google stopped showing question lists in search results on 7 May 2026, so no question block is included. The questions themselves are still worth having on the page.

## AI tools and robots.txt

| Name | Used for |
|---|---|
| OAI-SearchBot | Showing sites in ChatGPT search |
| Claude-SearchBot | Showing sites in Claude search |
| PerplexityBot | Showing sites in Perplexity |
| GPTBot, ClaudeBot | Training AI models |

The draft lets all of them in with one simple rule. Today's file has a separate block for some AI tools, and those blocks forget to protect `/onboarding/` and `/sprint/`.

**Your choice:** to stay in AI search but out of AI training, add this to the file:

```
User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /
```

For a new product that wants to be known, letting them in is the better choice.
