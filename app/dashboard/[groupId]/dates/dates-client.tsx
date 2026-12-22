"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { ErrorText, inputClass, labelClass, smallButtonClass, smallSecondaryButtonClass } from "@/components/ui";
import {
  decideSuggestionAction,
  lockDatesAction,
  refreshCalendarsAction,
  sendVoteAction,
  setWindowAction,
  suggestAction,
  type QuestionsResult,
} from "@/app/dashboard/[groupId]/actions";

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<QuestionsResult>) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (!r.ok) setError(r.error);
    });
  return { error, pending, run };
}

const noopSubscribe = () => () => {};

export function WindowForm(props: { groupId: string; initial: { windowStart: string; windowEnd: string; nights: number; minPeople: number | null } | null }) {
  const [w, setW] = useState({
    windowStart: props.initial?.windowStart ?? "",
    windowEnd: props.initial?.windowEnd ?? "",
    nights: String(props.initial?.nights ?? 2),
    minPeople: props.initial?.minPeople ? String(props.initial.minPeople) : "",
  });
  const { error, pending, run } = useAction();
  // Marks the form interactive, so tests don't type into it before it hydrates.
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return (
    <form
      className="flex flex-col gap-3"
      data-ready={ready ? "" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setWindowAction(props.groupId, { windowStart: w.windowStart, windowEnd: w.windowEnd, nights: Number(w.nights), minPeople: w.minPeople ? Number(w.minPeople) : null }));
      }}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className={labelClass}>
          Earliest start
          <input type="date" required className={`${inputClass} mt-1`} value={w.windowStart} onChange={(e) => setW({ ...w, windowStart: e.target.value })} />
        </label>
        <label className={labelClass}>
          Latest end
          <input type="date" required className={`${inputClass} mt-1`} value={w.windowEnd} onChange={(e) => setW({ ...w, windowEnd: e.target.value })} />
        </label>
        <label className={labelClass}>
          Nights
          <input type="number" min={1} max={21} required className={`${inputClass} mt-1`} value={w.nights} onChange={(e) => setW({ ...w, nights: e.target.value })} />
        </label>
        <label className={labelClass}>
          At least (people)
          <input type="number" min={1} max={200} className={`${inputClass} mt-1`} value={w.minPeople} placeholder="Any" onChange={(e) => setW({ ...w, minPeople: e.target.value })} />
        </label>
      </div>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <button type="submit" disabled={pending} className={`${smallButtonClass} self-start`}>
        {pending ? "Saving..." : props.initial ? "Update window" : "Find dates in this window"}
      </button>
    </form>
  );
}

export function SendVote(props: { groupId: string; windows: { start: string; end: string; label: string }[]; voting: boolean }) {
  const [picked, setPicked] = useState(() => props.windows.map((w) => w.start));
  const { error, pending, run } = useAction();
  if (!props.windows.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">Options to send</legend>
        {props.windows.map((w) => (
          <label key={w.start} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-[var(--primary)]"
              checked={picked.includes(w.start)}
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, w.start] : p.filter((x) => x !== w.start)))}
            />
            {w.label}
          </label>
        ))}
      </fieldset>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <button
        type="button"
        disabled={pending || !picked.length}
        className={`${smallButtonClass} self-start`}
        onClick={() => run(() => sendVoteAction(props.groupId, props.windows.filter((w) => picked.includes(w.start)).map(({ start, end }) => ({ start, end }))))}
      >
        {pending ? "Sending..." : props.voting ? "Replace the vote with these" : "Send to a vote"}
      </button>
    </div>
  );
}

export function LockButton(props: { groupId: string; start: string; end: string; label: string; primary?: boolean }) {
  const { error, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        className={props.primary ? smallButtonClass : smallSecondaryButtonClass}
        aria-label={`Lock ${props.label}`}
        onClick={() => {
          if (window.confirm(`Lock ${props.label} as the trip's dates?`)) run(() => lockDatesAction(props.groupId, { start: props.start, end: props.end }));
        }}
      >
        {pending ? "Locking..." : "Lock these dates"}
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function RefreshCalendars({ groupId }: { groupId: string }) {
  const { error, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-1">
      <button type="button" disabled={pending} className={smallSecondaryButtonClass} onClick={() => run(() => refreshCalendarsAction(groupId))}>
        {pending ? "Refreshing..." : "Refresh calendars"}
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function Suggestions(props: { groupId: string; items: { id: string; kind: string; title: string; reason: string; status: string }[] }) {
  const { error, pending, run } = useAction();
  const kindLabel: Record<string, string> = { destination: "Where", activity: "Do", dates: "When" };
  return (
    <div className="flex flex-col gap-3">
      {props.items.length ? (
        <ul className="flex flex-col divide-y divide-line">
          {props.items.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 py-3 text-sm">
              <div>
                <p className="font-medium">
                  <span className="mr-2 text-xs font-semibold uppercase tracking-wide text-accent-text">{kindLabel[s.kind] ?? s.kind}</span>
                  {s.title}
                </p>
                <p className="text-muted">{s.reason}</p>
              </div>
              {s.status === "accepted" ? (
                <p className="text-xs font-medium text-primary">Accepted</p>
              ) : (
                <div className="flex gap-2">
                  <button type="button" disabled={pending} className={smallButtonClass} onClick={() => run(() => decideSuggestionAction(s.id, true))} aria-label={`Accept ${s.title}`}>
                    Accept
                  </button>
                  <button type="button" disabled={pending} className={smallSecondaryButtonClass} onClick={() => run(() => decideSuggestionAction(s.id, false))} aria-label={`Dismiss ${s.title}`}>
                    Dismiss
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <button type="button" disabled={pending} className={`${smallSecondaryButtonClass} self-start`} onClick={() => run(() => suggestAction(props.groupId))}>
        {pending ? "Thinking..." : props.items.length ? "New suggestions" : "Suggest ideas"}
      </button>
    </div>
  );
}
