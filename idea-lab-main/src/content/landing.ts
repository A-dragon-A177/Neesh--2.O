// The words on the home page. The 3D page and the text that search tools read (homeHtml.ts) both use this file.

export interface Scene {
  id: string;
  /** Icon in landing3d/sprite.ts */
  icon?: string;
  label?: string;
  /** Before, blue words, after */
  title: [string, string, string];
  text: string;
  note?: string;
  points?: string[];
  /** Words above the picture, not beside it */
  middle?: boolean;
  /** Picture for devices without 3D */
  shot?: { name: string; alt: string };
}

/** One entry per 3D scene, in scroll order. story.js has a camera view for each, so keep the order the same. */
export const SCENES: Scene[] = [
  {
    id: "top",
    icon: "grid",
    label: "With great ideas comes great responsibility",
    title: ["The ", "Social App", " for Startups"],
    text: "Founders post startup ideas, share short pitch videos and hear from people who know the market.",
    shot: { name: "feed", alt: "New startups on Neesh" },
  },
  {
    id: "spotlight",
    icon: "star",
    label: "Spotlights",
    title: ["Your Startup's ", "Own Page", ""],
    text: "A Spotlight holds your story, your pitch video and a chatbot that answers visitors.",
    middle: true,
    shot: { name: "page", alt: "A Spotlight page on Neesh" },
  },
  {
    id: "found",
    icon: "find",
    label: "Discover",
    title: ["Discover ", "New Startups", ""],
    text: "Browse startup ideas by field, ask the founder a question and follow the ones you like.",
    note: "The startups shown here are samples.",
    middle: true,
  },
  {
    id: "pitch",
    icon: "play",
    label: "Pitches",
    title: ["Short ", "Startup Pitch Videos", ""],
    text: "Say who it is for, what problem it fixes and what comes next. 30 to 60 seconds is enough.",
    points: ["People watch your pitch", "They tap \"I'm interested\"", "They open your Spotlight"],
  },
  {
    id: "leads",
    icon: "hand",
    label: "Audience",
    title: ["See Who Wants ", "Your Product", ""],
    text: "See who opened your Spotlight, what they asked and what they want. Then talk one to one in a Huddle.",
    shot: { name: "aud", alt: "The audience page on Neesh" },
  },
  {
    id: "spark",
    icon: "fire",
    label: "Sparks",
    title: ["Get ", "Feedback", " on Your Startup Idea"],
    text: "Post a Spark in a few lines, free. When 5 Explorers have answered and you have rated them, your Spotlight opens.",
  },
  {
    id: "together",
    icon: "grid",
    label: "How it fits",
    title: ["From First Idea to ", "First Customers", ""],
    text: "Everything a founder needs early on, in one app.",
    middle: true,
  },
  {
    id: "stage",
    title: ["Post Your ", "Startup Idea", " Today"],
    text: "First start, then make it beautiful.",
    middle: true,
  },
];

export const WHAT_IS = {
  title: ["What Is ", "Neesh", "?"],
  text: "Neesh is a social app for startups. Founders post an idea, a problem or a question as a Spark. People who know that field, called Explorers, tell them what they think. A Spark can grow into a Spotlight, a page for the startup with its story, a pitch video and a chatbot that answers visitors.",
};

export const HOW_IT_WORKS = {
  title: ["How to ", "Test a Startup Idea", " on Neesh"],
  founder: [
    { title: "Post your startup idea", text: "Write a Spark in a few lines. Any Explorer can answer in the first 48 hours." },
    { title: "Get feedback from 5 Explorers", text: "Rate their answers and your Spotlight opens." },
    { title: "Show your pitch video", text: "Add it to your Spotlight and share one link." },
    { title: "Meet people who are interested", text: "See who wants to know more and reply to them." },
  ],
  explorer: [
    { title: "Discover new startups", text: "Search Sparks and Spotlights in the field you know." },
    { title: "Give founders feedback", text: "They give Signatures for useful answers." },
    { title: "Watch startup pitches", text: "Follow the startups you like." },
    { title: "Talk to founders", text: "Join one to one talks, called Huddles." },
  ],
};

/** Shown on the features page. */
export const WHO_FOR = {
  title: ["Made for Founders, Builders and ", "Early Customers", ""],
  people: [
    { title: "Founders", text: "Test a startup idea and find early interest before you spend money on it." },
    { title: "Explorers", text: "Discover startups early, help founders and build a name for good advice." },
    { title: "Product managers", text: "Ask about one feature and see if people want it." },
    { title: "Developers", text: "Check that the problem is real before you write code." },
    { title: "Marketers", text: "Try a message on people who know the field." },
    { title: "Students and teachers", text: "Show a student startup or project and get honest answers." },
    { title: "Creators", text: "Pitch a new product to people who like new things." },
  ],
};

export const QUESTIONS_TITLE = ["Questions ", "Founders", " Ask"];

export const SAMPLES_NOTE = "The startups, people and numbers in the pictures are samples.";

export const FOOTER_LINE = "Neesh is a social app for startups. Find out if people want your idea before you build it.";
