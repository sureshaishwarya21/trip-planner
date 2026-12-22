"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AirportsField, ChoiceField, CountryField, IDLE, QuestionField, TagsField, TextField } from "@/components/profile-fields";
import { ErrorText, PageTitle, buttonClass, inputClass } from "@/components/ui";
import { BUDGET_OPTIONS, DIETARY, PACE_OPTIONS } from "@/lib/profile/options";
import type { ConfirmSetupInput } from "@/lib/setup/fields";
import type { TripAnswers, TripQuestion } from "@/lib/trip/questions";
import { confirmSetupAction } from "@/app/setup/actions";

type Form = Omit<ConfirmSetupInput, "dietary_note" | "visa_note" | "accessibility_note" | "trip_answers"> & {
  dietary_note: string;
  visa_note: string;
  accessibility_note: string;
  trip_answers: TripAnswers;
};

const PAYING_OPTIONS = [
  { value: "self", label: "Just me" },
  { value: "self_plus", label: "Me and others" },
  { value: "covered", label: "Someone's covering me" },
] as const;

export function SetupForm(props: { groupId: string; tripName: string; international: boolean; questions: TripQuestion[]; initial: Form }) {
  const { groupId, tripName, international, questions, initial } = props;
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
      // QA #14: a dropped connection keeps the edits and says so.
      const result = await confirmSetupAction(groupId, { ...form, paying_for_names }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Your changes are still here; try again." }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/groups/${groupId}?setup=saved`);
    });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <PageTitle eyebrow="Optional · filled in from your texts">Your {tripName} profile</PageTitle>
        <p className="max-w-2xl text-sm leading-6 text-muted">
          Everything you told us by text is already saved. Change anything here, or add private details only the organizer sees.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-8">
          <section aria-labelledby="about-you" className="flex flex-col gap-5">
            <h2 id="about-you" className="text-lg font-semibold">About you</h2>
            <p className="-mt-3 text-sm text-muted">Saved to your profile and reused on every trip.</p>
            <TextField label="Name" defaultValue={form.display_name} required status={IDLE} autoComplete="name" onSave={(v) => set("display_name", v)} />
            <AirportsField initial={form.home_airports} status={IDLE} onSave={(v) => set("home_airports", v)} />
            <TagsField label="Dietary needs" options={DIETARY} initial={form.dietary} status={IDLE} onSave={(v) => set("dietary", v)} />
            <TextField label="Anything else about food" defaultValue={form.dietary_note} multiline status={IDLE} onSave={(v) => set("dietary_note", v)} />
            <ChoiceField label="Your pace on a trip" options={PACE_OPTIONS} value={form.pace ?? null} status={IDLE} onSave={(v) => set("pace", v)} />
            <fieldset className="flex flex-col gap-3">
              <ChoiceField label="Who are you paying for?" options={PAYING_OPTIONS} value={form.paying_for} status={IDLE} onSave={(v) => set("paying_for", v ?? "self")} />
              {form.paying_for === "self_plus" ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="paying-names" className="text-sm font-medium">Who else?</label>
                  <input id="paying-names" value={names} onChange={(e) => setNames(e.target.value)} placeholder="Ana, Raj" className={inputClass} />
                  <p className="text-xs text-muted">Separate names with commas.</p>
                </div>
              ) : null}
              {form.paying_for === "covered" ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="covered-by" className="text-sm font-medium">Who&apos;s covering you? (optional)</label>
                  <input id="covered-by" value={form.covered_by ?? ""} onChange={(e) => set("covered_by", e.target.value.trim() ? e.target.value : null)} className={inputClass} />
                </div>
              ) : null}
            </fieldset>
          </section>
        </div>

        <div className="flex flex-col gap-8">
          {questions.length ? (
            <section aria-labelledby="this-trip" className="flex flex-col gap-5">
              <h2 id="this-trip" className="text-lg font-semibold">For {tripName}</h2>
              {questions.map((q) => (
                <QuestionField
                  key={q.key}
                  name={q.key}
                  prompt={q.prompt}
                  kind={q.kind}
                  options={q.options}
                  allowOther={q.allow_other}
                  initial={form.trip_answers[q.key]}
                  onChange={(v) => set("trip_answers", { ...form.trip_answers, [q.key]: v })}
                />
              ))}
            </section>
          ) : null}

          <section aria-labelledby="private" className="flex flex-col gap-5 rounded-[20px] border border-line bg-surface p-5 md:p-6">
            <div>
              <h2 id="private" className="text-lg font-semibold">Private, only here</h2>
              <p className="text-sm text-muted">Only the organizer sees these, never the group. Never asked by text.</p>
            </div>
            {international ? (
              <>
                <CountryField initial={form.citizenship_country} status={IDLE} onSave={(v) => set("citizenship_country", v)} />
                <TextField label="Visa note" defaultValue={form.visa_note} multiline status={IDLE}
                  hint="Only if it matters for this trip, in your own words. Never a passport or ID number." onSave={(v) => set("visa_note", v)} />
              </>
            ) : null}
            <ChoiceField label="Budget comfort" options={BUDGET_OPTIONS} value={form.budget_comfort ?? null} status={IDLE} onSave={(v) => set("budget_comfort", v)} />
            <TextField label="Accessibility needs" defaultValue={form.accessibility_note} multiline status={IDLE}
              hint="Optional. Anything that helps us plan rooms, rides, or activities, like stairs or mobility." onSave={(v) => set("accessibility_note", v)} />
          </section>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:max-w-sm">
        {error ? <ErrorText>{error}</ErrorText> : null}
        <button type="button" disabled={pending} onClick={submit} className={buttonClass}>
          {pending ? "Saving..." : "Save changes"}
        </button>
      </div>
    </div>
  );
}
