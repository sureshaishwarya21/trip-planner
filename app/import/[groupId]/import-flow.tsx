"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BOOKING_KINDS, EMPTY_FIELDS, isOutsideTrip, type ImportFields } from "@/lib/import/fields";
import { minorDigits } from "@/lib/money";
import { formatDateRange } from "@/lib/dates";
import { confirmBookingAction, readBookingAction, type ConfirmInput } from "@/app/import/actions";
import { ErrorText, Muted, buttonClass, inputClass, secondaryButtonClass } from "@/components/ui";

type Trip = { name: string; start_date: string | null; end_date: string | null } | null;
type Form = ConfirmInput;

const CURRENCIES = ["USD", "CAD", "EUR", "GBP", "MXN", "JPY", "INR", "AUD"];
const KIND_LABELS: Record<(typeof BOOKING_KINDS)[number], string> = {
  lodging: "Lodging",
  car: "Car",
  flight: "Flight",
  dining: "Restaurant",
  activity: "Activity",
  other: "Other",
};

function toForm(f: ImportFields): Form {
  const { totalCostMinor, ...rest } = f;
  let totalAmount: string | null = null;
  if (totalCostMinor !== null && f.currency) {
    const digits = minorDigits(f.currency);
    totalAmount = (totalCostMinor / 10 ** digits).toFixed(digits);
  }
  return { ...rest, totalAmount };
}

