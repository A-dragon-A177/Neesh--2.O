import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@/test/test-utils";
import apiClient from "@/lib/api";
import { ChatbotQuestions } from "../ChatbotQuestions";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const now = new Date().toISOString();
const row = (id: string, extra: object) => ({ id, question: `Question ${id}`, answer: null, status: "NOT_ANSWERED", founderAnswer: null, timesAsked: 1, lastAskedAt: now, ...extra });
const get = vi.mocked(apiClient.get);
const post = vi.mocked(apiClient.post);

describe("ChatbotQuestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue({
      questions: [row("a", { status: "ANSWERED", answer: "Rs 120 a box", timesAsked: 3 }), row("b", {}), row("c", { status: "BUSY" })],
      totalAsked: 5,
      answered: 1,
      notAnswered: 2,
    });
  });

  it("shows answered and unanswered questions, and filters them", async () => {
    render(<ChatbotQuestions projectId="p1" />);
    expect(await screen.findByText("Rs 120 a box")).toBeInTheDocument();
    expect(screen.getByText("Asked 3 times")).toBeInTheDocument();
    expect(screen.getByText(/do not cover this yet/)).toBeInTheDocument();
    expect(screen.getByText(/AI was busy/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Not answered (2)" }));
    expect(screen.queryByText("Question a")).not.toBeInTheDocument();
    expect(screen.getByText("Question b")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Answered (1)" }));
    expect(screen.getByText("Question a")).toBeInTheDocument();
    expect(screen.queryByText("Question b")).not.toBeInTheDocument();
  });

  it("teaches the chatbot an answer", async () => {
    post.mockResolvedValue({ ready: true });
    render(<ChatbotQuestions projectId="p1" />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Teach my chatbot" }))[0]);
    expect(screen.getByRole("button", { name: "Save answer" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: " Yes, we do. " } });
    fireEvent.click(screen.getByRole("button", { name: "Save answer" }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(post).toHaveBeenCalledWith("/api/projects/p1/chatbot-questions/b/answer", { answer: "Yes, we do." });
  });

  it("explains an empty list and a failed load", async () => {
    get.mockResolvedValueOnce({ questions: [] });
    const { unmount } = render(<ChatbotQuestions projectId="p1" />);
    expect(await screen.findByText("No chatbot questions yet")).toBeInTheDocument();
    unmount();
    get.mockRejectedValueOnce(new Error("offline"));
    render(<ChatbotQuestions projectId="p1" />);
    expect(await screen.findByText("Could not load the questions")).toBeInTheDocument();
  });
});
