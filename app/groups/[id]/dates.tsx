"use client";

import { useState, useTransition } from "react";
import { ErrorText, smallButtonClass } from "@/components/ui";
import { saveMyDaysAction, voteAction } from "@/app/groups/actions";

type Mark = "busy" | "soft";

/** Tap a day to cycle free, busy, maybe. Calendar-synced busy days show but aren't editable here. */
export function MyDays(props: { tripId: string; days: string[]; initial: Record<string, Mark>; fromCalendar: Record<string, Mark>; freeDaysOnly: boolean }) {
  const [marks, setMarks] = useState(props.initial);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const firstDow = (new Date(`${props.days[0]}T00:00:00Z`).getUTCDay() + 6) % 7;
  const fmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const cycle = (d: string) => {
    setSaved(false);
    setMarks((m) => {
      const next = { ...m };
      if (!m[d]) next[d] = "busy";
      else if (m[d] === "busy") next[d] = "soft";
      else delete next[d];
      return next;
    });
  };
  return (
    <div className="flex flex-col gap-3">
      {props.freeDaysOnly ? <p className="text-sm text-muted">You texted your free days. Saving here replaces them with these busy days.</p> : null}
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted" aria-hidden="true">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstDow }, (_, i) => (
          <li key={`p${i}`} aria-hidden="true" />
        ))}
        {props.days.map((d) => {
          const cal = props.fromCalendar[d];
          const m = marks[d] ?? cal;
          const label = m === "busy" ? "busy" : m === "soft" ? "maybe" : "free";
          const day = Number(d.slice(8));
          return (
            <li key={d}>
              <button
                type="button"
                disabled={!!cal && !marks[d]}
                onClick={() => cycle(d)}
                aria-label={`${fmt.format(new Date(`${d}T00:00:00Z`))}: ${label}${cal ? " (from your calendar)" : ""}`}
                className={`flex aspect-square w-full flex-col items-center justify-center rounded-lg border text-xs ${
                  m === "busy" ? "border-accent bg-accent-bg text-accent-text" : m === "soft" ? "border-warn bg-warn-bg" : "border-line bg-surface"
                }`}
              >
                <span className="font-semibold">{day === 1 || d === props.days[0] ? `${month.format(new Date(`${d}T00:00:00Z`))} ${day}` : day}</span>
                <span className="text-[10px]">{m === "busy" ? "Busy" : m === "soft" ? "Maybe" : ""}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">Tap once for busy, twice for maybe, again to clear. Days from a connected calendar are already filled in.</p>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          className={smallButtonClass}
          onClick={() =>
            start(async () => {
              setError(null);
              const busy = Object.keys(marks).filter((d) => marks[d] === "busy");
              const soft = Object.keys(marks).filter((d) => marks[d] === "soft");
              const r = await saveMyDaysAction(props.tripId, busy, soft).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
              if (r.ok) setSaved(true);
              else setError(r.error);
            })
          }
        >
          {pending ? "Saving..." : "Save my dates"}
        </button>
        {saved ? <span className="text-sm text-primary" role="status">Saved</span> : null}
      </div>
    </div>
  );
}

export function DateVote(props: { options: { id: string; label: string; yes: number; maybe: number; no: number; mine: "yes" | "maybe" | "no" | null }[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {props.options.map((o) => (
          <li key={o.id} className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium">{o.label}</p>
              <p className="text-muted">
                {o.yes} yes · {o.maybe} maybe · {o.no} no
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Vote on ${o.label}`}>
              {(["yes", "maybe", "no"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  disabled={pending}
                  aria-pressed={o.mine === v}
                  onClick={() =>
                    start(async () => {
                      setError(null);
                      const r = await voteAction(o.id, v).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
                      if (!r.ok) setError(r.error);
                    })
                  }
                  className={`min-h-11 rounded-xl border px-3 py-2 font-medium ${o.mine === v ? "border-primary bg-primary text-on-primary" : "border-line bg-surface"}`}
                >
                  {v === "yes" ? "Works" : v === "maybe" ? "Maybe" : "Can't"}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}
