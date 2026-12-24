import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, Muted, Pill } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { getFlightsView } from "@/lib/core/flights";
import { groupPoints } from "@/lib/points/group";
import { getRole } from "@/lib/core/groups";
import { formatDateRange } from "@/lib/dates";
import { formatLocal, formatSpread, stopsLabel } from "@/lib/flights/format";
import { formatMinor } from "@/lib/money";
import { flightSearchMode } from "@/lib/providers/flights";
import { AddFlightFor, FlightSettingsForm, RemoveFlight, SearchFlights, ShareFlights } from "@/app/dashboard/[groupId]/flights/flights-client";

export const metadata: Metadata = { title: "Flights" };

export default function FlightsPage(props: PageProps<"/dashboard/[groupId]/flights">) {
  return (
    <Suspense fallback={<Muted>Loading...</Muted>}>
      <Flights {...props} />
    </Suspense>
  );
}

async function Flights({ params }: PageProps<"/dashboard/[groupId]/flights">) {
  const { groupId } = await params;
  const actor = await requireActor(`/dashboard/${groupId}/flights`);
  // Organizers only; checked here too, since the layout renders in parallel.
  if ((await getRole(actor, groupId)) !== "organizer") notFound();
  const view = await getFlightsView(actor, groupId).catch(() => null);
  const points = view ? await groupPoints(actor, groupId).catch(() => null) : null;
  if (!view) return <Muted>Start a trip first, by text or in the chat.</Muted>;
  const { trip, travelers, recommendation: rec } = view;
  const money = (minor: number) => formatMinor(minor, trip.flight_currency);
  const withOptions = travelers.filter((t) => t.options.length);
  const shared = !!trip.flight_picks_shared_at;

  return (
    <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <Card label="Flight settings" className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-semibold">Flights</h2>
            <p className="text-sm text-muted">
              {trip.start_date && trip.end_date ? `${formatDateRange(trip.start_date, trip.end_date)}. ` : "Lock the dates to search flights. "}
              Pick what matters and everyone gets one recommended flight. Each person books their own.
            </p>
          </div>
          <FlightSettingsForm groupId={groupId} airport={trip.destination_airport} weights={view.weights} />
          <SearchFlights groupId={groupId} mode={flightSearchMode()} />
        </Card>

        <Card label="Everyone's flights" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Everyone&apos;s flights</h2>
            <p className="text-sm text-muted">
              {withOptions.length} of {travelers.length} have flight options
            </p>
          </div>
          <ul className="flex flex-col gap-4">
            {travelers.map((t) => {
              const pickId = rec?.picks[t.userId];
              const pick = t.options.find((o) => o.id === pickId);
              const gap = rec?.gaps[t.userId] ?? 0;
              return (
                <li key={t.userId} className="flex flex-col gap-3 rounded-2xl border border-line p-4" aria-label={t.name}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">{t.name}</p>
                    <p className="text-sm text-muted">{t.homeAirports.length ? `From ${t.homeAirports.join(", ")}` : "No home airport yet"}</p>
                  </div>
                  {points?.byPerson[t.userId]?.canUsePoints ? (
                    <p className="self-start rounded-full bg-surface-2 px-3 py-1 text-xs font-medium">
                      Has enough points{points.byPerson[t.userId].savingsMinor ? `, could save about ${money(points.byPerson[t.userId].savingsMinor!)} (estimate)` : ""}
                    </p>
                  ) : null}
                  {pick ? (
                    <div className="rounded-xl bg-good-bg p-3 text-sm">
                      <p className="font-medium">
                        Recommended: {pick.airline} {pick.flightNumbers ?? ""} · {money(pick.priceMinor)}
                      </p>
                      <p className="text-muted">
                        {pick.origin} to {pick.destination}, lands {formatLocal(pick.arriveLocal)} · {stopsLabel(pick.stops)}
                        {gap > 0 ? ` · ${money(gap)} more than their cheapest` : " · their cheapest"}
                      </p>
                    </div>
                  ) : null}
                  {t.options.length ? (
                    <details>
                      <summary className="cursor-pointer text-sm font-medium">
                        {t.options.length} {t.options.length === 1 ? "option" : "options"}, from {money(t.options[0].priceMinor)}
                      </summary>
                      <ul className="mt-2 flex flex-col divide-y divide-line text-sm">
                        {t.options.map((o) => (
                          <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <span>
                              {o.airline} {o.flightNumbers ?? ""} · {o.origin} to {o.destination} · lands {formatLocal(o.arriveLocal)} · {stopsLabel(o.stops)}
                              {o.source === "search" ? <span className="text-muted"> · search</span> : null}
                            </span>
                            <span className="flex items-center gap-3">
                              <span className="font-medium">{money(o.priceMinor)}</span>
                              <RemoveFlight id={o.id} label={`${o.airline} ${money(o.priceMinor)} for ${t.name}`} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : (
                    <Muted>No flights yet.</Muted>
                  )}
                  <AddFlightFor groupId={groupId} userId={t.userId} name={t.name} origin={t.homeAirports[0]} destination={trip.destination_airport ?? undefined} date={trip.start_date ?? undefined} currency={trip.flight_currency} />
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <div className="flex flex-col gap-6">
        {points ? (
          <Card label="Points" className="flex flex-col gap-2">
            <h2 className="font-semibold">Points</h2>
            <p className="text-sm">
              {points.count
                ? `${points.count} ${points.count === 1 ? "person" : "people"} could cover flights with points, saving about ${money(points.savingsMinor)} (estimate).`
                : "Nobody's cards and programs cover a flight yet."}
            </p>
            <p className="text-xs text-muted">From the cards and rough balances people added on their own profiles. You see only who has enough points, never how many. Each person sees their own suggestion.</p>
          </Card>
        ) : null}
        <Card label="The group's set" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">The group&apos;s set</h2>
            {shared ? <Pill tone={view.picksStale ? "warn" : "good"}>{view.picksStale ? "Out of date" : "Shared"}</Pill> : null}
          </div>
          {rec ? (
            <>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-muted">Total</dt>
                <dd className="text-right font-medium">{money(rec.breakdown.totalMinor)}</dd>
                <dt className="text-muted">Landing spread</dt>
                <dd className="text-right font-medium">{formatSpread(rec.breakdown.spreadMinutes)}</dd>
                <dt className="text-muted">Stops</dt>
                <dd className="text-right font-medium">{rec.breakdown.stops}</dd>
                <dt className="text-muted">Most anyone pays over their cheapest</dt>
                <dd className="text-right font-medium">{money(rec.breakdown.worstGapMinor)}</dd>
              </dl>
              <p className="text-xs text-muted">Sharing shows each person only their own flight and a link to book it.</p>
              <ShareFlights groupId={groupId} shared={shared} stale={view.picksStale} />
            </>
          ) : (
            <Muted>Once people have flight options, the recommended set shows here.</Muted>
          )}
        </Card>
      </div>
    </div>
  );
}
