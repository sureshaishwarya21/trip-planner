"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import type { MyProfile } from "@/lib/core/profiles";
import { daysInMonth } from "@/lib/profile/fields";
import {
  ACTIVITIES,
  AIRPORTS,
  BUDGET_OPTIONS,
  CARDS,
  COUNTRIES,
  DIETARY,
  LOYALTY_PROGRAMS,
  SKI_OPTIONS,
} from "@/lib/profile/options";
import { addLoyaltyAction, removeLoyaltyAction, saveField, setCardAction, type SaveResult } from "@/app/profile/actions";
import { ErrorText, buttonClass, inputClass } from "@/components/ui";

type Status = { state: "idle" | "saving" | "saved" } | { state: "error"; message: string };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function ProfileForm({ initial, next, welcome }: { initial: MyProfile; next: string | null; welcome: boolean }) {
  const [complete, setComplete] = useState(initial.complete);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [, startTransition] = useTransition();

  function save(field: string, value: unknown, action?: () => Promise<SaveResult>) {
    setStatuses((s) => ({ ...s, [field]: { state: "saving" } }));
    startTransition(async () => {
      const result = action ? await action() : await saveField(field, value);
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
        <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          {`${welcome ? "You're in. " : ""}Fill this once and every group you're in can use it. Everything saves as you go.`}
        </p>
      </div>

      <div
        role="status"
        className={`rounded-xl px-4 py-3 text-sm ${
          complete ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100" : "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100"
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
        <p className="text-sm text-zinc-500">{note}</p>
      </div>
      {children}
    </section>
  );
}

function StatusLine({ status }: { status: Status }) {
  if (status.state === "error") return <ErrorText>{status.message}</ErrorText>;
  return (
    <span aria-live="polite" className="h-4 text-xs text-zinc-500">
      {status.state === "saving" ? "Saving..." : status.state === "saved" ? "Saved" : ""}
    </span>
  );
}

function Label({ children, htmlFor, required }: { children: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium">
      {children}
      {required ? <span aria-hidden="true" className="text-zinc-500"> (needed)</span> : null}
    </label>
  );
}

function TextField(props: {
  label: string;
  defaultValue: string;
  status: Status;
  onSave: (v: string) => void;
  required?: boolean;
  multiline?: boolean;
  hint?: string;
  type?: string;
  autoComplete?: string;
}) {
  const id = props.label.toLowerCase().replace(/\W+/g, "-");
  const [last, setLast] = useState(props.defaultValue);
  const commit = (v: string) => {
    if (v.trim() === last.trim()) return;
    setLast(v);
    props.onSave(v);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} required={props.required}>
        {props.label}
      </Label>
      {props.hint ? <p className="text-xs text-zinc-500">{props.hint}</p> : null}
      {props.multiline ? (
        <textarea id={id} defaultValue={props.defaultValue} rows={2} maxLength={500} className={inputClass}
          onBlur={(e) => commit(e.target.value)} />
      ) : (
        <input id={id} type={props.type ?? "text"} defaultValue={props.defaultValue} maxLength={80} aria-required={props.required}
          autoComplete={props.autoComplete} className={inputClass} onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      )}
      <StatusLine status={props.status} />
    </div>
  );
}

function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button type="button" aria-pressed={active} aria-label={label} onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm ${
        active ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900" : "border-zinc-300 dark:border-zinc-700"
      }`}>
      {children}
    </button>
  );
}

function ChoiceField<T extends string>(props: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T | null;
  status: Status;
  onSave: (v: T | null) => void;
}) {
  const [value, setValue] = useState<T | null>(props.value);
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{props.label}</legend>
      <div className="flex flex-wrap gap-2">
        {props.options.map((o) => (
          <Chip key={o.value} active={value === o.value} onClick={() => {
            const next = value === o.value ? null : o.value;
            setValue(next);
            props.onSave(next);
          }}>
            {o.label}
          </Chip>
        ))}
      </div>
      <StatusLine status={props.status} />
    </fieldset>
  );
}

