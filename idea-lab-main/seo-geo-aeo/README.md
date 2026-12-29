# Neesh: SEO, GEO and AEO

Everything needed to help people and AI tools find Neesh, understand it and describe it correctly.

Written 29 December 2026. The landing page words, page titles and fixes 1, 3, 4 and 6 to 11 are now in the site code. Fix 2 still needs one setting in Vercel. Fix 16 must be done before the site is published. The home page is now the 3D scroll page; its words are in `src/content/landing.ts`. None of it is online until the site is published.

To change the landing page words later, edit `src/content/landing.ts` and `src/content/questions.ts`. The questions are also copied in `api/static-ssr.js`, so change them in both places.

## What the three words mean

| Word | Meaning | Example for Neesh |
|---|---|---|
| SEO | Being found in Google and Bing | Someone searches "social network for founders" |
| AEO | Being the direct answer to a question | "How do I validate a startup idea without spending money?" |
| GEO | Being named by ChatGPT, Claude, Gemini and Perplexity | "Where can I post my startup idea and get feedback?" |

Google says AEO and GEO are still SEO: clear pages it can read, with useful and original content. The three share one base, so most work here helps all of them.

## Where to start

**To change the landing page words, open [01-landing-page-wording.md](01-landing-page-wording.md).** It has the current words, the new words and the file to edit, section by section.

| File | Use it for |
|---|---|
| [01-landing-page-wording.md](01-landing-page-wording.md) | New landing page words, ready to paste |
| [02-page-titles-and-descriptions.md](02-page-titles-and-descriptions.md) | The title and short text Google shows for each page |
| [03-questions-and-answers.md](03-questions-and-answers.md) | Short answers for the site and for AI tools |
| [04-search-words-and-questions.md](04-search-words-and-questions.md) | What people type, and which page should answer it |
| [05-ai-answers.md](05-ai-answers.md) | Who AI tools name today, and how Neesh gets named |
| [06-site-fixes.md](06-site-fixes.md) | Problems found in the site, most important first |
| [07-content-plan.md](07-content-plan.md) | What to publish, and in what order |
| [08-checklist-and-measuring.md](08-checklist-and-measuring.md) | Tick list and what to measure |
| [09-skills-and-sources.md](09-skills-and-sources.md) | Skills chosen, and every source used |
| [ready-files/](ready-files/) | Drafts of robots.txt, llms.txt, the sitemap list and page data for search engines |

## The plan

1. **Words.** Change the landing page and page titles (files 01 and 02).
2. **Fixes.** Let search engines read the home page, use one web address and remove the made-up startups (file 06, items 1 to 5).
3. **Publish.** Put the new site live. The site online today is an older version.
4. **Connect.** Add the site to Google Search Console and Bing Webmaster Tools.
5. **Answer.** Add the questions and answers, then the first guides (files 03 and 07).
6. **Be mentioned.** Get listed where AI tools already look (file 05).
7. **Measure.** Check once a month (file 08).

Steps 1 and 2 belong together. New words on the home page do little for AI tools until those tools can read the page.

## The one sentence to use everywhere

> Neesh is a social app for startups, where founders post ideas, share short pitch videos and hear from people who know the market.

Use the same sentence on the website, app stores, LinkedIn, Instagram and directories. Other products also use the name Neesh, so "the social app for startups" should follow the name wherever it first appears.

## Writing rules

- Say what Neesh is before saying anything clever.
- Only write what is true today. No invented user numbers, quotes or results.
- Use the product names the same way every time: Spark, Spotlight, Pitch, Explorer, Huddle, Signature.
- Explain a product name in plain words the first time it appears on a page.
- Use a search phrase once where it fits. Do not repeat it to please Google.
- Short sentences and no em dashes.
