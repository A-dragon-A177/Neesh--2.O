// The words on the home page. The page sections and the text that search tools read (homeHtml.ts) both use this file.

export const HERO = {
  label: "With great ideas comes great responsibility",
  title: ["The ", "Social App", " for Startups"],
  text: "Neesh is where founders post startup ideas, share short pitch videos and hear from people who know the market. Start with a free Spark, then grow it into a Spotlight, your startup's own page.",
};

export const WHAT_IS = {
  title: "What Is Neesh?",
  text: "Neesh is a social app for startups. Founders post an idea, a problem or a question as a Spark. People who know that field, called Explorers, tell them what they think. A Spark can grow into a Spotlight, a page for the startup with its story, a pitch video and a chatbot that answers visitors.",
  cards: [
    { title: "Sparks", text: "Short posts about a startup idea, a problem or a question. Free to post.", to: "/sparks" },
    { title: "Spotlights", text: "A full page for one startup, with its story, pitch video and chatbot.", to: "/spotlight" },
    { title: "Pitches", text: "Short videos you can scroll through to discover new startups.", to: "/pitches" },
  ],
};

export const HOW_IT_WORKS = {
  title: ["How to ", "Test a Startup Idea", " on Neesh"],
  founder: [
    { title: "Post your startup idea", text: "Write a Spark in a few lines. It is free, and any Explorer can answer in the first 48 hours." },
    { title: "Get feedback from 5 Explorers", text: "When 5 different Explorers have answered and you have rated them, your Spotlight opens." },
    { title: "Show your Spotlight and pitch video", text: "Build a page for your startup, add a short pitch video and let a chatbot answer visitors." },
    { title: "Meet people who are interested", text: "See who wants to know more, reply to them, and answer what your chatbot could not." },
  ],
  explorer: [
    { title: "Discover new startups", text: "Search Sparks and Spotlights in the field you know." },
    { title: "Give founders feedback", text: "Answer Sparks in your field. Founders give Signatures for useful answers." },
    { title: "Watch startup pitches", text: "Scroll through short videos and follow the startups you like." },
    { title: "Talk to founders", text: "Join one to one talks, called Huddles, and build your public Explorer profile." },
  ],
};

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

export const LAST = {
  title: ["First start, then make it ", "beautiful", "."],
  text: "Post your startup idea today and hear what people think.",
};

export const FOOTER_LINE = "Neesh is a social app for startups. Find out if people want your idea before you build it.";
