"use client";

import { useState, useTransition } from "react";
import { ErrorText, inputClass, labelClass, smallButtonClass } from "@/components/ui";
import type { NewFlightOption } from "@/lib/core/flights";

type Result = { ok: true } | { ok: false; error: string };

/** Hand entry for one flight option: what someone found on an airline site or Google Flights. */
export function FlightForm(props: { defaultOrigin?: string; defaultDestination?: string; defaultDate?: string; currency: string; submit: (o: NewFlightOption) => Promise<Result>; label?: string }) {
  const [f, setF] = useState({
    airline: "",
    flightNumbers: "",
    origin: props.defaultOrigin ?? "",
    destination: props.defaultDestination ?? "",
    departLocal: props.defaultDate ? `${props.defaultDate}T08:00` : "",
    arriveLocal: props.defaultDate ? `${props.defaultDate}T11:00` : "",
    stops: "0",
    price: "",
    bookingUrl: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setSaved(false);
    setF({ ...f, [k]: k === "origin" || k === "destination" ? e.target.value.toUpperCase() : e.target.value });
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const price = Math.round(Number(f.price) * 100);
          if (!Number.isFinite(price) || price < 0 || f.price.trim() === "") return setError("Add the price.");
          const r = await props
            .submit({
              airline: f.airline,
              flightNumbers: f.flightNumbers || null,
              origin: f.origin,
              destination: f.destination,
              departLocal: f.departLocal,
              arriveLocal: f.arriveLocal,
              stops: Number(f.stops),
              priceMinor: price,
              bookingUrl: f.bookingUrl || null,
            })
            .catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
          if (r.ok) {
            setSaved(true);
            setF({ ...f, airline: "", flightNumbers: "", price: "", bookingUrl: "" });
          } else setError(r.error);
        });
      }}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className={labelClass}>
          Airline
          <input required className={`${inputClass} mt-1`} value={f.airline} onChange={set("airline")} placeholder="Alaska" />
        </label>
        <label className={labelClass}>
          Flight number
          <input className={`${inputClass} mt-1`} value={f.flightNumbers} onChange={set("flightNumbers")} placeholder="AS 1234" />
        </label>
        <label className={labelClass}>
          From
          <input required maxLength={3} className={`${inputClass} mt-1`} value={f.origin} onChange={set("origin")} placeholder="SFO" />
        </label>
        <label className={labelClass}>
          To
          <input required maxLength={3} className={`${inputClass} mt-1`} value={f.destination} onChange={set("destination")} placeholder="RNO" />
        </label>
        <label className={labelClass}>
          Departs (local)
          <input required type="datetime-local" className={`${inputClass} mt-1`} value={f.departLocal} onChange={set("departLocal")} />
        </label>
        <label className={labelClass}>
          Lands (local)
          <input required type="datetime-local" className={`${inputClass} mt-1`} value={f.arriveLocal} onChange={set("arriveLocal")} />
        </label>
        <label className={labelClass}>
          Stops
          <input required type="number" min={0} max={4} className={`${inputClass} mt-1`} value={f.stops} onChange={set("stops")} />
        </label>
        <label className={labelClass}>
          Price ({props.currency})
          <input required inputMode="decimal" className={`${inputClass} mt-1`} value={f.price} onChange={set("price")} placeholder="240" />
        </label>
      </div>
      <label className={labelClass}>
        Booking link (optional)
        <input type="url" className={`${inputClass} mt-1`} value={f.bookingUrl} onChange={set("bookingUrl")} placeholder="https://" />
      </label>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={smallButtonClass}>
          {pending ? "Adding..." : (props.label ?? "Add flight")}
        </button>
        {saved ? (
          <span className="text-sm text-primary" role="status">
            Added
          </span>
        ) : null}
      </div>
    </form>
  );
}
