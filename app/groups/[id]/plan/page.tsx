import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Card, Muted, Page, PageTitle, Pill } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { getGroup } from "@/lib/core/groups";
import { listItinerary } from "@/lib/core/itinerary";
import { AddPlanItem, DraftPlan, PlanItemActions } from "@/app/groups/[id]/plan/plan-client";

export const metadata: Metadata = { title: "Plan" };
const fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const time12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export default function PlanPage(props: PageProps<"/groups/[id]/plan">) {
  return (
    <Page width="wide">
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Plan {...props} />
      </Suspense>
    </Page>
  );
}

async function Plan({ params }: PageProps<"/groups/[id]/plan">) {
  const { id } = await params;
  const actor = await requireActor(`/groups/${id}/plan`);
  const group = await getGroup(actor, id);
  if (!group) notFound();
  const organizer = group.role === "organizer";
  const view = await listItinerary(actor, id);
  const title = <PageTitle eyebrow={<Link href={`/groups/${id}`} className="underline underline-offset-4">{group.name}</Link>}>Plan</PageTitle>;
  if (!view) {
    return (
      <div className="flex flex-col gap-6">
        {title}
        <Card><Muted>The plan opens once the trip has dates.</Muted></Card>
      </div>
    );
  }
  const days: string[] = [];
  for (let d = new Date(`${view.trip.start_date}T00:00:00Z`); d <= new Date(`${view.trip.end_date}T00:00:00Z`) && days.length < 31; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const finalCount = view.items.filter((i) => i.status === "final").length;

  return (
    <div className="flex flex-col gap-6">
      {title}
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {days.map((day) => {
            const items = view.items.filter((i) => i.day === day);
            return (
              <Card key={day} label={fmtDay.format(new Date(`${day}T00:00:00Z`))} className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold">{fmtDay.format(new Date(`${day}T00:00:00Z`))}</h2>
                {items.length ? (
                  <ul className="flex flex-col gap-3">
                    {items.map((i) => (
                      <li key={i.id} className={`flex flex-col gap-2 rounded-2xl border p-3 ${i.status === "final" ? "border-primary" : "border-line"}`}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-medium">
                            {i.startTime ? <span className="text-muted">{time12(i.startTime)} · </span> : null}
                            {i.title}
                          </p>
                          {i.status === "final" ? <Pill>In the plan</Pill> : <span className="text-xs text-muted">{i.source === "ai" ? "Drafted" : "Suggested"}</span>}
                        </div>
                        {i.place || i.details ? <p className="text-sm text-muted">{[i.place, i.details].filter(Boolean).join(" · ")}</p> : null}
                        <PlanItemActions id={i.id} title={i.title} myVote={i.myVote} up={i.up} down={i.down} organizer={organizer} canRemove={organizer || (i.mine && i.status === "proposed")} final={i.status === "final"} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Muted>Nothing yet.</Muted>
                )}
              </Card>
            );
          })}
        </div>
        <div className="flex flex-col gap-6">
          {organizer ? (
            <Card label="Draft" className="flex flex-col gap-3">
              <h2 className="font-semibold">Draft</h2>
              <Muted>A draft from your bookings and what the group picked. Everyone votes, and you add the keepers to the plan. Redrafting replaces only drafted items nobody added to the plan.</Muted>
              <DraftPlan groupId={id} hasDraft={view.items.some((i) => i.source === "ai")} />
            </Card>
          ) : null}
          <Card label="Suggest something" className="flex flex-col gap-3">
            <h2 className="font-semibold">Suggest something</h2>
            <AddPlanItem groupId={id} days={days} />
          </Card>
          <Card className="flex flex-col gap-1">
            <p className="text-sm">{finalCount ? `${finalCount} item${finalCount === 1 ? " is" : "s are"} in the plan.` : "Nothing is in the plan yet."}</p>
            <Muted>Items in the plan show up in the trip calendar you can subscribe to from the trip page.</Muted>
          </Card>
        </div>
      </div>
    </div>
  );
}
