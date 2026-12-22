"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import type { MyProfile } from "@/lib/core/profiles";
import { daysInMonth } from "@/lib/profile/fields";
import {
  ACTIVITIES,
  BUDGET_OPTIONS,
  CARDS,
  DIETARY,
  LOYALTY_PROGRAMS,
  SKI_OPTIONS,
} from "@/lib/profile/options";
import { addLoyaltyAction, removeLoyaltyAction, saveField, setCardAction, type SaveResult } from "@/app/profile/actions";
import { buttonClass, inputClass } from "@/components/ui";
import { AirportsField, ChoiceField, Chip, CountryField, Label, StatusLine, TagsField, TextField, type Status } from "@/components/profile-fields";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function ProfileForm({ initial, next, welcome }: { initial: MyProfile; next: string | null; welcome: boolean }) {
  const [complete, setComplete] = useState(initial.complete);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [, startTransition] = useTransition();

  function save(field: string, value: unknown, action?: () => Promise<SaveResult>) {
    setStatuses((s) => ({ ...s, [field]: { state: "saving" } }));
    startTransition(async () => {
      // QA #14: a dropped connection marks the field instead of replacing the page.
      const offline: SaveResult = { ok: false, error: "Couldn't reach the server. Try again." };
      const result = await (action ? action() : saveField(field, value)).catch(() => offline);
      if (result.ok) {
        if (result.complete !== undefined) setComplete(result.complete);
        setStatuses((s) => ({ ...s, [field]: { state: "saved" } }));
      } else {
        setStatuses((s) => ({ ...s, [field]: { state: "error", message: result.error } }));
      }
    });
  }
  const status = (f: string) => statuses[f] ?? { state: "idle" };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Your profile</h1>
        <p className="mt-1 text-sm leading-6 text-muted">
          {`${welcome ? "You're in. " : ""}Fill this once and every group you're in can use it. Everything saves as you go.`}
        </p>
      </div>

      <div
        role="status"
        className={`rounded-xl px-4 py-3 text-sm ${
          complete ? "bg-good-bg text-ink" : "bg-warn-bg text-warn"
        }`}
      >
        {complete
          ? "Your profile is complete. You can keep adding details anytime."
          : "To finish, add your name, a home airport, and your citizenship."}
      </div>

      <Section title="The basics" note="Your group sees these.">
        <TextField label="Name" required defaultValue={initial.displayName} status={status("display_name")}
          onSave={(v) => save("display_name", v)} autoComplete="name" />
        <AirportsField initial={initial.homeAirports} status={status("home_airports")} onSave={(v) => save("home_airports", v)} />
        <BirthdayField initial={initial} status={status("birthday")} yearStatus={status("birth_year")}
          onSave={(v) => save("birthday", v)} onSaveYear={(v) => save("birth_year", v)} />
        <ChoiceField label="Ski or snowboard?" options={SKI_OPTIONS} value={initial.ski} status={status("ski")}
          onSave={(v) => save("ski", v)} />
        <TagsField label="Activities you'd enjoy" options={ACTIVITIES} initial={initial.activities} status={status("activities")}
          onSave={(v) => save("activities", v)} />
        <TagsField label="Dietary needs" options={DIETARY} initial={initial.dietary} status={status("dietary")}
          onSave={(v) => save("dietary", v)} />
        <TextField label="Anything else about food?" defaultValue={initial.dietaryNote ?? ""} status={status("dietary_note")}
          onSave={(v) => save("dietary_note", v)} multiline />
      </Section>

      <Section title="For organizers" note="Only you and your groups' organizers see these.">
        <CountryField initial={initial.citizenshipCountry} status={status("citizenship_country")}
          onSave={(v) => save("citizenship_country", v)} />
        <TextField label="Visa note" hint="Anything organizers should know for trips abroad. Never your passport number."
          defaultValue={initial.visaNote ?? ""} status={status("visa_note")} onSave={(v) => save("visa_note", v)} multiline />
        <TextField label="Phone" type="tel" defaultValue={initial.phone ?? ""} status={status("phone")}
          onSave={(v) => save("phone", v)} autoComplete="tel" />
        <ChoiceField label="Budget comfort" options={BUDGET_OPTIONS} value={initial.budgetComfort} status={status("budget_comfort")}
          onSave={(v) => save("budget_comfort", v)} />
      </Section>

      <Section title="Points and cards" note="Only you see these. Names and balances only, never account or card numbers.">
        <LoyaltyField initial={initial.loyalty} status={status("loyalty")} save={save} />
        <CardsField initial={initial.cards.map((c) => c.product)} status={status("cards")} save={save} />
      </Section>

      {next ? (
        <Link href={next} className={buttonClass}>
          {complete ? "Done" : "Finish later"}
        </Link>
      ) : (
        <Link href="/" className={buttonClass}>
          Done
        </Link>
      )}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted">{note}</p>
      </div>
      {children}
    </section>
  );
}

