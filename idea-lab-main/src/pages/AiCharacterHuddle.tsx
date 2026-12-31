import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import Navbar from "@/components/Navbar";
import { ChatBubble, ChatInput, ChatRoom } from "@/components/chat/ChatParts";
import { CharacterAvatar } from "@/components/aiCharacters/CharacterAvatar";
import { Notice, Tag } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { useSeo } from "@/components/SeoHead";
import { findCharacter, type AiCharacter } from "@/content/aiCharacters";
import { askCharacter, firstMessage, fixedReply, getReply, newMemory, openingChips, type ChatMemory } from "@/lib/aiCharacterChat";

interface Line {
  mine: boolean;
  text: string;
  at: number;
  /** The AI was busy, so this came from the prepared lessons. */
  prepared?: boolean;
}
interface Saved {
  lines: Line[];
  memory: ChatMemory;
  chips: string[];
}

const start = (c: AiCharacter): Saved => ({
  lines: [{ mine: false, text: firstMessage(c), at: Date.now() }],
  memory: newMemory(),
  chips: openingChips(c),
});

function load(c: AiCharacter): Saved {
  try {
    const saved = JSON.parse(sessionStorage.getItem(`ai-huddle-4-${c.slug}`) || "null") as Saved | null;
    if (saved?.lines?.length && saved.memory && Array.isArray(saved.chips)) return saved;
  } catch {
    /* A broken save starts a new chat. */
  }
  return start(c);
}

function Room({ c }: { c: AiCharacter }) {
  const [chat, setChat] = useState<Saved>(() => load(c));
  const [body, setBody] = useState("");
  const [typing, setTyping] = useState(false);
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    // Keep a half-finished turn out of the save, so a reload never shows a question with no answer.
    if (typing) return;
    try {
      sessionStorage.setItem(`ai-huddle-4-${c.slug}`, JSON.stringify(chat));
    } catch {
      /* Private windows may refuse storage. The chat still works. */
    }
  }, [chat, typing, c.slug]);

  const send = async (text: string) => {
    if (typing || !text.trim()) return;
    const mine: Line = { mine: true, text: text.trim(), at: Date.now() };
    const lines = [...chat.lines, mine];
    setBody("");
    setTyping(true);
    setChat((s) => ({ ...s, chips: [], lines }));

    const control = new AbortController();
    request.current = control;
    const fixed = fixedReply(c, text);
    const real = fixed ?? (await askCharacter(c.slug, lines, control.signal));
    if (control.signal.aborted) return;
    const prepared = real ? null : getReply(c, chat.memory, text);
    setChat({
      memory: prepared?.memory ?? chat.memory,
      chips: prepared?.chips ?? [],
      lines: [...lines, { mine: false, text: real ?? prepared!.text, at: Date.now(), prepared: !real }],
    });
    setTyping(false);
  };

  return (
    <>
      <header className="hero-card flex items-center gap-4 rounded-3xl border border-border p-4 sm:p-6">
        <CharacterAvatar name={c.name} className="h-14 w-14 text-xl" />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-extrabold leading-snug tracking-tight">{c.name}</h1>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Tag tone="solid">AI character</Tag>
            <Tag tone="lime">Free</Tag>
          </div>
        </div>
      </header>

      <ChatRoom
        title="Huddle"
        listClassName="max-h-[34dvh] min-h-48 sm:max-h-[50dvh]"
        aside={
          <Button variant="outline" size="sm" disabled={typing} onClick={() => setChat(start(c))}>
            <RotateCcw aria-hidden="true" /> Start again
          </Button>
        }
        count={chat.lines.length * 2 + (typing ? 1 : 0)}
        footer={
          <>
            {chat.chips.length > 0 && (
              <div role="group" aria-label="Quick replies" className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
                {chat.chips.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => send(t)}
                    className="min-h-11 shrink-0 rounded-lg border border-link/25 bg-tint px-3.5 text-left text-sm font-bold text-link transition-colors hover:border-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
            <ChatInput
              value={body}
              onChange={setBody}
              sending={typing}
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                send(body);
              }}
            />
          </>
        }
      >
        {chat.lines.map((l, i) => (
          <ChatBubble
            key={i}
            mine={l.mine}
            name={l.mine ? "You" : c.name}
            time={`${l.mine ? "" : l.prepared ? "AI character, prepared reply, " : "AI character, "}${new Date(l.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`}
          >
            {l.text}
          </ChatBubble>
        ))}
        {typing && <p className="self-start rounded-3xl rounded-bl-lg bg-card px-4 py-3 text-base text-muted-foreground">Thinking</p>}
      </ChatRoom>

      <p className="text-center text-[13px] leading-relaxed text-muted-foreground">
        Test version. Your messages go to an outside AI service to write the replies, so do not share private details. AI can be wrong,
        so check what matters. The chat is saved only in this browser tab. No medical, legal, tax or investment advice.
      </p>
    </>
  );
}

export default function AiCharacterHuddle() {
  const { slug } = useParams<{ slug: string }>();
  const c = findCharacter(slug);
  useSeo({ title: `Huddle with ${c?.name ?? "an AI character"} | Neesh AI`, description: "A free Huddle with an AI character made by Neesh.", path: `/explorers/ai/${slug}/huddle`, noindex: true });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 pb-16 pt-2">
        {c ? <Room key={c.slug} c={c} /> : <Notice title="This AI character does not exist" text="Go back and choose another one." />}
      </main>
    </div>
  );
}
