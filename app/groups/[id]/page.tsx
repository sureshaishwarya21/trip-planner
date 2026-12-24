import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { ButtonLink, Card, Muted, Page } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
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
import { getDateVote, getMyAvailability } from "@/lib/core/availability";
import { listSuggestions } from "@/lib/core/suggestions";
import { daysBetween } from "@/lib/availability/solver";
import { DateVote, MyDays } from "@/app/groups/[id]/dates";
import { PlacePicker } from "@/app/groups/[id]/places";
import { listListings } from "@/lib/core/listings";
import { AddMyFlight } from "@/app/groups/[id]/my-flight";
import { getMyFlight } from "@/lib/core/flights";
import { myFlightPoints } from "@/lib/core/points";
import { PointsAdvice } from "@/components/points-advice";
import { formatLocal, stopsLabel } from "@/lib/flights/format";
import { getMyProfile } from "@/lib/core/profiles";
import { TripAreaCard } from "@/components/trip-area";
import { OutingsCard } from "@/components/outings";
import { ComingUpCard } from "@/components/coming-up";
import { getMoneyView } from "@/lib/core/money";
import { listItinerary } from "@/lib/core/itinerary";
import { pendingWentAgain } from "@/lib/core/went-again";
import { FAKE_DOOR_MIN_PEOPLE, fakeDoor } from "@/lib/config";
import { WentAgain } from "@/app/groups/[id]/went-again";
import { FakeDoor } from "@/app/groups/[id]/fake-door";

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
  const actor = await requireActor(`/groups/${id}`);
  const group = await getGroup(actor, id);
  if (!group) notFound();

  const [trip, invite, profileDone, wentAgain] = await Promise.all([
    getActiveTrip(actor, id),
    group.role === "organizer" ? getInviteToken(actor, id) : Promise.resolve(null),
    isMyProfileComplete(actor),
    pendingWentAgain(actor, id).catch(() => null),
  ]);
  const door = fakeDoor();
  const showDoor = door.on && group.role === "organizer" && !!trip && trip.dates_status === "locked" && group.memberCount >= FAKE_DOOR_MIN_PEOPLE;
  const [rsvps, bookings] = trip
    ? await Promise.all([rsvpSummary(actor, trip.id), listBookings(actor, trip.id)])
    : [null, []];
  const planning = !!trip && !!trip.window_start && !!trip.window_end && trip.dates_status !== "locked" && !(trip.start_date && trip.end_date && trip.dates_status === "none");
  const [myDays, vote, ideas, places] = trip
    ? await Promise.all([
        planning ? getMyAvailability(actor, trip.id) : Promise.resolve(null),
        trip.dates_status === "voting" ? getDateVote(actor, id) : Promise.resolve(null),
        listSuggestions(actor, trip.id),
        listListings(actor, trip.id),
      ])
    : [null, null, [], []];
  const acceptedIdeas = ideas.filter((s) => s.status === "accepted");
  const showFlights = !!trip && (trip.needs_flights || !!trip.destination_airport);
  const [myFlight, me, myPoints] = showFlights && trip ? await Promise.all([getMyFlight(actor, trip.id), getMyProfile(actor), myFlightPoints(actor, trip.id).catch(() => null)]) : [null, null, null];
  const own = (src: string[]) =>
    Object.fromEntries((myDays?.days ?? []).filter((d) => src.includes(d.source) && d.status !== "free").map((d) => [d.day, d.status as "busy" | "soft"]));
  const feed = trip ? `${appUrl().replace(/^https?:/, "webcal:")}/api/ics/${trip.ics_token}` : null;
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
        <Card className="flex flex-col gap-3 border-accent bg-warn-bg">
          <p className="text-sm">Your group needs your profile: your name, home airport, and citizenship take about a minute.</p>
          <ButtonLink href={`/profile?next=${encodeURIComponent(`/groups/${group.id}`)}`}>Finish your profile</ButtonLink>
        </Card>
      ) : null}

      {wentAgain ? (
        <Card label="Would you go again?">
          <WentAgain tripId={wentAgain.tripId} tripName={wentAgain.tripName} />
        </Card>
      ) : null}

      {showDoor && trip ? (
        <Card label="Premium planning" className="flex flex-col gap-2">
          <FakeDoor tripId={trip.id} price={door.price} appName={APP_NAME} />
        </Card>
      ) : null}

      {vote && vote.options.length ? (
        <Card label="Vote on dates" className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">Which dates work?</h2>
            <Muted>Vote on each option. Your organizer locks the dates.</Muted>
          </div>
          <DateVote options={vote.options.map((o) => ({ ...o, label: formatDateRange(o.start, o.end) }))} />
        </Card>
      ) : null}

      {trip && places.length ? (
        <Card label="Places to stay" className="flex flex-col gap-3">
          <div id="places-to-stay">
            <h2 className="text-lg font-semibold">Which place should we book?</h2>
            <Muted>Pick one. Prices and availability are on each listing. {APP_NAME} doesn&apos;t book anything.</Muted>
          </div>
          <PlacePicker tripId={trip.id} places={places} />
        </Card>
      ) : null}

      {planning && trip && myDays ? (
        <Card label="Your dates" className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">When can&apos;t you go?</h2>
            <Muted>
              Mark the days you&apos;re busy between {formatDateRange(trip.window_start!, trip.window_end!)}. Or{" "}
              <a className="text-primary underline underline-offset-4" href={`/profile`}>connect a calendar</a>, or text {APP_NAME} the days you&apos;re free.
            </Muted>
          </div>
          <MyDays tripId={trip.id} days={daysBetween(trip.window_start!, trip.window_end!)} initial={own(["manual", "text"]) } fromCalendar={own(["google", "ical"])} freeDaysOnly={myDays.freeDaysOnly} />
        </Card>
      ) : null}

      {trip ? (
        <Suspense fallback={null}>
          <ComingUpCard actor={actor} groupId={group.id} tripId={trip.id} organizer={group.role === "organizer"} international={!!trip.international} />
        </Suspense>
      ) : null}
      {trip ? (
        <Suspense fallback={null}>
          <CostsCard actor={actor} groupId={group.id} />
        </Suspense>
      ) : null}
      {trip?.start_date ? (
        <Suspense fallback={null}>
          <PlanCard actor={actor} groupId={group.id} />
        </Suspense>
      ) : null}

      {trip?.destination ? (
        <Suspense fallback={null}>
          <TripAreaCard actor={actor} tripId={trip.id} groupId={group.id} organizer={group.role === "organizer"} />
        </Suspense>
      ) : null}
      {trip ? (
        <Suspense fallback={null}>
          <OutingsCard actor={actor} tripId={trip.id} />
        </Suspense>
      ) : null}

      {showFlights && trip && myFlight ? (
        <Card label="Your flight" className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">Your flight</h2>
            <Muted>{myFlight.pick ? "Your organizer picked this one for you, balancing price and when everyone lands. You book it yourself." : "Add flights you're looking at, and your organizer will recommend one that works with the group."}</Muted>
          </div>
          {myFlight.pick ? (
            <div className="flex flex-col gap-2 rounded-xl bg-good-bg p-3 text-sm">
              <p className="font-medium">
                {myFlight.pick.airline} {myFlight.pick.flightNumbers ?? ""} · {formatMinor(myFlight.pick.priceMinor, myFlight.pick.currency)}
              </p>
              <p className="text-muted">
                {myFlight.pick.origin} {formatLocal(myFlight.pick.departLocal)} to {myFlight.pick.destination} {formatLocal(myFlight.pick.arriveLocal)} · {stopsLabel(myFlight.pick.stops)}
              </p>
              <a href={myFlight.pick.bookingUrl} target="_blank" rel="noopener noreferrer" className="self-start font-medium text-primary underline underline-offset-4">
                Book this flight
              </a>
            </div>
          ) : null}
          {myFlight.options.length ? (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {myFlight.options.map((o) => (
                <li key={o.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    {o.airline} · {o.origin} to {o.destination} · lands {formatLocal(o.arriveLocal)} · {stopsLabel(o.stops)}
                  </span>
                  <span className="font-medium">{formatMinor(o.priceMinor, o.currency)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {trip.destination_airport ? <PointsAdvice advice={myPoints} profileHref={`/profile?next=${encodeURIComponent(`/groups/${group.id}`)}`} /> : null}
          <AddMyFlight tripId={trip.id} origin={me?.homeAirports[0]} destination={trip.destination_airport ?? undefined} date={trip.start_date ?? undefined} currency={myFlight.currency} />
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
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line"
                  }`}
                >
                  {r === "in" ? "Yes" : r === "maybe" ? "Maybe" : "No"}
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

          {acceptedIdeas.length ? (
            <div>
              <h3 className="mb-2 text-sm font-medium">Ideas</h3>
              <ul className="flex flex-col gap-1 text-sm">
                {acceptedIdeas.map((s) => (
                  <li key={s.id}>
                    <span className="font-medium">{s.title}</span> <span className="text-muted">{s.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {feed && trip.start_date && trip.end_date ? (
            <a className="text-sm font-medium text-primary underline underline-offset-4" href={feed}>
              Add the trip to your calendar
            </a>
          ) : null}

          {bookings.length > 0 ? (
            <div>
              <h3 className="mb-2 text-sm font-medium">Booked</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {bookings.map((b) => (
                  <li key={b.id} className="rounded-xl bg-surface-2 p-3">
                    <p className="font-medium">{b.name}</p>
                    <p className="text-muted">
                      {b.start_date && b.end_date ? `${formatDateRange(b.start_date, b.end_date)} · ` : ""}
                      {b.total_cost_minor !== null && b.currency ? formatMinor(b.total_cost_minor, b.currency) : ""}
                    </p>
                    {b.confirmationCode ? (
                      <p className="text-muted">Confirmation: {b.confirmationCode}</p>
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
      <dt className="text-muted">
        {label} ({people.length})
      </dt>
      <dd>{people.map((p) => p.displayName).join(", ")}</dd>
    </div>
  );
}

/** Your balance in one line, with the way to the Costs page. */
async function CostsCard({ actor, groupId }: { actor: Parameters<typeof getMoneyView>[0]; groupId: string }) {
  const view = await getMoneyView(actor, groupId).catch(() => null);
  if (!view) return null;
  const money = (m: number) => formatMinor(m, view.currency);
  const name = (uid: string) => view.people.find((p) => p.userId === uid)?.name ?? "No name yet";
  const owe = view.transfers.filter((t) => t.from === actor.userId);
  const owed = view.transfers.filter((t) => t.to === actor.userId);
  const line = owe.length
    ? `You owe ${owe.map((t) => `${name(t.to)} ${money(t.amountMinor)}`).join(" and ")}.`
    : owed.length
      ? `You're owed ${money(owed.reduce((s, t) => s + t.amountMinor, 0))}.`
      : view.expenses.length
        ? "You're all square."
        : "Track shared costs and settle up with Venmo, Cash App or PayPal.";
  return (
    <Card label="Costs" className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">Costs</h2>
        <Muted>{line}</Muted>
      </div>
      <ButtonLink href={`/groups/${groupId}/costs`} variant="secondary">
        {owe.length ? "Pay or view costs" : "View costs"}
      </ButtonLink>
    </Card>
  );
}

/** The day-by-day plan: how much is decided, and the way in. */
async function PlanCard({ actor, groupId }: { actor: Parameters<typeof listItinerary>[0]; groupId: string }) {
  const view = await listItinerary(actor, groupId).catch(() => null);
  if (!view) return null;
  const final = view.items.filter((i) => i.status === "final").length;
  const open = view.items.length - final;
  const line = view.items.length ? `${final} in the plan, ${open} to vote on.` : "Draft a day-by-day plan and let everyone vote.";
  return (
    <Card label="Plan" className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">Plan</h2>
        <Muted>{line}</Muted>
      </div>
      <ButtonLink href={`/groups/${groupId}/plan`} variant="secondary">
        {open ? "Vote on the plan" : "Open the plan"}
      </ButtonLink>
    </Card>
  );
}
