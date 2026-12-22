"use client";

import { useState, useTransition } from "react";
import { ErrorText, inputClass, labelClass, smallButtonClass, smallSecondaryButtonClass } from "@/components/ui";
import { FlightForm } from "@/components/flight-form";
import { addFlightForAction, flightSettingsAction, removeFlightAction, searchFlightsAction, shareFlightsAction, type QuestionsResult } from "@/app/dashboard/[groupId]/actions";
import type { Weights } from "@/lib/flights/objective";

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<QuestionsResult>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (!r.ok) setError(r.error);
      else after?.();
    });
  return { error, pending, run };
}

const PRESETS: { label: string; w: Weights }[] = [
  { label: "Cheapest overall", w: { cost: 100, together: 0, fair: 0 } },
  { label: "Land together", w: { cost: 40, together: 100, fair: 20 } },
  { label: "Fair to everyone", w: { cost: 50, together: 20, fair: 100 } },
];

export function FlightSettingsForm(props: { groupId: string; airport: string | null; weights: Weights }) {
  const [airport, setAirport] = useState(props.airport ?? "");
  const [w, setW] = useState(props.weights);
  const { error, pending, run } = useAction();
  const save = (next: Weights) => run(() => flightSettingsAction(props.groupId, { weights: next }));
  const slider = (key: keyof Weights, label: string) => (
    <label className={labelClass}>
      <span className="flex justify-between">
        {label}
        <span className="text-muted">{w[key]}</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={w[key]}
        className="mt-2 w-full accent-[var(--primary)]"
        onChange={(e) => setW({ ...w, [key]: Number(e.target.value) })}
        onPointerUp={() => save(w)}
        onKeyUp={() => save(w)}
      />
    </label>
  );
  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => flightSettingsAction(props.groupId, { destinationAirport: airport }));
        }}
      >
        <label className={labelClass}>
          Trip airport
          <input maxLength={3} className={`${inputClass} mt-1 w-28`} value={airport} onChange={(e) => setAirport(e.target.value.toUpperCase())} placeholder="RNO" />
        </label>
        <button type="submit" disabled={pending} className={smallSecondaryButtonClass}>
          Save airport
        </button>
      </form>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Presets">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={pending}
            aria-pressed={p.w.cost === w.cost && p.w.together === w.together && p.w.fair === w.fair}
            className={`min-h-11 rounded-full border px-4 text-sm font-medium ${p.w.cost === w.cost && p.w.together === w.together && p.w.fair === w.fair ? "border-primary bg-primary text-on-primary" : "border-line bg-surface"}`}
            onClick={() => {
              setW(p.w);
              save(p.w);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {slider("cost", "Cheapest overall")}
        {slider("together", "Land together")}
        {slider("fair", "Fair to everyone")}
      </div>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function SearchFlights({ groupId, mode }: { groupId: string; mode: "fake" | "duffel" | "off" }) {
  const { error, pending, run } = useAction();
  if (mode === "off") return <p className="text-sm text-muted">Flight search is off until Duffel is approved. Add flights by hand, or ask people to add theirs on the trip page.</p>;
  return (
    <div className="flex flex-col gap-1">
      <button type="button" disabled={pending} className={`${smallButtonClass} self-start`} onClick={() => run(() => searchFlightsAction(groupId))}>
        {pending ? "Searching..." : mode === "fake" ? "Search flights (test data)" : "Search flights"}
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function ShareFlights({ groupId, shared, stale }: { groupId: string; shared: boolean; stale: boolean }) {
  const { error, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-1">
      {stale ? <p className="text-sm text-accent-text">The sliders changed since you shared. Share again to update everyone&apos;s pick.</p> : null}
      <button type="button" disabled={pending} className={`${smallButtonClass} self-start`} onClick={() => run(() => shareFlightsAction(groupId))}>
        {pending ? "Sharing..." : shared ? "Share again" : "Share with everyone"}
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function AddFlightFor(props: { groupId: string; userId: string; name: string; origin?: string; destination?: string; date?: string; currency: string }) {
  return (
    <details className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-medium">Add a flight for {props.name}</summary>
      <div className="mt-3">
        <FlightForm defaultOrigin={props.origin} defaultDestination={props.destination} defaultDate={props.date} currency={props.currency} submit={(o) => addFlightForAction(props.groupId, props.userId, o)} />
      </div>
    </details>
  );
}

export function RemoveFlight({ id, label }: { id: string; label: string }) {
  const { error, pending, run } = useAction();
  return (
    <>
      <button type="button" disabled={pending} className="text-xs text-muted underline underline-offset-4" aria-label={`Remove ${label}`} onClick={() => run(() => removeFlightAction(id))}>
        Remove
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </>
  );
}