function BirthdayField(props: {
  initial: MyProfile;
  status: Status;
  yearStatus: Status;
  onSave: (v: { month: number | null; day: number | null }) => void;
  onSaveYear: (v: number | null) => void;
}) {
  const [month, setMonth] = useState(props.initial.birthMonth);
  const [day, setDay] = useState(props.initial.birthDay);
  const update = (m: number | null, d: number | null) => {
    if (m !== null && d !== null && d > daysInMonth(m)) d = daysInMonth(m);
    setMonth(m);
    setDay(d);
    if ((m === null) === (d === null)) props.onSave({ month: m, day: d });
  };
  const selectClass = `${inputClass} appearance-none`;
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Birthday</legend>
      <p className="mb-1 text-xs text-muted">Month and day are shared with your group. The year is just for you.</p>
      <div className="grid grid-cols-[2fr_1fr_1.3fr] gap-2">
        <select aria-label="Birth month" value={month ?? ""} className={selectClass}
          onChange={(e) => update(e.target.value ? Number(e.target.value) : null, e.target.value ? day : null)}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select aria-label="Birth day" value={day ?? ""} className={selectClass}
          onChange={(e) => update(e.target.value ? month : null, e.target.value ? Number(e.target.value) : null)}>
          <option value="">Day</option>
          {Array.from({ length: month ? daysInMonth(month) : 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
        <input aria-label="Birth year (optional)" inputMode="numeric" placeholder="Year" maxLength={4}
          defaultValue={props.initial.birthYear ?? ""} className={inputClass}
          onBlur={(e) => {
            const v = e.target.value.trim();
            props.onSaveYear(v ? Number(v) : null);
          }} />
      </div>
      {month !== null && day === null ? <p className="text-xs text-muted">Pick a day too.</p> : null}
      {month === null && day !== null ? <p className="text-xs text-muted">Pick a month too.</p> : null}
      <StatusLine status={props.status.state === "idle" ? props.yearStatus : props.status} />
    </fieldset>
  );
}

function LoyaltyField({ initial, status, save }: {
  initial: MyProfile["loyalty"];
  status: Status;
  save: (f: string, v: unknown, a?: () => Promise<SaveResult>) => void;
}) {
  const [items, setItems] = useState(initial);
  const [program, setProgram] = useState("");
  const [balance, setBalance] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="loyalty-program">Loyalty programs</Label>
      {items.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2">
              <span>{i.program}: {i.balance.toLocaleString("en-US")}</span>
              <button type="button" className="text-muted underline" onClick={() => {
                setItems(items.filter((x) => x.id !== i.id));
                save("loyalty", null, () => removeLoyaltyAction(i.id));
              }}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid grid-cols-[1.6fr_1fr_auto] gap-2">
        <input id="loyalty-program" list="program-list" placeholder="Program" value={program} maxLength={80}
          className={inputClass} onChange={(e) => setProgram(e.target.value)} />
        <input aria-label="Points balance" inputMode="numeric" placeholder="Points" value={balance}
          className={inputClass} onChange={(e) => setBalance(e.target.value.replace(/[^\d]/g, ""))} />
        <button type="button" className="rounded-xl border border-line px-3 text-sm font-medium"
          onClick={() => {
            if (!program.trim() || !balance) return;
            const temp = { id: `new-${Date.now()}`, program: program.trim(), balance: Number(balance) };
            setItems([...items, temp]);
            setProgram("");
            setBalance("");
            save("loyalty", null, async () => {
              const result = await addLoyaltyAction(temp.program, temp.balance);
              if (result.ok && result.id) setItems((list) => list.map((x) => (x.id === temp.id ? { ...x, id: result.id! } : x)));
              if (!result.ok) setItems((list) => list.filter((x) => x.id !== temp.id));
              return result;
            });
          }}>
          Add
        </button>
      </div>
      <datalist id="program-list">
        {LOYALTY_PROGRAMS.map((p) => <option key={p} value={p} />)}
      </datalist>
      <StatusLine status={status} />
    </div>
  );
}

function CardsField({ initial, status, save }: {
  initial: string[];
  status: Status;
  save: (f: string, v: unknown, a?: () => Promise<SaveResult>) => void;
}) {
  const [held, setHeld] = useState(initial);
  const [other, setOther] = useState("");
  const toggle = (product: string) => {
    const has = held.includes(product);
    setHeld(has ? held.filter((p) => p !== product) : [...held, product]);
    save("cards", null, () => setCardAction(product, !has));
  };
  const extras = held.filter((h) => !(CARDS as readonly string[]).includes(h));
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Cards you have</legend>
      <div className="flex flex-wrap gap-2">
        {[...CARDS, ...extras].map((c) => (
          <Chip key={c} active={held.includes(c)} onClick={() => toggle(c)}>{c}</Chip>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        <input aria-label="Other card name" placeholder="Other card (name only)" value={other} maxLength={80}
          className={inputClass} onChange={(e) => setOther(e.target.value)} />
        <button type="button" className="shrink-0 rounded-xl border border-line px-4 text-sm font-medium"
          onClick={() => { if (other.trim() && !held.includes(other.trim())) toggle(other.trim()); setOther(""); }}>
          Add
        </button>
      </div>
      <StatusLine status={status} />
    </fieldset>
  );
}
