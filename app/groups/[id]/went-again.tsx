"use client";

import { useState, useTransition } from "react";
import { answerWentAgainAction } from "@/app/groups/actions";
import { buttonClass } from "@/components/ui";

/** "Would you go again?", once, after a trip. */
export function WentAgain({ tripId, tripName }: { tripId: string; tripName: string }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  if (done) return <p role="status" className="text-sm">Thanks. That helps plan better trips.</p>;
  const answer = (yes: boolean) =>
    startTransition(async () => {
      const r = await answerWentAgainAction(tripId, yes).catch(() => ({ ok: false as const, error: "Couldn't save. Try again." }));
      if (r.ok) setDone(true);
      else setError(r.error);
    });
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{`Would you go again? (${tripName})`}</h2>
      <p className="text-sm text-muted">One tap, anonymous. Only the total is kept.</p>
      <div className="flex gap-2">
        <button type="button" className={buttonClass} onClick={() => answer(true)}>Yes</button>
        <button type="button" className="rounded-xl border border-line px-4 py-2 text-sm font-medium" onClick={() => answer(false)}>No</button>
      </div>
      {error ? <p role="alert" className="text-sm text-warn">{error}</p> : null}
    </div>
  );
}