function TagsField(props: { label: string; options: readonly string[]; initial: string[]; status: Status; onSave: (v: string[]) => void }) {
  const [tags, setTags] = useState(props.initial);
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{props.label}</legend>
      <div className="flex flex-wrap gap-2">
        {props.options.map((o) => (
          <Chip key={o} active={tags.includes(o)} onClick={() => {
            const next = tags.includes(o) ? tags.filter((t) => t !== o) : [...tags, o];
            setTags(next);
            props.onSave(next);
          }}>
            {o}
          </Chip>
        ))}
      </div>
      <StatusLine status={props.status} />
    </fieldset>
  );
}

function AirportsField({ initial, status, onSave }: { initial: string[]; status: Status; onSave: (v: string[]) => void }) {
  const [codes, setCodes] = useState(initial);
  const [draft, setDraft] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const add = () => {
    const code = draft.trim().toUpperCase().slice(0, 3);
    if (!code) return;
    if (!/^[A-Z]{3}$/.test(code)) {
      setLocal("Airport codes are 3 letters, like SFO.");
      return;
    }
    setLocal(null);
    setDraft("");
    if (codes.includes(code)) return;
    const next = [...codes, code];
    setCodes(next);
    onSave(next);
  };
  const remove = (code: string) => {
    const next = codes.filter((c) => c !== code);
    setCodes(next);
    onSave(next);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="airports" required>Home airports</Label>
      <p className="text-xs text-zinc-500">The airports you&apos;d fly out of. Add more than one if you have options.</p>
      {codes.length ? (
        <div className="flex flex-wrap gap-2">
          {codes.map((c) => (
            <Chip key={c} active onClick={() => remove(c)} label={`Remove ${c}`}>
              {c} ×
            </Chip>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2">
        <input id="airports" list="airport-list" aria-required value={draft} placeholder="SFO" autoCapitalize="characters"
          className={inputClass} onChange={(e) => setDraft(e.target.value.split(" ")[0])}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }} onBlur={add} />
        <button type="button" onClick={add} className="shrink-0 rounded-xl border border-zinc-300 px-4 text-sm font-medium dark:border-zinc-700">
          Add
        </button>
      </div>
      <datalist id="airport-list">
        {AIRPORTS.map(([code, city]) => (
          <option key={code} value={code}>{`${code} ${city}`}</option>
        ))}
      </datalist>
      {local ? <ErrorText>{local}</ErrorText> : <StatusLine status={status} />}
    </div>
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
      <p className="mb-1 text-xs text-zinc-500">Month and day are shared with your group. The year is just for you.</p>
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
      {month !== null && day === null ? <p className="text-xs text-zinc-500">Pick a day too.</p> : null}
      {month === null && day !== null ? <p className="text-xs text-zinc-500">Pick a month too.</p> : null}
      <StatusLine status={props.status.state === "idle" ? props.yearStatus : props.status} />
    </fieldset>
  );
}

function CountryField({ initial, status, onSave }: { initial: string | null; status: Status; onSave: (v: string | null) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="citizenship" required>Citizenship</Label>
      <p className="text-xs text-zinc-500">So organizers can check visa needs for trips abroad. If you have more than one, pick the passport you travel on.</p>
      <select id="citizenship" aria-required defaultValue={initial ?? ""} className={`${inputClass} appearance-none`}
        onChange={(e) => onSave(e.target.value || null)}>
        <option value="">Choose a country</option>
        {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
      <StatusLine status={status} />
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
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="loyalty-program">Loyalty programs</Label>
      {items.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
              <span>{i.program}: {i.balance.toLocaleString("en-US")}</span>
              <button type="button" className="text-zinc-500 underline" onClick={() => {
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
        <button type="button" className="rounded-xl border border-zinc-300 px-3 text-sm font-medium dark:border-zinc-700"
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
        <button type="button" className="shrink-0 rounded-xl border border-zinc-300 px-4 text-sm font-medium dark:border-zinc-700"
          onClick={() => { if (other.trim() && !held.includes(other.trim())) toggle(other.trim()); setOther(""); }}>
          Add
        </button>
      </div>
      <StatusLine status={status} />
    </fieldset>
  );
}
