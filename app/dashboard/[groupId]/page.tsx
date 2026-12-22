import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, Muted, Pill, smallButtonClass, smallSecondaryButtonClass } from "@/components/ui";
import { formatUsd } from "@/lib/agent/cost";
import { requireActor } from "@/lib/auth/session";
import { limitsFor } from "@/lib/agent/limits";
import { CoreError } from "@/lib/core/actor";
import { type Dashboard, type DashboardPerson, getDashboard } from "@/lib/core/dashboard";
import { formatDateRange } from "@/lib/dates";
import { formatMinor } from "@/lib/money";
import { BUDGET_OPTIONS, COUNTRIES, PACE_OPTIONS } from "@/lib/profile/options";
import { describePayingFor } from "@/lib/trip/paying-for";
import { parsePlan, planRows } from "@/lib/trips/plan";
import type { Trip } from "@/lib/core/trips";
import type { Count } from "@/lib/trip/preferences";
import type { TripQuestion } from "@/lib/trip/questions";
import { decideJoinRequestAction } from "@/app/groups/actions";
import { PhoneHandoff } from "@/components/phone-handoff";
import { NameNeeded } from "@/components/name-needed";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage(props: PageProps<"/dashboard/[groupId]">) {
  return (
    <Suspense fallback={<Muted>Loading...</Muted>}>
      <DashboardView {...props} />
    </Suspense>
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
  const { group, trip, people, bookings, counts, joinRequests, questions, preferences, usage } = data;
  const notStarted = people.filter((p) => p.status === "invited");
  const myNameMissing = people.some((p) => p.userId === actor.userId && !p.displayName);

  return (
    <>
      {myNameMissing ? <NameNeeded /> : null}
      {joinRequests.length ? (
        <Card label="Join requests" className="flex flex-col gap-3 border-accent">
          <h2 className="font-semibold">Asked to join</h2>
          <Muted>These people used the web link. They see nothing of the trip until you approve them.</Muted>
          <ul className="flex flex-col divide-y divide-line">
            {joinRequests.map((r) => (
              <li key={r.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{r.displayName || "No name yet"}</p>
                  {r.email ? <p className="text-muted">{r.email}</p> : null}
                </div>
                <form action={decideJoinRequestAction} className="flex gap-2">
                  <input type="hidden" name="groupId" value={group.id} />
                  <input type="hidden" name="userId" value={r.userId} />
                  <button type="submit" name="decision" value="approve" className={smallButtonClass}>Approve</button>
                  <button type="submit" name="decision" value="decline" className={smallSecondaryButtonClass}>Decline</button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {usage?.capsHitToday.length ? (
        <p role="status" className="rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">
          {usage.capsHitToday.includes("monthly")
            ? "Chat replies are paused for the rest of the month: the spending limit was reached. The trip, dashboard and links all still work."
            : "Someone sent 200 messages today and was asked to pick it up tomorrow. The trip, dashboard and links all still work."}
        </p>
      ) : null}

      <section aria-label="Progress" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="All set" value={counts.setUp} tone="good" />
        <Stat label="Setting up by text" value={counts.started} />
        <Stat label="Invited, not started" value={counts.invited} tone={counts.invited ? "warn" : undefined} />
        {data.perPerson ? <Stat label="Per person so far" value={formatMinor(data.perPerson.minor, data.perPerson.currency)} /> : <Stat label="Going" value={counts.in} />}
      </section>
      {trip ? (
        <p className="-mt-3 text-sm text-muted">
          RSVPs: {counts.in} in · {counts.maybe} maybe · {counts.out} can&apos;t go · {counts.noAnswer} no answer
        </p>
      ) : null}

      {trip ? <PlanSoFar trip={trip} /> : null}

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card label="People" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">People</h2>
              <p className="text-sm text-muted">
                {counts.setUp} of {counts.total} set up
              </p>
            </div>
            <ul className="flex flex-col divide-y divide-line">
              {people.map((p) => (
                <PersonRow key={p.userId ?? `invited-${p.displayName}`} person={p} hasTrip={!!trip} questions={questions} />
              ))}
            </ul>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          {notStarted.length ? (
            <Card label="Invited, not started" className="flex flex-col gap-3">
              <h2 className="font-semibold">Invited, not started</h2>
              <ul className="flex flex-col divide-y divide-line text-sm">
                {notStarted.map((p) => (
                  <li key={`ns-${p.displayName}`} className="flex items-center justify-between gap-3 py-2">
                    <span className="font-medium">{p.displayName}</span>
                    <span className="text-muted">{p.invitedAt ? invitedAgo(p.invitedAt) : null}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">They haven&apos;t texted yet. Nudges by text arrive once texting invites is turned on.</p>
            </Card>
          ) : null}

          <Card label="Group preferences" className="flex flex-col gap-4">
            <div>
              <h2 className="font-semibold">Group preferences</h2>
              <p className="text-sm text-muted">From the {preferences.people} {preferences.people === 1 ? "person" : "people"} who&apos;ve set up. Tap a name for details.</p>
            </div>
            {preferences.people === 0 ? (
              <Muted>Nothing yet. Totals appear as people confirm their setup.</Muted>
            ) : (
              <>
                <Tally title="Dietary needs" items={preferences.dietary} empty={`No dietary needs (${preferences.noDietary})`} extra={preferences.dietary.length && preferences.noDietary ? `${preferences.noDietary} with none` : undefined} />
                <Tally title="Home airports" items={preferences.airports} empty="None yet" />
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-medium">Pace</h3>
                  <PaceBar pace={preferences.pace} />
                </div>
                {preferences.driving ? (
                  <div className="flex flex-col gap-1 text-sm">
                    <h3 className="font-medium">Getting there</h3>
                    <p>
                      {preferences.driving.drivers} driving ({preferences.driving.seatsOffered} with room) · {preferences.driving.riders} need a ride · {preferences.driving.own} on their own
                    </p>
                  </div>
                ) : null}
                {preferences.rooming ? <Tally title="Rooming" items={preferences.rooming.counts.filter((c) => c.count).map((c) => ({ label: c.option, count: c.count }))} empty="No answers yet" /> : null}
                {preferences.activities.length ? <Tally title="Top activities" items={preferences.activities.slice(0, 6)} empty="" /> : null}
                {preferences.questions
                  .filter((q) => !["rooming", "driving", "activities"].includes(q.key))
                  .map((q) => (
                    <Tally key={q.key} title={q.prompt} items={q.counts.filter((c) => c.count).map((c) => ({ label: c.option, count: c.count }))} empty="No answers yet"
                      extra={q.others ? `${q.others} wrote their own` : undefined} />
                  ))}
              </>
            )}
          </Card>

          <PhoneHandoff userId={actor.userId} groupId={group.id} />

          {usage ? (
            <Card label="Usage" className="flex flex-col gap-2 text-sm">
              <h2 className="font-semibold">Chat usage</h2>
              <p>
                {usage.callsToday} replies in the last 24 hours · {formatUsd(usage.groupMonthMicroUsd)} this month for this trip
              </p>
              <p className="text-muted">
                All trips this month: {formatUsd(usage.allMonthMicroUsd)} of the {formatUsd(limitsFor(null).appPauseMicroUsd)} limit
              </p>
            </Card>
          ) : null}

          {trip ? (
            <Card label="Bookings" className="flex flex-col gap-3">
              <h2 className="font-semibold">Bookings</h2>
              {bookings.length === 0 ? (
                <Muted>Nothing booked yet.</Muted>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {bookings.map((b) => (
                    <li key={b.id} className="rounded-xl bg-surface-2 p-3">
                      <p className="font-medium">{b.name ?? "Booking"}</p>
                      <p className="text-muted">
                        {[
                          b.start_date && b.end_date ? formatDateRange(b.start_date, b.end_date) : null,
                          b.total_cost_minor !== null && b.currency ? formatMinor(b.total_cost_minor, b.currency) : null,
                          b.beds !== null ? `${b.beds} beds` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {b.confirmationCode ? <p className="text-muted">Confirmation: {b.confirmationCode}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "good" | "warn" }) {
  const color = tone === "good" ? "text-primary" : tone === "warn" ? "text-accent-text" : "text-heading";
  return (
    <div className="rounded-[20px] border border-line bg-surface px-4 py-4">
      <p className={`font-[family-name:var(--font-display)] text-3xl font-bold ${color}`}>{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}

function invitedAgo(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "Invited today" : days === 1 ? "Invited yesterday" : `Invited ${days} days ago`;
}

function Tally({ title, items, empty, extra }: { title: string; items: Count[]; empty: string; extra?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{title}</h3>
      {items.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((i) => (
            <li key={i.label} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs">
              {i.label} <span className="font-semibold">{i.count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
      {extra ? <p className="text-xs text-muted">{extra}</p> : null}
    </div>
  );
}

function PaceBar({ pace }: { pace: { chill: number; balanced: number; packed: number; unknown: number } }) {
  const total = pace.chill + pace.balanced + pace.packed + pace.unknown || 1;
  const parts = [
    { key: "chill", label: "Chill", n: pace.chill, cls: "bg-good-bg" },
    { key: "balanced", label: "Balanced", n: pace.balanced, cls: "bg-primary/60" },
    { key: "packed", label: "Packed", n: pace.packed, cls: "bg-accent" },
    { key: "unknown", label: "No answer", n: pace.unknown, cls: "bg-surface-2" },
  ];
  return (
    <>
      <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
        {parts.map((p) => (p.n ? <div key={p.key} className={p.cls} style={{ width: `${(p.n / total) * 100}%` }} /> : null))}
      </div>
      <p className="text-xs text-muted">{parts.filter((p) => p.n).map((p) => `${p.label} ${p.n}`).join(" · ")}</p>
    </>
  );
}

const RSVP_LABEL = { in: "In", maybe: "Maybe", out: "Can't go" } as const;
const STATUS = { set_up: { label: "Set up", tone: "good" }, started: { label: "Setting up", tone: "neutral" }, invited: { label: "Invited, not started", tone: "warn" } } as const;
const labelOf = (list: ReadonlyArray<{ value: string; label: string }>, v: string | null) => list.find((o) => o.value === v)?.label ?? null;

function PersonRow({ person: p, hasTrip, questions }: { person: DashboardPerson; hasTrip: boolean; questions: TripQuestion[] }) {
  const s = STATUS[p.status];
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-medium">
        {p.displayName || <span className="text-muted">No name yet</span>}
        {p.role === "organizer" ? <span className="ml-2 text-xs font-normal text-muted">Organizer</span> : null}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {p.textsOff ? <Pill>Texts off</Pill> : null}
        <Pill tone={s.tone}>{s.label}</Pill>
        {hasTrip && p.status !== "invited" ? <span className="text-muted">{p.rsvp ? RSVP_LABEL[p.rsvp] : "No answer"}</span> : null}
      </div>
    </div>
  );
  if (!p.details) return <li className="py-3 text-sm">{header}</li>;
  const d = p.details;
  const country = d.citizenshipCountry ? (COUNTRIES.find((c) => c.code === d.citizenshipCountry)?.name ?? d.citizenshipCountry) : null;
  const rows: [string, string | null][] = [
    ["Home airports", d.homeAirports.join(", ") || null],
    ["Dietary", [d.dietary.join(", "), d.dietaryNote].filter(Boolean).join(". ") || "None"],
    ["Pace", labelOf(PACE_OPTIONS, d.pace)],
    ...(hasTrip ? ([["Paying for", describePayingFor(p)]] as [string, string][]) : []),
    ...questions.map((q): [string, string | null] => {
      const a = d.answers[q.key];
      return [q.prompt, a ? [a.choices.join(", "), a.other].filter(Boolean).join("; ") : null];
    }),
    ["Budget comfort", labelOf(BUDGET_OPTIONS, d.budgetComfort)],
    ["Accessibility", d.accessibilityNote],
    ["Citizenship", country],
    ["Visa note", d.visaNote],
  ];
  return (
    <li className="py-1 text-sm">
      <details className="group">
        <summary className="cursor-pointer list-none rounded-lg py-2 [&::-webkit-details-marker]:hidden">{header}</summary>
        <dl className="mb-3 grid gap-x-4 gap-y-1.5 rounded-xl bg-surface-2 p-3 sm:grid-cols-[auto_1fr]">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
      </details>
    </li>
  );
}

/** What the planner has pulled out of the organizer's questions so far (trips.plan). */
function PlanSoFar({ trip }: { trip: Trip }) {
  const rows = planRows(parsePlan(trip.plan));
  if (trip.destination) rows.unshift({ label: "Destination", value: trip.destination });
  if (!rows.length) return null;
  return (
    <Card label="Plan so far" className="flex flex-col gap-2">
      <h2 className="font-semibold">Plan so far</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="text-muted">{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
