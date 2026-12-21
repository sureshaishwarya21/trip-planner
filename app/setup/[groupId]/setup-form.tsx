"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AirportsField, ChoiceField, CountryField, IDLE, TagsField, TextField } from "@/components/profile-fields";
import { ErrorText, buttonClass, inputClass } from "@/components/ui";
import { ACTIVITIES, BUDGET_OPTIONS, DIETARY, SKI_OPTIONS } from "@/lib/profile/options";
import type { ConfirmSetupInput } from "@/lib/setup/fields";
import { confirmSetupAction } from "@/app/setup/actions";

type Form = Omit<ConfirmSetupInput, "dietary_note" | "visa_note"> & { dietary_note: string; visa_note: string };

const PAYING_OPTIONS = [
  { value: "self", label: "Just me" },
  { value: "self_plus", label: "Me and others" },
  { value: "covered", label: "Someone's covering me" },
] as const;

export function SetupForm({ groupId, tripName, initial }: { groupId: string; tripName: string; initial: Form }) {
  const [form, setForm] = useState<Form>(initial);
  const [names, setNames] = useState(initial.paying_for_names.join(", "));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () =>
    start(async () => {
      setError(null);
      const paying_for_names = names.split(",").map((n) => n.trim()).filter(Boolean);
      const result = await confirmSetupAction(groupId, { ...form, paying_for_names });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/groups/${groupId}?setup=done`);
    });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Check your setup</h1>
        <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          {`For ${tripName}. Here's what I understood. Fix anything that's wrong, add the private details, and tap Confirm. Nothing is saved until you do.`}
        </p>
      </div>

      <TextField label="Name" defaultValue={form.display_name} required status={IDLE} autoComplete="name" onSave={(v) => set("display_name", v)} />
      <AirportsField initial={form.home_airports} status={IDLE} onSave={(v) => set("home_airports", v)} />
      <TagsField label="Dietary needs" options={DIETARY} initial={form.dietary} status={IDLE} onSave={(v) => set("dietary", v)} />
      <TextField label="Anything else about food" defaultValue={form.dietary_note} multiline status={IDLE} onSave={(v) => set("dietary_note", v)} />
      <TagsField label="Activities you'd enjoy" options={ACTIVITIES} initial={form.activities} status={IDLE} onSave={(v) => set("activities", v)} />
      <ChoiceField label="Skiing" options={SKI_OPTIONS} value={form.ski ?? null} status={IDLE} onSave={(v) => set("ski", v)} />

      <fieldset className="flex flex-col gap-3">
        <ChoiceField label="Who are you paying for?" options={PAYING_OPTIONS} value={form.paying_for} status={IDLE}
          onSave={(v) => set("paying_for", v ?? "self")} />
        {form.paying_for === "self_plus" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="paying-names" className="text-sm font-medium">Who else?</label>
            <input id="paying-names" value={names} onChange={(e) => setNames(e.target.value)} placeholder="Ana, Raj" className={inputClass} />
            <p className="text-xs text-zinc-500">Separate names with commas.</p>
          </div>
        ) : null}
        {form.paying_for === "covered" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="covered-by" className="text-sm font-medium">Who&apos;s covering you? (optional)</label>
            <input id="covered-by" value={form.covered_by ?? ""} onChange={(e) => set("covered_by", e.target.value.trim() ? e.target.value : null)} className={inputClass} />
          </div>
        ) : null}
      </fieldset>

      <section className="flex flex-col gap-5 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
        <div>
          <h2 className="text-lg font-semibold">Private details</h2>
          <p className="text-sm text-zinc-500">Only you and the group&apos;s organizers see these. Never send them by text.</p>
        </div>
        <CountryField initial={form.citizenship_country} status={IDLE} onSave={(v) => set("citizenship_country", v)} />
        <TextField label="Visa note" defaultValue={form.visa_note} multiline status={IDLE}
          hint="Only if it matters for this trip, in your own words. Never a passport or ID number." onSave={(v) => set("visa_note", v)} />
        <ChoiceField label="Budget comfort" options={BUDGET_OPTIONS} value={form.budget_comfort ?? null} status={IDLE} onSave={(v) => set("budget_comfort", v)} />
      </section>

      {error ? <ErrorText>{error}</ErrorText> : null}
      <button type="button" disabled={pending} onClick={submit} className={buttonClass}>
        {pending ? "Saving..." : "Confirm"}
      </button>
    </div>
  );
}
