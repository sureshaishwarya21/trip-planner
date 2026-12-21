"use client";

import { useState, type ReactNode } from "react";
import { AIRPORTS, COUNTRIES } from "@/lib/profile/options";
import { ErrorText, inputClass } from "@/components/ui";

/** Shared by the profile page (autosave) and the setup confirm page (one submit). */
export type Status = { state: "idle" | "saving" | "saved" } | { state: "error"; message: string };
export const IDLE: Status = { state: "idle" };

export function StatusLine({ status }: { status: Status }) {
  if (status.state === "error") return <ErrorText>{status.message}</ErrorText>;
  return (
    <span aria-live="polite" className="h-4 text-xs text-zinc-500">
      {status.state === "saving" ? "Saving..." : status.state === "saved" ? "Saved" : ""}
    </span>
  );
}

export function Label({ children, htmlFor, required }: { children: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium">
      {children}
      {required ? <span aria-hidden="true" className="text-zinc-500"> (needed)</span> : null}
    </label>
  );
}

export function TextField(props: {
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

export function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button type="button" aria-pressed={active} aria-label={label} onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm ${
        active ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900" : "border-zinc-300 dark:border-zinc-700"
      }`}>
      {children}
    </button>
  );
}

export function ChoiceField<T extends string>(props: {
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

export function TagsField(props: { label: string; options: readonly string[]; initial: string[]; status: Status; onSave: (v: string[]) => void }) {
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

export function AirportsField({ initial, status, onSave }: { initial: string[]; status: Status; onSave: (v: string[]) => void }) {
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

export function CountryField({ initial, status, onSave }: { initial: string | null; status: Status; onSave: (v: string | null) => void }) {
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
