import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Card, Muted, Page } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { CoreError } from "@/lib/core/actor";
import { type Dashboard, type DashboardPerson, getDashboard } from "@/lib/core/dashboard";
import { formatDateRange } from "@/lib/dates";
import { formatMinor } from "@/lib/money";
import { describePayingFor } from "@/lib/trip/paying-for";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage(props: PageProps<"/dashboard/[groupId]">) {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <DashboardView {...props} />
      </Suspense>
    </Page>
  );
}

async function DashboardView({ params }: PageProps<"/dashboard/[groupId]">) {
  const { groupId } = await params;
  const actor = await requireActor(`/dashboard/${groupId}`);
  let data: Dashboard;
  try {
    data = await getDashboard(actor, groupId);
  } catch (e) {
    if (e instanceof CoreError && (e.code === "forbidden" || e.code === "not_found")) notFound();
    throw e;
  }
  const { group, trip, people, bookings, counts } = data;

  return (
    <>
      <div>
        <Link href={`/groups/${group.id}`} className="text-sm text-zinc-600 underline dark:text-zinc-400">
          {group.name}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        {trip ? (
          <Muted>
            {trip.name}
            {trip.start_date && trip.end_date ? ` · ${formatDateRange(trip.start_date, trip.end_date)}` : ""}
            {trip.budget_per_person_minor !== null && trip.budget_currency
              ? ` · about ${formatMinor(trip.budget_per_person_minor, trip.budget_currency)} a person`
              : ""}
          </Muted>
        ) : (
          <Muted>No trip yet.</Muted>
        )}
      </div>

      <section aria-label="RSVPs" className="grid grid-cols-4 gap-2 text-center">
        <Stat label="In" value={counts.in} />
        <Stat label="Maybe" value={counts.maybe} />
        <Stat label="Can't go" value={counts.out} />
        <Stat label="No answer" value={counts.noAnswer} />
      </section>

      <Card className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-medium">People</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {counts.profileComplete} of {counts.total} set up
          </p>
        </div>
        <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-800">
          {people.map((p) => (
            <PersonRow key={p.userId} person={p} hasTrip={!!trip} />
          ))}
        </ul>
      </Card>

      {trip ? (
        <Card className="flex flex-col gap-3">
          <h2 className="font-medium">Bookings</h2>
          {bookings.length === 0 ? (
            <Muted>Nothing booked yet.</Muted>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {bookings.map((b) => (
                <li key={b.id} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
                  <p className="font-medium">{b.name ?? "Booking"}</p>
                  <p className="text-zinc-600 dark:text-zinc-400">
                    {[
                      b.start_date && b.end_date ? formatDateRange(b.start_date, b.end_date) : null,
                      b.total_cost_minor !== null && b.currency ? formatMinor(b.total_cost_minor, b.currency) : null,
                      b.beds !== null ? `${b.beds} beds` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {b.confirmationCode ? (
                    <p className="text-zinc-600 dark:text-zinc-400">Confirmation: {b.confirmationCode}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-zinc-200 px-1 py-3 dark:border-zinc-800">
      <p className="text-xl font-semibold">{value}</p>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">{label}</p>
    </div>
  );
}

const RSVP_LABEL = { in: "In", maybe: "Maybe", out: "Can't go" } as const;

function PersonRow({ person: p, hasTrip }: { person: DashboardPerson; hasTrip: boolean }) {
  return (
    <li className="flex flex-col gap-0.5 py-3 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium">
          {p.displayName}
          {p.role === "organizer" ? <span className="ml-2 text-xs font-normal text-zinc-500">Organizer</span> : null}
        </p>
        {hasTrip ? <p className="shrink-0 text-zinc-600 dark:text-zinc-400">{p.rsvp ? RSVP_LABEL[p.rsvp] : "No answer"}</p> : null}
      </div>
      <p className={p.profileComplete ? "text-zinc-600 dark:text-zinc-400" : "text-amber-700 dark:text-amber-400"}>
        {p.profileComplete ? "Profile done" : "Not set up yet"}
        {hasTrip ? ` · Paying for: ${describePayingFor(p)}` : ""}
      </p>
    </li>
  );
}
