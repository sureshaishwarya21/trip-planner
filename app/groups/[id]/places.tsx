"use client";

import { useState, useTransition } from "react";
import { ErrorText } from "@/components/ui";
import { pickPlaceAction } from "@/app/groups/actions";

export interface PlaceOption {
  id: string;
  label: string;
  siteName: string;
  href: string;
  votes: number;
  mine: boolean;
}

/** Pasted places to stay, side by side; each person picks one. No prices: those are on the listing. */
export function PlacePicker(props: { tripId: string; places: PlaceOption[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pick = (id: string | null) =>
    start(async () => {
      setError(null);
      const r = await pickPlaceAction(props.tripId, id).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (!r.ok) setError(r.error);
    });
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {props.places.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-sm">
            <div>
              <p className="font-semibold">{p.label}</p>
              <p className="text-muted">{p.siteName}</p>
            </div>
            <a href={p.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-4">
              Open listing
            </a>
            <p className="text-muted">
              {p.votes} {p.votes === 1 ? "vote" : "votes"}
            </p>
            <button
              type="button"
              disabled={pending}
              aria-pressed={p.mine}
              aria-label={p.mine ? `Your pick: ${p.label}. Tap to clear.` : `Pick ${p.label}`}
              onClick={() => pick(p.mine ? null : p.id)}
              className={`mt-auto min-h-11 rounded-xl border px-3 py-2 font-medium ${p.mine ? "border-primary bg-primary text-on-primary" : "border-line bg-surface"}`}
            >
              {p.mine ? "Your pick" : "Pick this"}
            </button>
          </li>
        ))}
      </ul>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}
