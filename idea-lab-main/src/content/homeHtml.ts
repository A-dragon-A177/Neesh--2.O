import { FOOTER_LINE, HERO, HOW_IT_WORKS, LAST, QUESTIONS_TITLE, WHAT_IS, WHO_FOR } from "./landing";
import { HOME_QUESTIONS } from "./questions";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const title = (parts: string[]) => `${esc(parts[0])}<span class="text-link">${esc(parts[1])}</span>${esc(parts[2])}`;
const list = (items: { title: string; text: string }[], tag = "ul") =>
  `<${tag} class="mt-4 space-y-3">${items.map((i) => `<li><strong>${esc(i.title)}.</strong> ${esc(i.text)}</li>`).join("")}</${tag}>`;

const H2 = 'class="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl"';
const link = (to: string, label: string) => `<a href="${to}" class="font-semibold text-link">${label}</a>`;

/**
 * The home page as plain HTML, for search engines and AI tools that do not run code.
 * The build puts it inside #root and React replaces it when the app starts,
 * so its first screen looks like HeroSection to avoid a jump.
 */
export function homeHtml(): string {
  return `
    <div class="page-grid bg-background text-foreground">
      <main>
        <section class="relative overflow-hidden border-b border-border bg-card">
          <div class="relative mx-auto flex max-w-4xl flex-col items-center px-4 pb-16 pt-28 text-center sm:px-6 md:pb-24 md:pt-36">
            <p class="inline-flex items-center gap-2 rounded-lg border border-link/25 bg-tint px-3 py-1.5 text-xs font-bold uppercase leading-snug tracking-widest text-link">${esc(HERO.label)}</p>
            <h1 class="mt-6 text-balance text-4xl font-extrabold leading-[1.1] tracking-tight md:text-6xl">${title(HERO.title)}</h1>
            <p class="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground md:text-xl">${esc(HERO.text)}</p>
            <p class="mt-8 flex flex-wrap justify-center gap-6">${link("/onboarding/founder", "Post a Spark for Free")}${link("/sparks", "See live Sparks")}</p>
          </div>
        </section>
        <div class="mx-auto max-w-4xl space-y-12 px-4 py-16 text-base leading-relaxed sm:px-6">
          <section><h2 ${H2}>${esc(WHAT_IS.title)}</h2><p class="mt-4">${esc(WHAT_IS.text)}</p>${list(WHAT_IS.cards)}</section>
          <section><h2 ${H2}>${title(HOW_IT_WORKS.title)}</h2><h3 class="mt-4 text-lg font-extrabold">For founders</h3>${list(HOW_IT_WORKS.founder, "ol")}<h3 class="mt-6 text-lg font-extrabold">For Explorers</h3>${list(HOW_IT_WORKS.explorer, "ol")}</section>
          <section><h2 ${H2}>${title(WHO_FOR.title)}</h2>${list(WHO_FOR.people)}</section>
          <section><h2 ${H2}>${title(QUESTIONS_TITLE)}</h2>${HOME_QUESTIONS.map((f) => `<h3 class="mt-5 text-lg font-extrabold">${esc(f.q)}</h3><p class="mt-1">${esc(f.a)}</p>`).join("")}</section>
          <section><h2 ${H2}>${title(LAST.title)}</h2><p class="mt-4">${esc(LAST.text)}</p></section>
        </div>
      </main>
      <footer class="border-t border-border bg-card px-4 py-10 text-center">
        <p>${esc(FOOTER_LINE)}</p>
        <nav aria-label="Neesh" class="mt-4 flex flex-wrap justify-center gap-4">
          ${[
            ["/for-founders", "For founders"],
            ["/for-explorers", "For Explorers"],
            ["/features", "Features"],
            ["/pricing", "Pricing"],
            ["/sparks", "Sparks"],
            ["/spotlight", "Spotlights"],
            ["/pitches", "Pitches"],
            ["/explorers", "Explorers"],
            ["/explorer-faq", "Questions"],
            ["/contact", "Contact"],
          ].map(([to, label]) => link(to, label)).join("")}
        </nav>
      </footer>
    </div>`;
}
