"use client";

import { useState, useTransition } from "react";
import { setTripInternalAction } from "@/app/admin/actions";
import type { TripFlagRow } from "@/lib/admin/metrics-report";

/** Every trip, real by default, with the PM's switch either way. */
export function TripFlags({ trips }: { trips: TripFlagRow[] }) {
  const [state, setState] = useState(() => new Map(trips.map((t) => [t.tripId, { internal: t.internal, why: t.why }])));
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  function flip(t: TripFlagRow) {
    const next = !state.get(t.tripId)!.internal;
    setState((s) => new Map(s).set(t.tripId, { internal: next, why: "Set by you" }));
    startTransition(async () => {
      const r = await setTripInternalAction(t.tripId, next).catch(() => ({ ok: false }));
      if (!r.ok) {
        setError("Couldn't save that switch. Try again.");
        setState((s) => new Map(s).set(t.tripId, { internal: !next, why: t.why }));
      } else setError(null);
    });
  }
  return (
    <div className="flex flex-col gap-2">
      {error ? <p role="alert" className="text-sm text-warn">{error}</p> : null}
      <ul className="flex flex-col divide-y divide-line">
        {trips.map((t) => {
          const s = state.get(t.tripId)!;
          return (
            <li key={t.tripId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
              <span>
                <span className="font-medium">{t.tripName}</span>
                <span className="text-muted"> · {t.people} {t.people === 1 ? "person" : "people"} · {s.internal ? "Internal" : "Counts"} ({s.why})</span>
              </span>
              <label className="flex items-center gap-2">
                <input type="checkbox" role="switch" checked={s.internal} onChange={() => flip(t)} aria-label={`Internal: ${t.tripName}`} className="h-4 w-4" />
                Internal
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
