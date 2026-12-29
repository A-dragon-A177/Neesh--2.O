# Landing page wording

Each section shows the words on the page now, the words to use and why. All files are in `src/components/sections/`.

**What changes most:** the page now talks mainly about Sparks. The new words say what Neesh is first, then give Spotlights, pitch videos and Explorers equal space.

## 1. Top of the page

File: `HeroSection.tsx`

| Part | Now | Use this |
|---|---|---|
| Small label | The social app for startups | With great ideas comes great responsibility |
| Main heading | With Great Ideas Comes Great Responsibility | **The Social App for Startups** |
| Text | Post your idea. Hear from people who know the market. Show a short pitch and meet your first customers. | Neesh is where founders post startup ideas, share short pitch videos and hear from people who know the market. Start with a free Spark, then grow it into a Spotlight, your startup's own page. |
| Main button | Post a Spark for Free | Post a Spark for Free (keep) |
| Second button | See live Sparks | Explore Startups |

Blue words in the heading: **Social App**.

**Why:** the main heading is the strongest signal of what a page is about. The current one is memorable but never says "startup" or "app". This swap keeps your line on the page and lets the heading say what Neesh is.

**Other headings that also work**

- A Social Network for Founders and Early Customers
- Share Your Startup. Meet the People Who Want It.
- Post Your Startup Idea. Hear From People Who Know the Market.

If you want to keep the current heading, keep the small label as it is and use the new text below it. That is the smallest useful change.

If the second button changes to "Explore Startups", link it to `/spotlight`. Keep "See live Sparks" and `/sparks` until there are enough Spotlights to look at.

## 2. New section: What is Neesh?

Add this right after the top section. It is the passage an AI tool is most likely to quote, so it must make sense alone.

**Label:** What it is

**Heading:** What Is Neesh?

**Text:**

> Neesh is a social app for startups. Founders post an idea, a problem or a question as a Spark. People who know that field, called Explorers, tell them what they think. A Spark can grow into a Spotlight, a page for the startup with its story, a pitch video and a chatbot that answers visitors.

**Three cards:**

| Title | Text |
|---|---|
| Sparks | Short posts about a startup idea, a problem or a question. Free to post. |
| Spotlights | A full page for one startup, with its story, pitch video and chatbot. |
| Pitches | Short videos you can scroll through to discover new startups. |

## 3. New on Neesh

File: `LiveSparksSection.tsx`

| Part | Now | Use this |
|---|---|---|
| Heading | New on Neesh | New Startup Ideas on Neesh |
| Button | All Sparks | See All Sparks |

This section hides itself when there are no Sparks. Keep that.

## 4. How it works

File: `HowItWorksV19Section.tsx`

| Part | Now | Use this |
|---|---|---|
| Heading | From a Spark to your first leads | How to Test a Startup Idea on Neesh |

**For founders**

| Step | Now | Use this |
|---|---|---|
| 1 | Post your Spark: Share an idea, a problem or a question in a few lines. It is free. | **Post your startup idea.** Write a Spark in a few lines. It is free, and any Explorer can answer in the first 48 hours. |
| 2 | Hear from 5 Explorers: When 5 different Explorers have answered and you have rated them, your Spotlight opens. | **Get feedback from 5 Explorers.** When 5 different Explorers have answered and you have rated them, your Spotlight opens. |
| 3 | Show your Spotlight and pitch: Make your own page, add a chatbot that answers questions, and upload a short pitch video. | **Show your Spotlight and pitch video.** Build a page for your startup, add a short pitch video and let a chatbot answer visitors. |
| 4 | Meet your first leads: See who is interested, reply to them, and answer the questions your chatbot could not. | **Meet people who are interested.** See who wants to know more, reply to them, and answer what your chatbot could not. |

**For Explorers**

| Step | Now | Use this |
|---|---|---|
| 1 | Find startups: Search Sparks and Spotlights in the field you know. | **Discover new startups.** Search Sparks and Spotlights in the field you know. |
| 2 | Say what you think: Answer Sparks in your field. Founders give Signatures for useful answers. | **Give founders feedback.** Answer Sparks in your field. Founders give Signatures for useful answers. |
| 3 | Watch pitches: Watch short pitch videos and follow the startups you like. | **Watch startup pitches.** Scroll through short videos and follow the startups you like. |
| 4 | Join Huddles: Talk to founders one to one and build your public Explorer profile. | **Talk to founders.** Join one to one talks, called Huddles, and build your public Explorer profile. |

**Note for the build:** only one of the two lists is on the page at a time. Keep both in the page code and hide one, so search engines can read both.

## 5. Who it is for

File: `SocialProofSection.tsx`

| Part | Now | Use this |
|---|---|---|
| Heading | Made for people who build things | Made for Founders and the People Who Back Good Ideas |

"Back" here means support. If you think it sounds like investing, use **Made for Founders, Builders and Early Customers**.

| Card | Now | Use this |
|---|---|---|
| Founders | Test an idea and find early leads before you spend money on it. | Test a startup idea and find early interest before you spend money on it. |
| Product managers | Ask about one feature and see if people want it. | Keep |
| Developers | Check that the problem is real before you write code. | Keep |
| Marketers | Try a message on people who know the field. | Keep |
| Students and teachers | Show a project and get honest answers. | Show a student startup or project and get honest answers. |
| Creators | Pitch a new product to people who like new things. | Keep |

**Add one card, Explorers:** Discover startups early, help founders and build a name for good advice.

## 6. New section: Questions

Add this before the last section. Use five questions from [03-questions-and-answers.md](03-questions-and-answers.md):

1. What is Neesh?
2. How do I get feedback on a startup idea?
3. Is Neesh free?
4. What is the difference between a Spark and a Spotlight?
5. Can someone copy my idea?

**Label:** Questions

**Heading:** Questions Founders Ask

Link to the full list at `/explorer-faq`.

## 7. Last section

File: `FinalCTASection.tsx`

| Part | Now | Use this |
|---|---|---|
| Heading | First start, then make it beautiful. | Keep |
| Text | None | Post your startup idea today and hear what people think. |
| Button | Post Your First Spark | Keep |

Keep the ten languages. They are yours alone, and each is already marked with its language in the code. They do not make the page rank in those languages. That needs full pages in each language.

## 8. Footer

File: `FooterSection.tsx`

| Part | Now | Use this |
|---|---|---|
| Line under the logo | Find out if people want your idea before you build it. | Neesh is a social app for startups. Find out if people want your idea before you build it. |
| Links under Explore | Sparks, Pitches, Search, Questions | Add **Spotlights** (`/spotlight`) and **Explorers** (`/explorers`) |

## 9. One line to correct elsewhere

File: `src/pages/ForFounders.tsx`

| Now | Use this |
|---|---|
| People who know your field answer in the first 48 hours for free. | People who know your field can answer for free in the first 48 hours. |

The current line promises that answers will come. The new line says what is allowed.

## What not to write yet

| Claim | What you need first |
|---|---|
| "Trusted by founders" or any user number | A real count from the database |
| "The best" or "number one" startup app | An outside source that says so |
| "Get your first customers" as a promise | A founder who did, and who agrees to be named |
| "Get funding" or "Meet investors" | A feature that does this |
| "Download on the App Store" | The app must be live in the store |
