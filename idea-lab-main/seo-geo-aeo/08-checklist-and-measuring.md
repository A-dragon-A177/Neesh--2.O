# Checklist and measuring

## Before the new site goes live

**Words**
- [x] Landing page words changed (file 01)
- [x] Titles and descriptions changed on every public page (file 02)
- [x] Questions added to the home page (file 03)
- [ ] One official name chosen: Neesh AI or Neesh
- [ ] The Spotlight rule is the same on the questions and pricing pages

**Site**
- [x] Home page words can be read without running code
- [ ] One main web address, with the other sending people to it
- [x] Made-up startups removed from `api/ideas-ssr.js`
- [x] New `robots.txt` in place
- [ ] New pages added to the sitemap (file 06, item 6)
- [ ] Private pages marked noindex
- [ ] A shared Spark or Spotlight link shows its own title

## On the day it goes live

- [ ] Open `/robots.txt` and `/sitemap.xml` and check that both look right
- [ ] Add the site to Google Search Console and submit the sitemap
- [ ] In Search Console, check that the site is included in Google's AI features
- [ ] Add the site to Bing Webmaster Tools and submit the sitemap
- [ ] Ask Google to index the home page, `/for-founders` and `/for-explorers`
- [ ] Test one page in Google's Rich Results Test
- [ ] Share one Spotlight link and one Spark link on WhatsApp and look at the previews

To see what a tool that does not run code can read:

```powershell
curl.exe -sL https://neeshglobal.com/ | Select-String "social app for startups"
```

If nothing comes back, the home page is still empty for those tools. After the change, the heading should appear outside the title and description lines too.

## What to measure

Write down the numbers on the first day. Everything after is compared with that.

| Measure | Where | How often |
|---|---|---|
| Pages Google has listed | Search Console, Pages | Weekly at first |
| Searches that show Neesh, and clicks | Search Console, Performance | Monthly |
| Showings in Google's AI answers | Search Console, Generative AI report | Monthly |
| Visits from ChatGPT, Perplexity, Claude and Gemini | Your site visit reports | Monthly |
| People who searched for the name Neesh | Search Console, Performance | Monthly |
| Sparks posted by people who came from search | Your site visit reports | Monthly |

The last one matters most. Visits that never become a Spark or an answer do not help Neesh.

## Monthly AI check

Ask these in ChatGPT, Claude, Gemini and Perplexity. Use a new chat each time, and ask each question three times because answers vary.

1. Where can I post my startup idea and get feedback from real people?
2. What is the best social network for startup founders?
3. What is the best social network for startup founders in India?
4. How do I validate a startup idea without spending money?
5. Where can I share a startup pitch video?
6. What are some alternatives to Product Hunt for an early idea?
7. How do I find early adopters for my startup?
8. What is Neesh, the social app for startups?
9. Is Neesh free?
10. What is the difference between a Neesh Spark and a Spotlight?

| Date | Tool | Question | Named? | Correct? | Who else was named | Sources used |
|---|---|---|---|---|---|---|
| 29 Dec 2026 | ChatGPT | Similar to 1 | Not in the part we saw | n/a | Reddit, Indie Hackers, Product Hunt | See file 05 |
| 29 Dec 2026 | Perplexity | Similar to 1 | Not in the part we saw | n/a | Indie Hackers, Reddit, Hacker News | See file 05 |

If a tool says something wrong about Neesh, find the page that should state that fact and make it clearer.

## What to expect

No one can promise a position in Google or a mention by an AI tool. New sites usually take time to be listed and trusted. Look at the direction over several months, not at one day.
