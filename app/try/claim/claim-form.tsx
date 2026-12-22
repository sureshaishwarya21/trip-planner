"use client";

import { useActionState } from "react";
import { buttonClass, ErrorText, secondaryButtonClass } from "@/components/ui";
import { claimGuestTrip, type ClaimState, discardGuestTrip } from "./actions";

export function ClaimForm() {
  const [state, action, pending] = useActionState<ClaimState>(claimGuestTrip, null);
  return (
    <div className="flex flex-col gap-3">
      {state?.error ? <ErrorText>{state.error}</ErrorText> : null}
      <form action={action}>
        <button type="submit" className={buttonClass} disabled={pending}>
          {pending ? "Saving..." : "Save trip and list"}
        </button>
      </form>
      <form action={discardGuestTrip}>
        <button type="submit" className={secondaryButtonClass}>
          Don&apos;t save it
        </button>
      </form>
    </div>
  );
}
