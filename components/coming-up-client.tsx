"use client";

import { type ReactNode, useState, useTransition } from "react";
import {
  flightBookedAction,
  setDeadlineAction,
} from "@/app/groups/[id]/plan-actions";
import type { DeadlineKind } from "@/lib/reminders/plan";

const LABEL: Record<DeadlineKind, string> = {
  vote: "Vote on dates by",
  flight: "Book flights by",
  pay: "Settle up by",
  passport: "Check passports by",
};

export function FlightBooked({
  tripId,
  booked,
}: {
  tripId: string;
  booked: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await flightBookedAction(tripId, !booked);
            setError(r.ok ? null : r.error);
          })
        }
        className="self-start rounded-full border border-line px-4 py-2 text-sm font-medium hover:bg-surface-2"
      >
        {booked ? "Undo: I booked my flight" : "I booked my flight"}
      </button>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

/** The organizer's deadline settings. Open or closed is the organizer's choice, kept across saves. */
export function DeadlinesForm({
  groupId,
  kinds,
  current,
  startOpen,
  note,
}: {
  groupId: string;
  kinds: DeadlineKind[];
  current: Partial<Record<DeadlineKind, string>>;
  startOpen: boolean;
  note: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  const [values, setValues] = useState(current);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <details
      className="flex flex-col gap-3"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-medium">
        Set deadlines
      </summary>
      {note}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            for (const k of kinds) {
              if ((values[k] ?? "") === (current[k] ?? "")) continue;
              const r = await setDeadlineAction(groupId, k, values[k] || null);
              if (!r.ok) return setStatus(r.error);
            }
            setStatus("Saved");
          });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {kinds.map((k) => (
            <label key={k} className="flex flex-col gap-1 text-sm">
              <span>{LABEL[k]}</span>
              <input
                type="date"
                value={values[k] ?? ""}
                onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                className="rounded-xl border border-line bg-surface px-3 py-2"
              />
            </label>
          ))}
        </div>
        <button
          type="submit"
          disabled={pending}
          className="self-start rounded-full bg-primary px-4 py-2 text-sm font-medium text-on-primary"
        >
          {pending ? "Saving..." : "Save deadlines"}
        </button>
        {status ? (
          <p
            role="status"
            className={status === "Saved" ? "text-sm" : "text-sm text-danger"}
          >
            {status}
          </p>
        ) : null}
      </form>
    </details>
  );
}
