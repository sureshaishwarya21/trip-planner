import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { ButtonLink, Card, Muted, Page } from "@/components/ui";
import { getActor } from "@/lib/auth/session";
import { getGroup, getInviteToken } from "@/lib/core/groups";
import { isMyProfileComplete } from "@/lib/core/profiles";
import { getActiveTrip, rsvpSummary, type RsvpPerson } from "@/lib/core/trips";
import { listBookings } from "@/lib/core/bookings";
import { formatMinor } from "@/lib/money";
import { appUrl } from "@/lib/url";
import { rsvpAction } from "@/app/groups/actions";
import { CopyField } from "@/components/copy-field";
import { formatDateRange } from "@/lib/dates";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Group" };

export default function GroupPage(props: PageProps<"/groups/[id]">) {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Group {...props} />
      </Suspense>
    </Page>
  );
}

async function Group({ params }: PageProps<"/groups/[id]">) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) notFound();
  const group = await getGroup(actor, id);
  if (!group) notFound();

  const [trip, invite, profileDone] = await Promise.all([
    getActiveTrip(actor, id),
    group.role === "organizer" ? getInviteToken(actor, id) : Promise.resolve(null),
    isMyProfileComplete(actor),
  ]);
  const [rsvps, bookings] = trip
    ? await Promise.all([rsvpSummary(actor, trip.id), listBookings(actor, trip.id)])
    : [null, []];
  const mine = rsvps
    ? (["in", "maybe", "out"] as const).find((k) => rsvps[k].some((p) => p.userId === actor.userId))
    : undefined;

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{group.name}</h1>
        <Muted>
          {group.memberCount} {group.memberCount === 1 ? "member" : "members"}
          {group.role === "organizer" ? " · You're an organizer" : ""}
        </Muted>
      </div>

      {!profileDone ? (
        <Card className="flex flex-col gap-3 border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950">
          <p className="text-sm">Your group needs your profile: your name, home airport, and citizenship take about a minute.</p>
          <ButtonLink href={`/profile?next=${encodeURIComponent(`/groups/${group.id}`)}`}>Finish your profile</ButtonLink>
        </Card>
      ) : null}

      {trip ? (
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-semibold">{trip.name}</h2>
            {trip.start_date && trip.end_date ? (
              <Muted>{formatDateRange(trip.start_date, trip.end_date)}</Muted>
            ) : null}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Are you going?</p>
            <form action={rsvpAction} className="grid grid-cols-3 gap-2">
              <input type="hidden" name="trip_id" value={trip.id} />
              {(["in", "maybe", "out"] as const).map((r) => (
                <button
                  key={r}
                  type="submit"
                  name="rsvp"
                  value={r}
                  aria-pressed={mine === r}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium ${
                    mine === r
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
                      : "border-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  {r === "in" ? "I'm in" : r === "maybe" ? "Maybe" : "Can't go"}
                </button>
              ))}
            </form>
          </div>

          {rsvps ? (
            <dl className="grid gap-2 text-sm">
              <RsvpRow label="In" people={rsvps.in} />
              <RsvpRow label="Maybe" people={rsvps.maybe} />
              <RsvpRow label="Can't go" people={rsvps.out} />
              <RsvpRow label="No answer yet" people={rsvps.noAnswer} />
            </dl>
          ) : null}

          {bookings.length > 0 ? (
            <div>
              <h3 className="mb-2 text-sm font-medium">Booked</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {bookings.map((b) => (
                  <li key={b.id} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
                    <p className="font-medium">{b.name}</p>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      {b.start_date && b.end_date ? `${formatDateRange(b.start_date, b.end_date)} · ` : ""}
                      {b.total_cost_minor !== null && b.currency ? formatMinor(b.total_cost_minor, b.currency) : ""}
                    </p>
                    {b.confirmationCode ? (
                      <p className="text-zinc-600 dark:text-zinc-400">Confirmation: {b.confirmationCode}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : (
        <Card>
          <Muted>No trip yet. Your organizer will add it here.</Muted>
        </Card>
      )}

      <ButtonLink href={`/chat?group=${group.id}`} variant="secondary">
        Chat with {APP_NAME}
      </ButtonLink>
      {profileDone ? (
        <ButtonLink href={`/profile?next=${encodeURIComponent(`/groups/${group.id}`)}`} variant="secondary">
          Your profile
        </ButtonLink>
      ) : null}

      {group.role === "organizer" ? (
        <Card className="flex flex-col gap-3">
          <h2 className="font-medium">Organizer</h2>
          {invite ? (
            <>
              <Muted>Share this link in your group chat. Anyone with it can join.</Muted>
              <CopyField value={`${appUrl()}/join/${invite}`} label="Invite link" />
            </>
          ) : null}
          <ButtonLink href={`/dashboard/${group.id}`} variant="secondary">
            Dashboard
          </ButtonLink>
          {!trip ? (
            <ButtonLink href={`/import/${group.id}`} variant="secondary">
              Add a booked trip
            </ButtonLink>
          ) : (
            <ButtonLink href={`/import/${group.id}`} variant="secondary">
              Add another booking
            </ButtonLink>
          )}
        </Card>
      ) : null}
    </>
  );
}

function RsvpRow({ label, people }: { label: string; people: RsvpPerson[] }) {
  if (people.length === 0) return null;
  return (
    <div>
      <dt className="text-zinc-500">
        {label} ({people.length})
      </dt>
      <dd>{people.map((p) => p.displayName).join(", ")}</dd>
    </div>
  );
}
