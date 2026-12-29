import { FOOTER_LINE, HOW_IT_WORKS, QUESTIONS_TITLE, SAMPLES_NOTE, SCENES, WHAT_IS } from "./landing";
import { HOME_QUESTIONS } from "./questions";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const title = (parts: string[]) => `${esc(parts[0])}<b>${esc(parts[1])}</b>${esc(parts[2])}`;
const link = (to: string, label: string, cls = "") => `<a href="${to}"${cls && ` class="${cls}"`}>${label}</a>`;
const steps = (items: { title: string; text: string }[]) =>
  `<ol>${items.map((s, i) => `<li><i>${i + 1}</i><span><b>${esc(s.title)}</b> <span>${esc(s.text)}</span></span></li>`).join("")}</ol>`;

/**
 * The home page as plain HTML, for search engines and AI tools that do not run code.
 * The build puts it inside #root and React replaces it when the app starts,
 * so its first screen has the same words and styles as LandingStory to avoid a jump.
 */
export function homeHtml(): string {
  return `
    <div class="l3d still">
      <nav class="bar" aria-label="Main"><span style="margin-right:auto"></span>${link("/spotlight", "Spotlights", "l")}${link("/pitches", "Pitches", "l")}${link("/sparks", "Sparks", "l")}${link("#ways", "How it works", "l")}${link("/login", "Sign in", "side")}${link("/onboarding/founder", "Get started", "btn g")}</nav>
      <main>
        ${SCENES.map(
          (s, i) => `<section class="scene${i === 0 ? " first" : ""}${s.middle ? " mid" : ""}"><div class="pin"><div class="say">
          ${s.label ? `<span class="tag">${esc(s.label)}</span>` : ""}
          <h${i ? 2 : 1}>${title(s.title)}</h${i ? 2 : 1}>
          <p>${esc(s.text)}</p>${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}
          ${s.points ? `<ul class="pts">${s.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
          ${i === 0 ? `<div class="row">${link("/onboarding/founder", "Post a Spark for Free", "btn g")}${link("#ways", "See how it works", "btn w")}</div>` : ""}
        </div></div></section>`,
        ).join("")}
        <div class="after" id="ways"><div class="wrap">
          <section class="what"><h2>${title(WHAT_IS.title)}</h2><p>${esc(WHAT_IS.text)}</p></section>
          <h2>${title(HOW_IT_WORKS.title)}</h2>
          <div class="two">
            <div class="card g"><h3>For founders</h3>${steps(HOW_IT_WORKS.founder)}</div>
            <div class="card"><h3>For Explorers</h3>${steps(HOW_IT_WORKS.explorer)}</div>
          </div>
          <h2>${title(QUESTIONS_TITLE)}</h2>
          ${HOME_QUESTIONS.map((f) => `<h3 style="margin-top:28px;font-weight:700">${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("")}
          <p style="margin-top:40px">${esc(SAMPLES_NOTE)}</p>
          <footer style="padding:40px 0"><p>${esc(FOOTER_LINE)}</p>
            <nav aria-label="Neesh" style="display:flex;flex-wrap:wrap;gap:16px;margin-top:16px">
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
        </div></div>
      </main>
    </div>`;
}
