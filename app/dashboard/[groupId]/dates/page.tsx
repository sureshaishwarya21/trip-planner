import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Muted } from "@/components/ui";
import { notFound } from "next/navigation";
import { requireActor } from "@/lib/auth/session";
import { getRole } from "@/lib/core/groups";
import { getActiveTrip } from "@/lib/core/trips";
import { formatDateRange } from "@/lib/dates";

export const metadata: Metadata = { title: "Dates" };

export default function DatesPage(props: PageProps<"/dashboard/[groupId]/dates">) {
  return (
    <Suspense fallback={<Muted>Loading...</Muted>}>
      <Dates {...props} />
    </Suspense>
  );
}

/** Wave 2 adds calendar connect, the free/busy grid and best windows here. */
async function Dates({ params }: PageProps<"/dashboard/[groupId]/dates">) {
  const { groupId } = await params;
  const actor = await requireActor(`/dashboard/${groupId}/dates`);
  // Organizers only; checked here too, since the layout renders in parallel.
  if ((await getRole(actor, groupId)) !== "organizer") notFound();
  const trip = await getActiveTrip(actor, groupId);
  const fixed = trip?.start_date && trip.end_date;
  return (
    <Card label="Dates" className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{fixed ? "Dates are set" : "Pick dates"}</h2>
      {fixed ? (
        <p className="text-sm">{formatDateRange(trip.start_date!, trip.end_date!)}</p>
      ) : (
        <p className="text-sm text-muted">Finding dates from everyone&apos;s calendars is coming next. For now, set dates by text or in the chat.</p>
      )}
    </Card>
  );
}
