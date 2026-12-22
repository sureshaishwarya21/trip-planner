"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CopyField } from "@/components/copy-field";
import { ErrorText, Muted, buttonClass, inputClass } from "@/components/ui";
import type { Attachment } from "@/lib/agent/tools";
import { sendChatMessage } from "./actions";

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

/** Messages live only in this page's memory; nothing the person types is stored. */
export function ChatWindow({ appName, groupId }: { appName: string; groupId: string | null }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const nextId = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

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
      const result = await sendChatMessage(message, groupId).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Check your connection and send it again." }));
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
      <h1 className="text-xl font-semibold">Chat with {appName}</h1>
      {lines.length === 0 ? <Muted>Say hi to start. To plan a new trip, tell {appName} what you have in mind.</Muted> : null}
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
      <form onSubmit={send} className="flex items-end gap-2">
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
