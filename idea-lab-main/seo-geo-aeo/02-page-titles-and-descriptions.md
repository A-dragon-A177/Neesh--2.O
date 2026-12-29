# Page titles and descriptions

The title is the blue line in Google. The description is the grey text below it. Google may rewrite either one.

Google sets no maximum length but cuts long ones to fit the screen. Here titles stay within 60 characters and descriptions within 155.

## Public pages

| Page | Title | Description |
|---|---|---|
| `/` | Neesh AI: The Social App for Startups | Neesh is a social app for startups. Post an idea, share a short pitch video and hear from people who know the market. Posting is free. |
| `/for-founders` | Test Your Startup Idea With Real People \| Neesh AI | Post your startup idea for free, hear from people who know the market, then open a page for your startup with a pitch video. |
| `/for-explorers` | Discover Startups and Help Founders \| Neesh AI | Read new startup ideas in the field you know, tell founders what you think and build a public profile for good advice. |
| `/features` | Sparks, Spotlights, Pitches and Huddles \| Neesh AI | See what you can do on Neesh: post startup ideas, build a startup page, share a pitch video, add a chatbot and talk to people one to one. |
| `/pricing` | Pricing: Free to Post, Pay for Extras \| Neesh AI | Posting a Spark is free. See the prices for the Invite Pass, Sprints and chatbot credits. Nothing renews by itself. |
| `/sparks` | New Startup Ideas and Problems \| Neesh AI | Read new startup ideas and problems in the founder's own words, and tell them what you think. |
| `/spotlight` | Discover New Startups \| Neesh AI | Browse pages made by startup founders. Read the story, watch the pitch and ask questions. |
| `/pitches` | Short Startup Pitch Videos \| Neesh AI | Watch short pitch videos from startup founders, ask questions and follow the startups you like. |
| `/explorers` | Find People Who Know Your Market \| Neesh AI | Find people who know your field, see their work and invite them to give feedback on your startup idea. |
| `/explorer-faq` | Questions About Neesh, Answered \| Neesh AI | What is a Spark? How does a Spotlight open? What does Neesh cost? Short answers to the things people ask most. |
| `/spotlight-info` | Make a Page for Your Startup \| Neesh AI | A Spotlight is a page for your startup with its story, a pitch video and a chatbot that answers visitors. |
| `/contact` | Contact Neesh AI | Ask a question, report a problem or tell us what would make Neesh better. |

## Pages made from member content

| Page | Title | Description |
|---|---|---|
| `/spark/:id` | {Spark title} \| Neesh AI | First 150 characters of the Spark |
| `/spotlight/:id` | {Startup name}: {one-line summary} \| Neesh AI | First 150 characters of the startup's story |
| `/explorer/:username` | {Name}, {field} Explorer \| Neesh AI | {Name} gives feedback to startups in {field}. See their answers and Signatures. |
| `/domain/:slug` | {Field} Startups and Ideas \| Neesh AI | New {field} startup ideas and pages on Neesh. Read them and tell the founders what you think. |

Cut long text at the end of a word. If a field is empty, leave it out and do not fill it with general text.

## Pages to keep out of search

Add `<meta name="robots" content="noindex">` to these:

`/login`, `/signup`, `/search`, `/following`, `/unsubscribe`, `/dashboard`, `/onboarding`, `/profile`, `/project`, `/sprint`, `/huddles`, `/cases`, `/admin`

Also use it on any Spark, Spotlight or field page with almost no content.

A page blocked in robots.txt cannot show its noindex tag to Google. Use noindex for pages that might get linked, such as `/login`. Use robots.txt for private areas.

## Where to change them

| Pages | File |
|---|---|
| Home | `index.html` (title, description, the `og:` and `twitter:` lines and the two data blocks) |
| Features, pricing, pitches, spotlight-info | `api/static-ssr.js` **and** the page itself. Both must have the same words. |
| All other pages | The page file in `src/pages/`. Most set only the title today. Use the `SeoHead` component, which also sets the description, sharing text and page address. |
