import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { getGroup } from "@/lib/core/groups";
import { getActiveTrip } from "@/lib/core/trips";
import { ImportFlow } from "@/app/import/[groupId]/import-flow";

export const metadata: Metadata = { title: "Add a booking" };

export default function ImportPage(props: PageProps<"/import/[groupId]">) {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Import {...props} />
      </Suspense>
    </Page>
  );
}

async function Import({ params }: PageProps<"/import/[groupId]">) {
  const { groupId } = await params;
  const actor = await requireActor(`/import/${groupId}`);
  const group = await getGroup(actor, groupId);
  if (!group || group.role !== "organizer") notFound();
  const trip = await getActiveTrip(actor, groupId);
  return (
    <ImportFlow
      groupId={group.id}
      groupName={group.name}
      trip={trip ? { name: trip.name, start_date: trip.start_date, end_date: trip.end_date } : null}
    />
  );
}
