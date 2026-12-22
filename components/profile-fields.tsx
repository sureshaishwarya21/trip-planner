"use client";

import { useState, type ReactNode } from "react";
import { AIRPORTS, COUNTRIES } from "@/lib/profile/options";
import { ErrorText, inputClass, selectClass } from "@/components/ui";

/** Shared by the profile page (autosave) and the setup confirm page (one submit). */
export type Status = { state: "idle" | "saving" | "saved" } | { state: "error"; message: string };
export const IDLE: Status = { state: "idle" };

export function StatusLine({ status }: { status: Status }) {
  if (status.state === "error") return <ErrorText>{status.message}</ErrorText>;
  return (
    <span aria-live="polite" className="h-4 text-xs text-muted">
      {status.state === "saving" ? "Saving..." : status.state === "saved" ? "Saved" : ""}
    </span>
  );
}

export function Label({ children, htmlFor, required }: { children: ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium">
      {children}
      {required ? <span aria-hidden="true" className="text-muted"> (needed)</span> : null}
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
      {props.hint ? <p className="text-xs text-muted">{props.hint}</p> : null}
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
        active ? "border-primary bg-primary text-on-primary" : "border-line"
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
  // Saved values match the list ignoring case, and anything not on the list still shows, so nothing from the chat is lost (QA finding 8).
  const norm = (t: string) => t.trim().toLowerCase();
  const canonical = (t: string) => props.options.find((o) => norm(o) === norm(t)) ?? t.trim();
  const [tags, setTags] = useState(() => [...new Set(props.initial.map(canonical))]);
  const extras = tags.filter((t) => !props.options.includes(t));
  const toggle = (o: string) => {
    const next = tags.includes(o) ? tags.filter((t) => t !== o) : [...tags, o];
    setTags(next);
    props.onSave(next);
  };
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{props.label}</legend>
      <div className="flex flex-wrap gap-2">
        {[...props.options, ...extras].map((o) => (
          <Chip key={o} active={tags.includes(o)} onClick={() => toggle(o)}>
            {o}
          </Chip>
        ))}
      </div>
      <StatusLine status={props.status} />
    </fieldset>
  );
}

/** One trip question: checkboxes for "pick any", radio buttons for "pick one", and an optional "other" box. */
export function QuestionField(props: {
  name: string;
  prompt: string;
  kind: "multi" | "single" | "text";
  options: readonly string[];
  allowOther: boolean;
  initial: { choices: string[]; other?: string } | undefined;
  onChange: (v: { choices: string[]; other?: string }) => void;
}) {
  const [choices, setChoices] = useState<string[]>(props.initial?.choices ?? []);
  const [other, setOther] = useState(props.initial?.other ?? "");
  const emit = (c: string[], o: string) => props.onChange({ choices: c, ...(o.trim() ? { other: o.trim() } : {}) });
  const pick = (o: string, checked: boolean) => {
    const next = props.kind === "single" ? (checked ? [o] : []) : checked ? [...choices, o] : choices.filter((c) => c !== o);
    setChoices(next);
    emit(next, other);
  };
  if (props.kind === "text") {
    return (
      <div className="flex flex-col gap-2" data-question={props.name}>
        <label htmlFor={`q-${props.name}`} className="text-sm font-medium">
          {props.prompt}
        </label>
        <textarea
          id={`q-${props.name}`}
          rows={2}
          maxLength={300}
          value={other}
          onChange={(e) => {
            setOther(e.target.value);
            emit([], e.target.value);
          }}
          className="rounded-xl border border-line bg-surface px-3 py-2 text-sm"
        />
      </div>
    );
  }
  return (
    <fieldset className="flex flex-col gap-2" data-question={props.name}>
      <legend className="mb-1 text-sm font-medium">
        {props.prompt}
        <span className="ml-1 font-normal text-muted">{props.kind === "multi" ? "(pick any)" : "(pick one)"}</span>
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {props.options.map((o) => (
          <label key={o} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-good-bg">
            <input
              type={props.kind === "multi" ? "checkbox" : "radio"}
              name={`q-${props.name}`}
              value={o}
              checked={choices.includes(o)}
              onChange={(e) => pick(o, e.target.checked)}
              className="size-4 accent-[var(--color-primary)]"
            />
            {o}
          </label>
        ))}
      </div>
      {props.allowOther ? (
        <input
          aria-label={`${props.prompt} Something else`}
          placeholder="Something else? (optional)"
          value={other}
          maxLength={100}
          onChange={(e) => {
            setOther(e.target.value);
            emit(choices, e.target.value);
          }}
          className={inputClass}
        />
      ) : null}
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
      <p className="text-xs text-muted">The airports you&apos;d fly out of. Add more than one if you have options.</p>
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
        <button type="button" onClick={add} className="shrink-0 rounded-xl border border-line px-4 text-sm font-medium">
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

export function CountryField({ initial, status, onSave, required = true }: { initial: string | null; status: Status; onSave: (v: string | null) => void; required?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="citizenship" required={required}>Citizenship</Label>
      <p className="text-xs text-muted">So organizers can check visa needs for trips abroad. If you have more than one, pick the passport you travel on.</p>
      <select id="citizenship" aria-required={required} defaultValue={initial ?? ""} className={selectClass}
        onChange={(e) => onSave(e.target.value || null)}>
        <option value="">Choose a country</option>
        {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
      <StatusLine status={status} />
    </div>
  );
}
