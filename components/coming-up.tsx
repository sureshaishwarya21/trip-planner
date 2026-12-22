import { Card, Muted } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { DeadlinesForm, FlightBooked } from "@/components/coming-up-client";
import type { Actor } from "@/lib/core/actor";
import { myDueSoon } from "@/lib/core/deadlines";
import { dayLabel, type DeadlineKind } from "@/lib/reminders/plan";

/** The viewer's deadlines in the next two weeks, and the organizer's deadline settings. */
export async function ComingUpCard({ actor, groupId, tripId, organizer, international }: { actor: Actor; groupId: string; tripId: string; organizer: boolean; international: boolean }) {
  const due = await myDueSoon(actor, groupId).catch(() => null);
  if (!due) return null;
  if (!organizer && !due.deadlines.length) return null;
  const kinds: DeadlineKind[] = international ? ["vote", "flight", "pay", "passport"] : ["vote", "flight", "pay"];
  const hasFlightDeadline = due.deadlines.some((d) => d.kind === "flight");
  return (
    <Card label="Coming up" className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Coming up</h2>
      {due.items.length ? (
        <ul className="flex flex-col gap-2 text-sm">
          {due.items.map((d) => (
            <li key={d.kind} className={`flex flex-wrap items-baseline justify-between gap-2 rounded-xl px-3 py-2 ${d.stage === "due" || d.stage === "past" ? "bg-warn-bg" : "bg-surface-2"}`}>
              <span className="font-medium">{d.label}</span>
              <span className="text-muted">{d.stage === "due" ? "Today" : d.stage === "past" ? `Was due ${dayLabel(d.due)}` : `By ${dayLabel(d.due)}`}</span>
            </li>
          ))}
        </ul>
      ) : due.deadlines.length ? (
        <Muted>Nothing due from you in the next two weeks.</Muted>
      ) : null}
      {hasFlightDeadline ? <FlightBooked tripId={tripId} booked={due.flightBooked} /> : null}
      {organizer ? (
        <details className="flex flex-col gap-3" open={!due.deadlines.length}>
          <summary className="cursor-pointer text-sm font-medium">Set deadlines</summary>
          <Muted>Everyone sees these here. People who have texted {APP_NAME} get a text three days before and on the day, from 9am to 8pm their time.</Muted>
          <DeadlinesForm groupId={groupId} kinds={kinds} current={Object.fromEntries(due.deadlines.map((d) => [d.kind, d.dueDate]))} />
        </details>
      ) : null}
    </Card>
  );
}
