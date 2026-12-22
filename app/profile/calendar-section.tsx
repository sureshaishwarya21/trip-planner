"use client";

import { APP_NAME } from "@/lib/config";

import { useState, useTransition } from "react";
import { ErrorText, inputClass, labelClass, smallButtonClass, smallSecondaryButtonClass } from "@/components/ui";
import { anonymousAloneAction, connectIcalAction, disconnectAction, savePrivacyAction, syncNowAction, type CalResult } from "@/app/profile/calendar-actions";
import type { Privacy } from "@/lib/core/availability";

type Conn = { provider: "google" | "ical"; lastSyncedAt: string | null; lastError: string | null };

const PRIVACY: { value: Privacy; label: string; hint: string }[] = [
  { value: "name_only", label: "My name only", hint: "Organizers see you're busy, not why." },
  { value: "name_reason", label: "My name and a reason", hint: "Organizers see a one-word reason like work or travel." },
  { value: "anonymous", label: "Neither", hint: "You count in the totals. Nobody sees your name or reason, organizers included." },
];

export const ALONE_WARNING = "You're the only one using this setting, so organizers may be able to guess it's you. Your busy days still count toward picking dates.";

export function CalendarSection(props: { googleAvailable: boolean; connections: Conn[]; privacy: Privacy; smartRead: boolean; notice: string | null; anonymousAlone: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [url, setUrl] = useState("");
  const [privacy, setPrivacy] = useState(props.privacy);
  const [savedPrivacy, setSavedPrivacy] = useState(props.privacy);
  const [privacySaved, setPrivacySaved] = useState(false);
  const [smart, setSmart] = useState(false);
  // "pending": they picked Neither and would be alone; nothing is saved until they confirm.
  const [alone, setAlone] = useState<"no" | "pending" | "saved">(props.privacy === "anonymous" && props.anonymousAlone ? "saved" : "no");
  const google = props.connections.find((c) => c.provider === "google");
  const ical = props.connections.find((c) => c.provider === "ical");
  const act = (fn: () => Promise<CalResult>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (!r.ok) setError(r.error);
      else after?.();
    });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold">Calendar</h2>
        <p className="text-sm text-muted">Connect a calendar so your trips can find dates that work. Only busy or free by day is used. Event names are never saved.</p>
      </div>
      {props.notice ? <p className="rounded-xl bg-good-bg p-3 text-sm" role="status">{props.notice}</p> : null}

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Connected</h3>
        {props.connections.length ? (
          <ul className="flex flex-col gap-2 text-sm">
            {props.connections.map((c) => (
              <li key={c.provider} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 p-3">
                <div>
                  <p className="font-medium">{c.provider === "google" ? "Google Calendar" : "Calendar link"}</p>
                  <p className={c.lastError ? "text-danger" : "text-muted"}>
                    {c.lastError ?? (c.lastSyncedAt ? `Checked ${new Date(c.lastSyncedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "Not checked yet")}
                  </p>
                </div>
                <button type="button" disabled={pending} className={smallSecondaryButtonClass} onClick={() => act(() => disconnectAction(c.provider))}>
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Nothing connected yet.</p>
        )}
        {props.connections.length ? (
          <button type="button" disabled={pending} className={`${smallSecondaryButtonClass} self-start`} onClick={() => act(syncNowAction)}>
            {pending ? "Checking..." : "Check again now"}
          </button>
        ) : null}
      </div>

      {!google && props.googleAvailable ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Google Calendar</h3>
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-5 accent-[var(--primary)]" checked={smart} onChange={(e) => setSmart(e.target.checked)} />
            <span>
              Smarter read (optional). Event names are read once to sort them into busy, maybe busy, or ignore, then thrown away. Only the label is kept, like &quot;maybe busy&quot; the week before a launch.
            </span>
          </label>
          <a href={`/api/calendar/google/start?next=${encodeURIComponent("/profile")}${smart ? "&smart=1" : ""}`} className={`${smallButtonClass} self-start`}>
            Connect Google Calendar
          </a>
          <p className="text-sm text-muted">
            Google will say it hasn&apos;t verified {APP_NAME}. Tap Advanced, then Go to {APP_NAME}, to continue. Only your free and busy times are shared unless you turn on the smarter read.
          </p>
        </div>
      ) : null}
      {google && props.smartRead ? <p className="text-sm text-muted">Smarter read is on. Disconnect and reconnect to turn it off.</p> : null}

      {!ical ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => connectIcalAction(url), () => setUrl(""));
          }}
        >
          <label className={labelClass}>
            Apple, Outlook, or another calendar: paste its private link (starts with webcal:// or https://)
            <input type="url" inputMode="url" required className={`${inputClass} mt-1`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="webcal://..." />
          </label>
          <p className="text-xs text-muted">Or skip this and text your free dates, or mark busy days on the trip page.</p>
          <button type="submit" disabled={pending} className={`${smallSecondaryButtonClass} self-start`}>
            Add calendar link
          </button>
        </form>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">When you&apos;re busy, organizers see</legend>
        {PRIVACY.map((p) => (
          <label key={p.value} className="flex min-h-11 items-start gap-2 text-sm">
            <input
              type="radio"
              name="privacy"
              className="mt-0.5 size-5 accent-[var(--primary)]"
              checked={privacy === p.value}
              onChange={() => {
                setPrivacy(p.value);
                setPrivacySaved(false);
                if (p.value !== "anonymous") {
                  setAlone("no");
                  act(() => savePrivacyAction(p.value), () => {
                    setSavedPrivacy(p.value);
                    setPrivacySaved(true);
                  });
                  return;
                }
                start(async () => {
                  setError(null);
                  if (await anonymousAloneAction().catch(() => false)) setAlone("pending");
                  else act(() => savePrivacyAction("anonymous"), () => {
                    setAlone("no");
                    setSavedPrivacy("anonymous");
                    setPrivacySaved(true);
                  });
                });
              }}
            />
            <span>
              <span className="font-medium">{p.label}.</span> <span className="text-muted">{p.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {privacySaved ? (
        <p className="text-sm text-primary" role="status">
          Saved
        </p>
      ) : null}
      {alone !== "no" && privacy === "anonymous" ? (
        <div className="flex flex-col gap-2 rounded-xl bg-warn-bg p-3 text-sm" role="note">
          <p>{ALONE_WARNING}</p>
          {alone === "pending" ? (
            <div className="flex gap-2">
              <button type="button" disabled={pending} className={smallButtonClass} onClick={() => act(() => savePrivacyAction("anonymous"), () => {
                  setAlone("saved");
                  setSavedPrivacy("anonymous");
                  setPrivacySaved(true);
                })}>
                Use this setting
              </button>
              <button
                type="button"
                disabled={pending}
                className={smallSecondaryButtonClass}
                onClick={() => {
                  setAlone("no");
                  setPrivacy(savedPrivacy);
                }}
              >
                Keep my current setting
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}
