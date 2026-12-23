"use client";

import { useState, useTransition } from "react";
import { fakeDoorClickAction } from "@/app/groups/actions";

/** The fake door: counts a click and says it's free. Nothing else changes. */
export function FakeDoor({ tripId, price, appName }: { tripId: string; price: string | null; appName: string }) {
  const [clicked, setClicked] = useState(false);
  const [, startTransition] = useTransition();
  if (clicked) return <p role="status" className="text-sm">{`It's free while ${appName} is in early access.`}</p>;
  return (
    <button
      type="button"
      className="self-start rounded-xl border border-line px-4 py-2 text-sm font-medium"
      onClick={() => {
        setClicked(true);
        startTransition(async () => {
          await fakeDoorClickAction(tripId).catch(() => null);
        });
      }}
    >
      {price ? `Unlock premium planning, ${price}` : "Unlock premium planning"}
    </button>
  );
}
