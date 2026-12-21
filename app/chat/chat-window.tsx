"use client";

import { useRef, useState, useTransition } from "react";
import { CopyField } from "@/components/copy-field";
import { ButtonLink, ErrorText, Muted, buttonClass, inputClass } from "@/components/ui";
import type { Attachment } from "@/lib/agent/tools";
import { sendChatMessage } from "./actions";

type Line = { id: number; from: "me" | "agent"; text: string; attachments: Attachment[] };

/** Messages live only in this page's memory; nothing the person types is stored. */
export function ChatWindow({ appName, groupId }: { appName: string; groupId: string | null }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const nextId = useRef(0);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || pending) return;
    setError(null);
    setText("");
    setLines((l) => [...l, { id: nextId.current++, from: "me", text: message, attachments: [] }]);
    startTransition(async () => {
      const result = await sendChatMessage(message, groupId);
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
              className={`whitespace-pre-wrap rounded-2xl px-4 py-2 ${line.from === "me" ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-zinc-100 dark:bg-zinc-800"}`}
            >
              {line.text}
            </p>
            {line.attachments.map((a, i) => (
              <div key={i} className="mt-2">
                {a.kind === "link" ? <ButtonLink href={a.href}>{a.label}</ButtonLink> : <CopyField value={a.text} label={a.label} />}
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
      <form onSubmit={send} className="flex gap-2">
        <label className="sr-only" htmlFor="chat-input">
          Message
        </label>
        <input
          id="chat-input"
          className={`${inputClass} flex-1`}
          value={text}
          maxLength={4000}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          placeholder="Message"
        />
        <button type="submit" className={buttonClass} disabled={pending || !text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
