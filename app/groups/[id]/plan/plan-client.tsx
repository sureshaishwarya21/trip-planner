"use client";

import { useState, useTransition } from "react";
import { addPlanItemAction, draftPlanAction, finalPlanItemAction, type PlanResult, removePlanItemAction, votePlanItemAction } from "@/app/groups/[id]/plan-actions";

const fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const chip = "rounded-full border border-line px-3 py-1 text-sm hover:bg-surface-2 disabled:opacity-50";

function useAct() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<PlanResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : r.error);
      if (r.ok) after?.();
    });
  return { pending, error, run };
}

export function DraftPlan({ groupId, hasDraft }: { groupId: string; hasDraft: boolean }) {
  const { pending, error, run } = useAct();
  return (
    <div className="flex flex-col gap-1">
      <button type="button" disabled={pending} onClick={() => run(() => draftPlanAction(groupId))} className="self-start rounded-full bg-primary px-4 py-2 text-sm font-medium text-on-primary">
        {pending ? "Drafting..." : hasDraft ? "Redraft the plan" : "Draft a plan"}
      </button>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

export function PlanItemActions({ id, title, myVote, up, down, organizer, canRemove, final }: { id: string; title: string; myVote: -1 | 1 | null; up: number; down: number; organizer: boolean; canRemove: boolean; final: boolean }) {
  const { pending, error, run } = useAct();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending} aria-pressed={myVote === 1} aria-label={`Thumbs up: ${title}`} onClick={() => run(() => votePlanItemAction(id, myVote === 1 ? null : 1))} className={`${chip} ${myVote === 1 ? "border-primary bg-accent-bg" : ""}`}>
        👍 {up}
      </button>
      <button type="button" disabled={pending} aria-pressed={myVote === -1} aria-label={`Thumbs down: ${title}`} onClick={() => run(() => votePlanItemAction(id, myVote === -1 ? null : -1))} className={`${chip} ${myVote === -1 ? "border-primary bg-accent-bg" : ""}`}>
        👎 {down}
      </button>
      {organizer ? (
        <button type="button" disabled={pending} onClick={() => run(() => finalPlanItemAction(id, !final))} className={chip} aria-label={`${final ? "Unfinalize" : "Add to final plan"}: ${title}`}>
          {final ? "Move back" : "Add to plan"}
        </button>
      ) : null}
      {canRemove ? (
        <button type="button" disabled={pending} onClick={() => run(() => removePlanItemAction(id))} className="text-sm text-muted underline underline-offset-4" aria-label={`Remove ${title}`}>
          Remove
        </button>
      ) : null}
      {error ? <p className="w-full text-sm text-danger">{error}</p> : null}
    </div>
  );
}

export function AddPlanItem({ groupId, days }: { groupId: string; days: string[] }) {
  const [day, setDay] = useState(days[0]);
  const [time, setTime] = useState("");
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [done, setDone] = useState(false);
  const { pending, error, run } = useAct();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addPlanItemAction(groupId, { day, startTime: time || null, title, place: place || null }), () => {
          setTitle("");
          setPlace("");
          setTime("");
          setDone(true);
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <label className="flex flex-col gap-1 text-sm">
          <span>Idea</span>
          <input value={title} maxLength={120} required onChange={(e) => (setTitle(e.target.value), setDone(false))} className="rounded-xl border border-line bg-surface px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Time</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2" />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span>Day</span>
          <select value={day} onChange={(e) => setDay(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2">
            {days.map((d) => <option key={d} value={d}>{fmtDay.format(new Date(`${d}T00:00:00Z`))}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Where (optional)</span>
          <input value={place} maxLength={200} onChange={(e) => setPlace(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2" />
        </label>
      </div>
      <button type="submit" disabled={pending} className="self-start rounded-full border border-line px-4 py-2 text-sm font-medium">
        {pending ? "Adding..." : "Suggest it"}
      </button>
      {done ? <p role="status" className="text-sm">Added. Everyone can vote on it.</p> : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </form>
  );
}
