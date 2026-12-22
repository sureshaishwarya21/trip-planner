import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { APP_NAME } from "@/lib/config";
import { getGroup, listMyGroups } from "@/lib/core/groups";
import { getActiveTrip } from "@/lib/core/trips";
import { formatDateRange } from "@/lib/dates";
import { smsHref } from "@/lib/messaging/number";
import { DashboardNav } from "@/app/dashboard/[groupId]/nav";

/**
 * The organizer dashboard's frame, per the PM's design boards: Overview,
 * Questions and Dates tabs (a side menu on desktop), a trip switcher, and a
 * "Back to texts" link for organizers who came from the text thread.
 */
export default function DashboardLayout(props: LayoutProps<"/dashboard/[groupId]">) {
  return (
    <Page width="wide">
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Shell {...props} />
      </Suspense>
    </Page>
  );
}

async function Shell({ params, children }: LayoutProps<"/dashboard/[groupId]">) {
  const { groupId } = await params;
  const actor = await requireActor(`/dashboard/${groupId}`);
  const [group, groups, trip] = await Promise.all([getGroup(actor, groupId), listMyGroups(actor), getActiveTrip(actor, groupId).catch(() => null)]);
  if (!group || group.role !== "organizer") notFound();
  const trips = groups.filter((g) => g.role === "organizer").map((g) => ({ id: g.id, name: g.name }));
  const subtitle = trip
    ? [trip.start_date && trip.end_date ? formatDateRange(trip.start_date, trip.end_date) : "Dates not set", trip.destination].filter(Boolean).join(" · ")
    : "No trip yet";
  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
      <DashboardNav groupId={group.id} trips={trips} backToTexts={smsHref()} appName={APP_NAME} />
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted">Organizer dashboard</p>
          <h1 className="text-2xl font-bold md:text-3xl">{trip?.name ?? group.name}</h1>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
