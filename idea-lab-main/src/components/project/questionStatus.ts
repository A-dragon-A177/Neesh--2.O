/** Plain labels for the status of a chatbot question. The server sends capital letters. */
export const QUESTION_STATUS: Record<string, { label: string; tone: "grey" | "blue" | "lime" }> = {
  UNANSWERED: { label: "Needs an answer", tone: "lime" },
  PARTIALLY_ANSWERED: { label: "Partly answered", tone: "blue" },
  ANSWERED: { label: "Answered", tone: "blue" },
  MONITORING: { label: "Watching", tone: "grey" },
  RESOLVED: { label: "Done", tone: "grey" },
};

export const isAnswered = (status?: string | null) => ["ANSWERED", "RESOLVED"].includes((status || "").toUpperCase());
