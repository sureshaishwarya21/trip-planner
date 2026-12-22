"use client";

import { useState, useTransition } from "react";
import { ErrorText, Pill, inputClass, selectClass, smallButtonClass, smallSecondaryButtonClass } from "@/components/ui";
import type { TripQuestion } from "@/lib/trip/questions";
import { draftQuestionsAction, saveQuestionsAction } from "@/app/dashboard/[groupId]/actions";

type Editable = TripQuestion & { optionsText: string };
const toEditable = (q: TripQuestion): Editable => ({ ...q, optionsText: q.options.join("\n") });

/** Organizers review the trip's questions here or in the chat; friends see them only once approved. */
export function QuestionsEditor({ groupId, status, initial }: { groupId: string; status: "none" | "draft" | "approved"; initial: TripQuestion[] }) {
  const [items, setItems] = useState<Editable[]>(initial.map(toEditable));
  const [editing, setEditing] = useState(status === "draft");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const update = (i: number, patch: Partial<Editable>) => setItems((list) => list.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  const save = (approve: boolean) =>
    start(async () => {
      setError(null);
      const questions = items.map(({ optionsText, ...q }) => ({ ...q, options: q.kind === "text" ? [] : optionsText.split("\n").map((o) => o.trim()).filter(Boolean) }));
      const r = await saveQuestionsAction(groupId, questions, approve);
      if (!r.ok) setError(r.error);
      else setEditing(false);
    });

  if (status === "none") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">Draft 4 to 8 quick checkbox questions for this trip, like rooming and rides. You review them before anyone sees them.</p>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <button type="button" className={`${smallButtonClass} self-start`} disabled={pending}
          onClick={() => start(async () => { const r = await draftQuestionsAction(groupId); if (!r.ok) setError(r.error); })}>
          {pending ? "Drafting..." : "Draft questions"}
        </button>
      </div>
    );
  }

  if (!editing) {
    return (
      <div className="flex flex-col gap-3">
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
          {initial.map((q) => (
            <li key={q.key}>
              <span className="font-medium">{q.prompt}</span> <span className="text-muted">{q.kind === "text" ? "Free-text answer" : q.options.join(" · ")}</span>
            </li>
          ))}
        </ol>
        <button type="button" className={`${smallSecondaryButtonClass} self-start`} onClick={() => setEditing(true)}>
          Edit questions
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {status === "draft" ? <Pill tone="warn">Draft: friends won&apos;t see these until you approve</Pill> : null}
      {items.map((q, i) => (
        <fieldset key={q.key} className="flex flex-col gap-2 rounded-xl border border-line p-3" aria-label={`Question ${i + 1}`}>
          <input aria-label={`Question ${i + 1} text`} value={q.prompt} maxLength={200} className={inputClass} onChange={(e) => update(i, { prompt: e.target.value })} />
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <textarea aria-label={`Question ${i + 1} options, one per line`} disabled={q.kind === "text"} placeholder={q.kind === "text" ? "Free-text answer" : undefined} rows={Math.min(7, q.options.length + 1)} value={q.optionsText} className={inputClass}
              onChange={(e) => update(i, { optionsText: e.target.value })} />
            <div className="flex flex-col gap-2">
              <select aria-label={`Question ${i + 1} answer type`} value={q.kind} className={selectClass} onChange={(e) => update(i, { kind: e.target.value as Editable["kind"] })}>
                <option value="multi">Pick any</option>
                <option value="single">Pick one</option>
                <option value="text">Free text</option>
              </select>
              <button type="button" className={smallSecondaryButtonClass} onClick={() => setItems((list) => list.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
          </div>
        </fieldset>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={smallButtonClass} disabled={pending} onClick={() => save(true)}>
          {pending ? "Saving..." : status === "approved" ? "Save" : "Approve and save"}
        </button>
        {status === "draft" ? (
          <button type="button" className={smallSecondaryButtonClass} disabled={pending} onClick={() => save(false)}>
            Save draft
          </button>
        ) : (
          <button type="button" className={smallSecondaryButtonClass} onClick={() => { setItems(initial.map(toEditable)); setEditing(false); }}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
