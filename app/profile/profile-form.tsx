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
  ROOMING_OPTIONS,
  SKI_OPTIONS,
} from "@/lib/profile/options";
import { addLoyaltyAction, forgetPreferenceAction, removeLoyaltyAction, saveField, setCardAction, updateLoyaltyAction, type SaveResult } from "@/app/profile/actions";
import type { RememberedItem } from "@/lib/core/preferences";
import { parseRoughBalance } from "@/lib/points/balance";
import { REMEMBERED_LABELS, type Remembered } from "@/lib/profile/preferences";
import { buttonClass, inputClass } from "@/components/ui";
import { AirportsField, ChoiceField, Chip, CountryField, Label, StatusLine, TagsField, TextField, type Status } from "@/components/profile-fields";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function ProfileForm({ initial, next, welcome, remembered, appName }: { initial: MyProfile; next: string | null; welcome: boolean; remembered: RememberedItem[]; appName: string }) {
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
        <BirthdayField initial={initial} status={status("birthday")} yearStatus={status("birth_year")}
          onSave={(v) => save("birthday", v)} onSaveYear={(v) => save("birth_year", v)} />
        <ChoiceField label="Ski or snowboard?" options={SKI_OPTIONS} value={initial.ski} status={status("ski")}
          onSave={(v) => save("ski", v)} />
      </Section>

      <RememberedSection initial={initial} remembered={remembered} appName={appName} save={save} status={status} onComplete={setComplete} />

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

/**
 * My cards and programs (PR E): picked from curated lists, with rough
 * balances. Private to the person, set here only (never by text), and used
 * for points suggestions on every trip.
 */
function CardsAndPrograms({ initial, status, save }: {
  initial: MyProfile;
  status: (f: string) => Status;
  save: (f: string, v: unknown, a?: () => Promise<SaveResult>) => void;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line p-4" role="group" aria-label="Your cards and programs">
      <div>
        <h3 className="font-semibold">Your cards and programs</h3>
        <p className="text-sm text-muted">Only you see these, never your group. Names and rough balances only, never card or account numbers or logins. Used to suggest points or cash on every trip.</p>
      </div>
      <LoyaltyField initial={initial.loyalty} status={status("loyalty")} save={save} />
      <CardsField initial={initial.cards.map((c) => c.product)} status={status("cards")} save={save} />
    </div>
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
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const taken = new Set(items.map((i) => i.program));
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="loyalty-program">Points and miles programs</Label>
      {items.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2" aria-label={i.program}>
              {editing?.id === i.id ? (
                <form className="flex flex-1 flex-wrap items-center gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  const text = editing.text;
                  setEditing(null);
                  save("loyalty", null, async () => {
                    const r = await updateLoyaltyAction(i.id, text);
                    if (r.ok) setItems((list) => list.map((x) => (x.id === i.id ? { ...x, balance: parseRoughBalance(text) ?? x.balance } : x)));
                    setError(r.ok ? null : r.error);
                    return r;
                  });
                }}>
                  <span className="font-medium">{i.program}</span>
                  <input aria-label={`New balance for ${i.program}`} autoFocus value={editing.text} className={`${inputClass} w-40`}
                    onChange={(e) => setEditing({ id: i.id, text: e.target.value })} />
                  <button type="submit" className="font-medium underline">Save</button>
                  <button type="button" className="text-muted underline" onClick={() => setEditing(null)}>Cancel</button>
                </form>
              ) : (
                <>
                  <span>{i.program}: about {i.balance.toLocaleString("en-US")}</span>
                  <span className="flex gap-3">
                    <button type="button" className="font-medium underline-offset-2 hover:underline" aria-label={`Edit ${i.program}`}
                      onClick={() => setEditing({ id: i.id, text: i.balance.toLocaleString("en-US") })}>
                      Edit
                    </button>
                    <button type="button" className="font-medium text-warn underline-offset-2 hover:underline" aria-label={`Delete ${i.program}`} onClick={() => {
                      setItems(items.filter((x) => x.id !== i.id));
                      save("loyalty", null, () => removeLoyaltyAction(i.id));
                    }}>
                      Delete
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.6fr_1fr_auto]">
        <select id="loyalty-program" value={program} className={`${inputClass} appearance-none`} onChange={(e) => setProgram(e.target.value)}>
          <option value="">Pick a program</option>
          {LOYALTY_PROGRAMS.filter((p) => !taken.has(p)).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input aria-label="Rough balance" placeholder='Rough balance, like "about 80,000"' value={balance}
          className={inputClass} onChange={(e) => setBalance(e.target.value)} />
        <button type="button" className="rounded-xl border border-line px-3 py-2 text-sm font-medium"
          onClick={() => {
            const n = parseRoughBalance(balance);
            if (!program) return setError("Pick a program.");
            if (n === null) return setError('Enter a rough balance, like "about 80,000".');
            setError(null);
            const temp = { id: `new-${Date.now()}`, program, balance: n };
            setItems([...items, temp]);
            setProgram("");
            setBalance("");
            save("loyalty", null, async () => {
              const result = await addLoyaltyAction(temp.program, balance);
              if (result.ok && result.id) setItems((list) => list.map((x) => (x.id === temp.id ? { ...x, id: result.id! } : x)));
              if (!result.ok) setItems((list) => list.filter((x) => x.id !== temp.id));
              return result;
            });
          }}>
          Add
        </button>
      </div>
      {error ? <p role="alert" className="text-sm text-warn">{error}</p> : null}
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
  const toggle = (product: string) => {
    const has = held.includes(product);
    setHeld(has ? held.filter((p) => p !== product) : [...held, product]);
    save("cards", null, () => setCardAction(product, !has));
  };
  // Cards saved before the curated list: shown so they can be deleted.
  const extras = held.filter((h) => !(CARDS as readonly string[]).includes(h));
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Credit cards you have</legend>
      <div className="flex flex-wrap gap-2">
        {CARDS.map((c) => (
          <Chip key={c} active={held.includes(c)} onClick={() => toggle(c)}>{c}</Chip>
        ))}
      </div>
      {extras.length ? (
        <ul className="mt-1 flex flex-col gap-1 text-sm">
          {extras.map((c) => (
            <li key={c} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2">
              <span>{c}</span>
              <button type="button" className="font-medium text-warn" aria-label={`Delete ${c}`} onClick={() => toggle(c)}>Delete</button>
            </li>
          ))}
        </ul>
      ) : null}
      <StatusLine status={status} />
    </fieldset>
  );
}


/**
 * Preference memory (PR C): what the app reuses on your next trip, each with
 * the trip it was last used on, editable in place, and deletable.
 */
function RememberedSection(props: {
  initial: MyProfile;
  remembered: RememberedItem[];
  appName: string;
  save: (field: string, value: unknown, action?: () => Promise<SaveResult>) => void;
  status: (f: string) => Status;
  onComplete: (c: boolean) => void;
}) {
  const { initial, save, status } = props;
  const [vals, setVals] = useState({
    home_airports: initial.homeAirports,
    dietary: initial.dietary,
    dietary_note: initial.dietaryNote ?? "",
    activities: initial.activities,
    rooming: initial.rooming,
  });
  // Bumped on delete, so the field remounts empty.
  const [keys, setKeys] = useState<Record<Remembered, number>>({ home_airports: 0, dietary: 0, activities: 0, rooming: 0 });
  const [lastUsed, setLastUsed] = useState(() => new Map(props.remembered.map((r) => [r.pref, r.lastUsed])));
  const [errors, setErrors] = useState<Partial<Record<Remembered, string>>>({});
  const [, startTransition] = useTransition();

  const has: Record<Remembered, boolean> = {
    home_airports: vals.home_airports.length > 0,
    dietary: vals.dietary.length > 0 || !!vals.dietary_note,
    activities: vals.activities.length > 0,
    rooming: vals.rooming !== null,
  };
  function forget(pref: Remembered) {
    startTransition(async () => {
      const r = await forgetPreferenceAction(pref).catch((): SaveResult => ({ ok: false, error: "Couldn't reach the server. Try again." }));
      if (!r.ok) return setErrors((e) => ({ ...e, [pref]: r.error }));
      setErrors((e) => ({ ...e, [pref]: undefined }));
      if (r.complete !== undefined) props.onComplete(r.complete);
      setVals((v) => ({ ...v, ...(pref === "dietary" ? { dietary: [], dietary_note: "" } : { [pref]: pref === "rooming" ? null : [] }) }));
      setKeys((k) => ({ ...k, [pref]: k[pref] + 1 }));
      setLastUsed((m) => new Map(m).set(pref, null));
    });
  }
  function item(pref: Remembered, field: ReactNode) {
    const used = lastUsed.get(pref);
    return (
      <div key={pref} className="flex flex-col gap-2 rounded-xl border border-line p-4" role="group" aria-label={REMEMBERED_LABELS[pref]}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs text-muted">{used ? `Last used on ${used.tripName}` : "Not used on a trip yet"}</p>
          {has[pref] ? (
            <button type="button" onClick={() => forget(pref)} className="text-sm font-medium text-warn underline-offset-2 hover:underline"
              aria-label={`Delete ${REMEMBERED_LABELS[pref].toLowerCase()}`}>
              Delete
            </button>
          ) : null}
        </div>
        <div key={keys[pref]}>{field}</div>
        {errors[pref] ? <p role="alert" className="text-sm text-warn">{errors[pref]}</p> : null}
      </div>
    );
  }
  return (
    <Section title={`What ${props.appName} remembers`} note="Used on your next trip so nobody asks twice. Your group sees the first four; your cards and programs are only for you. Change or delete any of them here.">
      {item("home_airports", <AirportsField initial={vals.home_airports} status={status("home_airports")}
        onSave={(v) => { setVals((s) => ({ ...s, home_airports: v })); save("home_airports", v); }} />)}
      {item("dietary", (
        <div className="flex flex-col gap-4">
          <TagsField label="Dietary needs" options={DIETARY} initial={vals.dietary} status={status("dietary")}
            onSave={(v) => { setVals((s) => ({ ...s, dietary: v })); save("dietary", v); }} />
          <TextField label="Anything else about food?" defaultValue={vals.dietary_note} status={status("dietary_note")}
            onSave={(v) => { setVals((s) => ({ ...s, dietary_note: v })); save("dietary_note", v); }} multiline />
        </div>
      ))}
      {item("activities", <TagsField label="Activities you'd enjoy" options={ACTIVITIES} initial={vals.activities} status={status("activities")}
        onSave={(v) => { setVals((s) => ({ ...s, activities: v })); save("activities", v); }} />)}
      {item("rooming", <ChoiceField label="How you like to sleep" options={ROOMING_OPTIONS} value={vals.rooming} status={status("rooming")}
        onSave={(v) => { setVals((s) => ({ ...s, rooming: v })); save("rooming", v); }} />)}
      <CardsAndPrograms initial={initial} status={status} save={save} />
    </Section>
  );
}
