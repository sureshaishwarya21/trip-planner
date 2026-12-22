"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CopyField } from "@/components/copy-field";
import { ErrorText, Muted, buttonClass, inputClass } from "@/components/ui";
import type { Attachment } from "@/lib/agent/tools";
import { sendChatMessage } from "./actions";
import { sendGuestMessage } from "@/app/try/actions";

// Long enough for a pasted booking confirmation; matches the server's cap.
const MAX_CHARS = 20_000;
// The shared button stretches to full width; here it sits beside the input.
const compactButton = `${buttonClass.replace("w-full", "")} shrink-0`;

/** Grows the text area with its content, up to its max height, then it scrolls. */
function grow(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

type Line = { id: number; from: "me" | "agent"; text: string; attachments: Attachment[] };

/** A guest's visible conversation, kept only in this browser tab so it can follow them through sign-in. */
const TRANSCRIPT_KEY = "qg_transcript";
const GUEST_SIGN_IN_HREF = "/sign-in?next=%2Ftry%2Fclaim";

/**
 * Messages live only in this page's memory (and, for a guest, this tab's
 * session storage); nothing the person types is stored on the server.
 * Guests talk to the guest planner; `carried` shows a guest conversation
 * that just moved into the account.
 */
export function ChatWindow({ appName, groupId, guest = false, carried = false }: { appName: string; groupId: string | null; guest?: boolean; carried?: boolean }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [canSave, setCanSave] = useState(false);
  const [website, setWebsite] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const nextId = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!guest && !carried) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(TRANSCRIPT_KEY) ?? "[]") as Line[];
      if (Array.isArray(saved) && saved.length) {
        nextId.current = saved.length;
        // Restoring a saved transcript on mount; it can't be read during render.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLines(saved.map((l, i) => ({ ...l, id: i })));
        if (guest) setCanSave(true);
      }
      if (carried) sessionStorage.removeItem(TRANSCRIPT_KEY);
    } catch {
      // Storage off or unreadable: start fresh.
    }
  }, [guest, carried]);

  useEffect(() => {
    if (!guest) return;
    try {
      sessionStorage.setItem(TRANSCRIPT_KEY, JSON.stringify(lines.slice(-60)));
    } catch {
      // Storage full or off: the chat still works, it just won't carry over.
    }
  }, [guest, lines]);

  // QA #9: keep the newest message and the input in view.
  useEffect(() => {
    if (lines.length) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [lines.length, pending]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || pending) return;
    setError(null);
    setText("");
    if (inputRef.current) inputRef.current.style.height = "";
    setLines((l) => [...l, { id: nextId.current++, from: "me", text: message, attachments: [] }]);
    startTransition(async () => {
      // QA #14: a dropped connection shows an error here instead of replacing the page.
      const offline = { ok: false as const, error: "Couldn't reach the server. Check your connection and send it again." };
      const result = guest
        ? await sendGuestMessage(message, { website, elapsedMs: Math.round(performance.now()) }).catch(() => offline)
        : await sendChatMessage(message, groupId).catch(() => offline);
      if (result.ok && "canSave" in result) setCanSave(result.canSave === true);
      if (!result.ok) setText((t) => t || message);
      if (result.ok) {
        setLines((l) => [...l, { id: nextId.current++, from: "agent", text: result.reply.text, attachments: result.reply.attachments }]);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{guest ? `Plan a trip with ${appName}` : `Chat with ${appName}`}</h1>
      {lines.length === 0 ? (
        guest ? (
          <Muted>Tell {appName} what you have in mind, like where, when and who&apos;s coming. No account needed, and nothing is sent to anyone.</Muted>
        ) : (
          <Muted>Say hi to start. To plan a new trip, tell {appName} what you have in mind.</Muted>
        )
      ) : null}
      <ol aria-label="Conversation" className="flex flex-col gap-3">
        {lines.map((line) => (
          <li key={line.id} className={line.from === "me" ? "self-end max-w-[85%]" : "self-start max-w-[85%]"}>
            <p
              aria-label={line.from === "me" ? "You said" : `${appName} said`}
              className={`whitespace-pre-wrap rounded-2xl px-4 py-2 ${line.from === "me" ? "bg-me-bubble text-on-me-bubble" : "bg-surface-2"}`}
            >
              {line.text}
            </p>
            {line.attachments.map((a, i) => (
              <div key={i} className="mt-2">
                {a.kind === "link" ? (
                  // QA #15: an outlined card, so it doesn't read as the person's own bubble.
                  <a href={a.href} className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-primary bg-surface px-4 py-2.5 text-sm font-semibold text-primary">
                    {a.label}
                    <span aria-hidden="true">→</span>
                  </a>
                ) : a.kind === "saved" ? (
                  <p className="flex items-center gap-1.5 px-1 text-xs text-muted">
                    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 text-primary" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {a.text}
                  </p>
                ) : a.kind === "compare" ? (
                  <CompareCard title={a.title} items={a.items} voteHref={a.voteHref} />
                ) : (
                  <CopyField value={a.text} label={a.label} />
                )}
              </div>
            ))}
          </li>
        ))}
        {pending ? (
          <li className="self-start">
            <Muted>{appName} is typing...</Muted>
          </li>
        ) : null}
      </ol>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {guest && canSave ? (
        <a href={GUEST_SIGN_IN_HREF} className="self-start text-sm font-semibold text-primary underline underline-offset-4">
          Sign in to save your trip. It&apos;s free.
        </a>
      ) : null}
      <form onSubmit={send} className="flex items-end gap-2">
        {guest ? (
          // A field people never see; simple bots fill it in.
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="chat-website">Website</label>
            <input id="chat-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
        ) : null}
        <label className="sr-only" htmlFor="chat-input">
          Message
        </label>
        <textarea
          id="chat-input"
          ref={inputRef}
          rows={1}
          className={`${inputClass} min-w-0 flex-1 resize-none`}
          style={{ maxHeight: "40vh" }}
          value={text}
          maxLength={MAX_CHARS}
          autoComplete="off"
          enterKeyHint="send"
          onChange={(e) => {
            setText(e.target.value);
            grow(e.target);
          }}
          onKeyDown={(e) => {
            // Enter sends on a computer; on a phone it adds a line, and the Send button sends.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Message"
        />
        <button type="submit" className={compactButton} disabled={pending || !text.trim()}>
          Send
        </button>
      </form>
      <div ref={endRef} aria-hidden="true" />
    </div>
  );
}

/** Pasted places to stay, side by side. Only what the links say: no prices or availability. */
function CompareCard(props: { title: string; items: { label: string; site: string; href: string }[]; voteHref?: string }) {
  return (
    <section aria-label={props.title} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3">
      <p className="text-sm font-semibold">{props.title}</p>
      <ul className="grid grid-cols-2 gap-2">
        {props.items.map((i) => (
          <li key={i.href} className="flex flex-col gap-1 rounded-xl bg-surface-2 p-3 text-sm">
            <span className="font-semibold">{i.label}</span>
            <span className="text-muted">{i.site}</span>
            <a href={i.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-4">
              Open listing
            </a>
          </li>
        ))}
      </ul>
      {props.voteHref ? (
        <a href={props.voteHref} className="text-sm font-semibold text-primary underline underline-offset-4">
          Vote on a place
        </a>
      ) : null}
    </section>
  );
}
