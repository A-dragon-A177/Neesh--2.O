# Skills and sources

## Skills

`find-skills` was already on this computer, so it did not need installing. It was used to search the skills directory on 29 December 2026.

**Chosen and used**

| Skill | For | Installs | GitHub stars |
|---|---|---|---|
| [ai-seo](https://skills.sh/coreyhaines31/marketingskills/ai-seo) | GEO and AEO | 200.8K | 69,297 |
| [seo-geo](https://skills.sh/resciencelab/opc-skills/seo-geo) | SEO and GEO together | 62.6K | 1,967 |
| [copywriting](https://skills.sh/coreyhaines31/marketingskills/copywriting) | Landing page words | 302.7K | 69,297 |

These were read from a temporary copy. **They are not installed.**

**Also good, not used here**

| Skill | For | Installs |
|---|---|---|
| [seo-audit](https://skills.sh/coreyhaines31/marketingskills/seo-audit) | Checking a site for SEO problems | 298K |
| [schema](https://skills.sh/coreyhaines31/marketingskills/schema) | Page data for search engines | 119.7K |
| [doc-coauthoring](https://skills.sh/anthropics/skills/doc-coauthoring) | Writing documents together, by Anthropic | 118.5K |

Skills made only for "answer engine optimization" had 2 to 5 installs each, so they were left out. The two GEO skills cover the same ground.

**To install the three that were used**, run each line:

```powershell
npx skills add coreyhaines31/marketingskills@ai-seo -g -y
```

```powershell
npx skills add resciencelab/opc-skills@seo-geo -g -y
```

```powershell
npx skills add coreyhaines31/marketingskills@copywriting -g -y
```

You already have a different skill called `seo-geo`. Installing the second one may replace it.

## Where the skills and Google disagree

| Skill advice | What Google says | What this folder does |
|---|---|---|
| Question data (FAQPage) raises AI visibility by 40% | Question results ended on 7 May 2026, and AI answers need no special data | Leaves the data out and keeps the questions on the page |
| Add llms.txt | Google ignores it | Includes a draft, marked as optional |
| Fill in the keywords tag | Google has long said it does not use it | Leaves it out |

Where they disagree, this folder follows Google.

## Sources

**Google**
- [Optimizing your website for generative AI features](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- [Title links](https://developers.google.com/search/docs/appearance/title-link)
- [Site names](https://developers.google.com/search/docs/appearance/site-names)
- [Discussion page data](https://developers.google.com/search/docs/appearance/structured-data/discussion-forum)
- [Documentation updates](https://developers.google.com/search/updates), for the end of question results

**OpenAI**
- [Overview of OpenAI crawlers](https://platform.openai.com/docs/bots)

**Startup sites that AI tools used as sources**
- [GrowthMentor: places to get feedback](https://www.growthmentor.com/blog/startup-idea-feedback-sites)
- [LaunchWhere: feedback sites](https://launchwhere.com/lists/startup-feedback-sites)
- [Foundinity: founder communities](https://www.foundinity.com/compare/best-founder-communities/)
- [Launchbase: where to list in India](https://launchbase.in/articles/where-to-list-and-launch-startup-india)
- [Startup Savant: online startup communities](https://startupsavant.com/online-startup-communities)
- [EVOA](https://www.evoa.co.in/)
- [Founder Circle](https://foundercircle.in/startup-community-india)

**Other products with a similar name**
- [NeeSH AI Cofounder](https://neesh-ai-cofounder.lovable.app/)
- [Neesh.AI on Village](https://village.ai/company/neeshai)
- Neesh, a community app. It appeared in search results, but its App Store page (Canada) did not open on 29 December 2026.

## What was not checked

- How many people search for each phrase
- Whether Google lists the current site, and for which searches
- Links from other sites to Neesh
- Gemini, Claude and Google's own AI answers
- Whether the `@NeeshAI` account named in the code belongs to you
- The words themselves with real visitors
