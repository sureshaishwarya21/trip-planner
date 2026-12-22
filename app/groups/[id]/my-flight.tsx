"use client";

import { FlightForm } from "@/components/flight-form";
import { addMyFlightAction } from "@/app/groups/actions";

export function AddMyFlight(props: { tripId: string; origin?: string; destination?: string; date?: string; currency: string }) {
  return (
    <details className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-medium">Add a flight you found</summary>
      <div className="mt-3">
        <FlightForm defaultOrigin={props.origin} defaultDestination={props.destination} defaultDate={props.date} currency={props.currency} submit={(o) => addMyFlightAction(props.tripId, o)} />
      </div>
    </details>
  );
}
