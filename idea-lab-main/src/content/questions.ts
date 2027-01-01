export interface Question {
  q: string;
  a: string;
  /** Mentions a price. The phone apps sell nothing, so they leave it out. */
  price?: boolean;
}

/** Shown on the home page. */
export const HOME_QUESTIONS: Question[] = [
  {
    q: "What is Neesh?",
    a: "Neesh is a social app for startups. Founders post ideas, share short pitch videos and hear from people who know the market. Visitors can discover new startups, ask questions and follow the ones they like.",
  },
  {
    q: "How do I get feedback on a startup idea?",
    a: "Describe the problem in two or three sentences and ask one clear question. Share it with people who have that problem or know the market. On Neesh you do this with a free Spark. Reddit, Indie Hackers and direct calls with possible customers also work well.",
  },
  {
    q: "Is Neesh free?",
    a: "Posting a Spark and answering one are free. A Spotlight page is also free. You pay only for extras: an Invite Pass, Sprint days to show your Spotlight to more people, and chatbot credits. Nothing renews by itself.",
    price: true,
  },
  {
    q: "What is the difference between a Spark and a Spotlight?",
    a: "A Spark is a short post that tests an idea. A Spotlight is a full page that shows the startup. Most founders start with a Spark. When 5 different Explorers have answered and the founder has rated them, the Spotlight opens.",
  },
  {
    q: "Can someone copy my startup idea?",
    a: "Yes, anyone can read a public post. Share the problem, who has it and what you want to learn. Leave out private details such as code, formulas, customer names or anything you plan to patent.",
  },
];

/** The rest of the questions page. */
export const MORE_QUESTIONS: Question[] = [
  {
    q: "What is a Spark?",
    a: "A Spark is a short post about a startup idea, a problem or a question. Founders post Sparks to hear what people think. Any Explorer can answer in the first 48 hours, and posting is free.",
  },
  {
    q: "What is a Spotlight?",
    a: "A Spotlight is a page for one startup. It can hold the startup's story, a pitch video and a chatbot that answers visitors. It opens after 5 different Explorers have answered the Spark and the founder has rated them.",
  },
  {
    q: "What happens if fewer than 5 people answer my Spark?",
    a: "After 48 hours you can invite Explorers yourself with an Invite Pass. It costs $1 for 24 hours and 10 invites. Paying for a pass does not promise that people will answer.",
    price: true,
  },
  {
    q: "How much do the extras cost?",
    a: "An Invite Pass costs $1 for 24 hours and 10 invites. A Sprint costs $1 a day. Chatbot credits start at $2 for 200, and one credit answers one question.",
    price: true,
  },
  {
    q: "How long should a startup pitch video be?",
    a: "Neesh recommends 30 to 60 seconds. Say who the product is for, what problem it fixes and what you want the viewer to do next.",
  },
  {
    q: "What does the chatbot do?",
    a: "The chatbot answers visitors' questions from your Spotlight page and the documents you add. You can see the questions people ask and answer the ones it could not.",
  },
  {
    q: "Do I need an account to look around?",
    a: "No. You can read Sparks without an account. You need one to post, answer or follow.",
  },
  {
    q: "What is an Explorer?",
    a: "An Explorer is someone who knows a field and tells founders what they think of an idea. Explorers answer Sparks, watch pitches and build a public profile that shows their work.",
  },
  { q: "What is a Signature?", a: "A Signature is a founder's thank you for an answer that helped. Signatures count towards an Explorer's grade." },
  { q: "What is a Huddle?", a: "A Huddle is a private one to one talk between a founder and an Explorer. Founders use it to go deeper than a public answer allows." },
  { q: "How do I move up a grade?", a: "Collect Signatures, finish Huddles, keep a good rating and stay active. An admin checks each step up." },
];