export function ImportFlow({ groupId, groupName, trip }: { groupId: string; groupName: string; trip: Trip }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [found, setFound] = useState<Set<keyof Form>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const read = () =>
    start(async () => {
      setError(null);
      const result = await readBookingAction(groupId, text);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const next = toForm(result.fields);
      setForm(next);
      setFound(new Set((Object.keys(next) as (keyof Form)[]).filter((k) => next[k] !== null && k !== "kind")));
      // The pasted text has done its job; drop it from the page too.
      setText("");
      setNotice(result.problem ? "We couldn't read that automatically. Fill in the details below." : null);
    });

  if (!form) {
    return (
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{trip ? "Add another booking" : "Add your booked trip"}</h1>
          <Muted>
            {trip
              ? `It'll be added to ${trip.name}. The trip's dates won't change.`
              : `Paste a booking confirmation, a rental listing, or a short note like "Otter Lodge, Jan 29 to 31, $4,200". ${groupName} sees it once you confirm.`}
          </Muted>
        </div>
        <label htmlFor="paste" className="text-sm font-medium">
          Booking details
        </label>
        <textarea id="paste" rows={10} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)}
          className={`${inputClass} text-sm`} placeholder="Paste the confirmation email or listing here" />
        <p className="text-xs text-muted">
          We read this once to fill in the form, then throw it away. Nothing is saved until you confirm.
        </p>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <button type="button" disabled={pending || !text.trim()} onClick={read} className={buttonClass}>
          {pending ? "Reading..." : "Read booking"}
        </button>
        <button type="button" onClick={() => { setForm(toForm(EMPTY_FIELDS)); setFound(new Set()); }} className={secondaryButtonClass}>
          Fill it in by hand
        </button>
      </div>
    );
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm({ ...form, [k]: v });
  const needsDates = !trip && (!form.startDate || !form.endDate);
  const outside = isOutsideTrip(form, trip);

  const confirm = () =>
    start(async () => {
      setError(null);
      const result = await confirmBookingAction(groupId, form);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Next keeps this route's state alive after navigating away, so clear it
      // or the next visit would reopen the saved booking's form.
      setForm(null);
      setFound(new Set());
      setNotice(null);
      setText("");
      router.push(`/groups/${groupId}`);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Check the details</h1>
        <Muted>Fix anything that&apos;s wrong. Nothing is saved until you confirm.</Muted>
      </div>
      {notice ? <p role="status" className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">{notice}</p> : null}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Type</legend>
        <div className="flex flex-wrap gap-2">
          {BOOKING_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => set("kind", k)}
              className={`rounded-full border px-3 py-1.5 text-sm ${form.kind === k ? "border-primary bg-primary text-on-primary" : "border-line"}`}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </fieldset>

      {!trip ? (
        <Field label="Trip name" found={found.has("tripName")}>
          {(id) => <input id={id} value={form.tripName ?? ""} maxLength={120} className={inputClass}
            onChange={(e) => set("tripName", e.target.value || null)} placeholder="Defaults to the booking name" />}
        </Field>
      ) : null}
      <Field label="Name" found={found.has("name")}>
        {(id) => <input id={id} value={form.name ?? ""} maxLength={200} className={inputClass} onChange={(e) => set("name", e.target.value || null)} />}
      </Field>
      <Field label="Address or place" found={found.has("address")}>
        {(id) => <input id={id} value={form.address ?? ""} maxLength={300} className={inputClass} onChange={(e) => set("address", e.target.value || null)} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={trip ? "Start date" : "Start date (needed)"} found={found.has("startDate")}>
          {(id) => <input id={id} type="date" value={form.startDate ?? ""} className={inputClass} onChange={(e) => set("startDate", e.target.value || null)} />}
        </Field>
        <Field label={trip ? "End date" : "End date (needed)"} found={found.has("endDate")}>
          {(id) => <input id={id} type="date" value={form.endDate ?? ""} className={inputClass} onChange={(e) => set("endDate", e.target.value || null)} />}
        </Field>
      </div>
      {outside && trip?.start_date && trip.end_date ? (
        <p role="status" className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">
          These dates fall outside the trip ({formatDateRange(trip.start_date, trip.end_date)}). You can still save it.
        </p>
      ) : null}
      <div className="grid grid-cols-[1.5fr_1fr] gap-3">
        <Field label="Total cost" found={found.has("totalAmount")}>
          {(id) => <input id={id} inputMode="decimal" value={form.totalAmount ?? ""} className={inputClass}
            onChange={(e) => set("totalAmount", e.target.value.replace(/[^\d.,]/g, "") || null)} placeholder="4200.00" />}
        </Field>
        <Field label="Currency" found={found.has("currency")}>
          {(id) => (
            <select id={id} value={form.currency ?? ""} className={`${inputClass} appearance-none`} onChange={(e) => set("currency", e.target.value || null)}>
              <option value="">-</option>
              {[...new Set([...(form.currency ? [form.currency] : []), ...CURRENCIES])].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </Field>
      </div>
      {form.kind === "lodging" ? (
        <div className="grid grid-cols-3 gap-3">
          <NumberField label="Bedrooms" value={form.bedrooms} found={found.has("bedrooms")} onChange={(v) => set("bedrooms", v)} />
          <NumberField label="Beds" value={form.beds} found={found.has("beds")} onChange={(v) => set("beds", v)} />
          <NumberField label="Guests" value={form.maxGuests} found={found.has("maxGuests")} onChange={(v) => set("maxGuests", v)} />
        </div>
      ) : null}
      {form.kind === "dining" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Reservation time" found={found.has("startTime")}>
            {(id) => <input id={id} type="time" value={form.startTime ?? ""} className={inputClass} onChange={(e) => set("startTime", e.target.value || null)} />}
          </Field>
          <NumberField label="Party size" value={form.partySize} found={found.has("partySize")} onChange={(v) => set("partySize", v)} />
        </div>
      ) : null}
      {form.kind === "flight" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Departs" found={found.has("startTime")}>
            {(id) => <input id={id} type="time" value={form.startTime ?? ""} className={inputClass} onChange={(e) => set("startTime", e.target.value || null)} />}
          </Field>
          <Field label="Arrives" found={found.has("endTime")}>
            {(id) => <input id={id} type="time" value={form.endTime ?? ""} className={inputClass} onChange={(e) => set("endTime", e.target.value || null)} />}
          </Field>
        </div>
      ) : null}
      {form.kind === "lodging" ? <div className="grid grid-cols-2 gap-3">
        <Field label="Check-in time" found={found.has("checkInTime")}>
          {(id) => <input id={id} type="time" value={form.checkInTime ?? ""} className={inputClass} onChange={(e) => set("checkInTime", e.target.value || null)} />}
        </Field>
        <Field label="Check-out time" found={found.has("checkOutTime")}>
          {(id) => <input id={id} type="time" value={form.checkOutTime ?? ""} className={inputClass} onChange={(e) => set("checkOutTime", e.target.value || null)} />}
        </Field>
      </div> : null}
      <Field label="Confirmation code" hint="Only organizers see this." found={found.has("confirmationCode")}>
        {(id) => <input id={id} value={form.confirmationCode ?? ""} maxLength={64} className={inputClass} onChange={(e) => set("confirmationCode", e.target.value || null)} />}
      </Field>
      <Field label="Notes" found={found.has("notes")}>
        {(id) => <textarea id={id} rows={2} value={form.notes ?? ""} maxLength={1000} className={inputClass} onChange={(e) => set("notes", e.target.value || null)} />}
      </Field>

      {error ? <ErrorText>{error}</ErrorText> : null}
      {needsDates ? <p className="text-sm text-muted">Add the start and end dates to confirm.</p> : null}
      <button type="button" disabled={pending || needsDates} onClick={confirm} className={buttonClass}>
        {pending ? "Saving..." : "Confirm and save"}
      </button>
      <button type="button" disabled={pending} onClick={() => { setForm(null); setError(null); setNotice(null); }} className={secondaryButtonClass}>
        Start over
      </button>
    </div>
  );
}

function Field({ label, found, hint, children }: { label: string; found: boolean; hint?: string; children: (id: string) => ReactNode }) {
  const id = `f-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {!found ? <span className="text-xs text-muted">Not found</span> : null}
      </div>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      {children(id)}
    </div>
  );
}

function NumberField({ label, value, found, onChange }: { label: string; value: number | null; found: boolean; onChange: (v: number | null) => void }) {
  return (
    <Field label={label} found={found}>
      {(id) => <input id={id} inputMode="numeric" value={value ?? ""} className={inputClass}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, ""); onChange(d ? Number(d) : null); }} />}
    </Field>
  );
}
