import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, Muted, Pill } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { APP_NAME } from "@/lib/config";
import { getDatesView } from "@/lib/core/availability";
import { getRole } from "@/lib/core/groups";
import { listSuggestions } from "@/lib/core/suggestions";
import { formatDateRange } from "@/lib/dates";
import type { HeatDay, RankedWindow } from "@/lib/availability/solver";
import { appUrl } from "@/lib/url";
import { LockButton, RefreshCalendars, SendVote, Suggestions, WindowForm } from "@/app/dashboard/[groupId]/dates/dates-client";

export const metadata: Metadata = { title: "Dates" };

export default function DatesPage(props: PageProps<"/dashboard/[groupId]/dates">) {
  return (
    <Suspense fallback={<Muted>Loading...</Muted>}>
      <Dates {...props} />
    </Suspense>
  );
}

async function Dates({ params }: PageProps<"/dashboard/[groupId]/dates">) {
  const { groupId } = await params;
  const actor = await requireActor(`/dashboard/${groupId}/dates`);
  // Organizers only; checked here too, since the layout renders in parallel.
  if ((await getRole(actor, groupId)) !== "organizer") notFound();
  const view = await getDatesView(actor, groupId).catch(() => null);
  if (!view) return <Muted>Start a trip first, by text or in the chat.</Muted>;
  const { trip, window, grid, top, options } = view;
  const suggestions = await listSuggestions(actor, trip.id);
  const locked = trip.dates_status === "locked" || (trip.dates_status === "none" && trip.start_date && trip.end_date);
  const feed = `${appUrl().replace(/^https?:/, "webcal:")}/api/ics/${trip.ics_token}`;

  return (
    <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
      <div className="flex flex-col gap-6 lg:col-span-2">
        {locked && trip.start_date && trip.end_date ? (
          <Card label="Trip dates" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Dates are set</h2>
              <Pill tone="good">Locked</Pill>
            </div>
            <p className="text-sm">{formatDateRange(trip.start_date, trip.end_date)}</p>
            <p className="text-sm text-muted">
              Everyone can add the trip to their calendar: <a className="text-primary underline underline-offset-4" href={feed}>subscribe to the trip calendar</a>.
            </p>
          </Card>
        ) : null}

        <Card label="Date window" className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">{window ? "When could it be?" : "Pick dates"}</h2>
            <p className="text-sm text-muted">
              Set the range to look in and how long the trip is. {APP_NAME} checks everyone&apos;s calendars and the days they marked, and ranks the windows.
            </p>
          </div>
          <WindowForm groupId={groupId} initial={window ? { windowStart: window.windowStart, windowEnd: window.windowEnd, nights: window.nights, minPeople: window.minPeople ?? null } : null} />
        </Card>

        {window ? (
          <Card label="Availability" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Who&apos;s free</h2>
                <p className="text-sm text-muted">
                  {view.responded} of {view.members} have given their dates. Private calendars count in the totals without a name.
                </p>
              </div>
              <RefreshCalendars groupId={groupId} />
            </div>
            <HeatGrid days={grid} />
          </Card>
        ) : null}

        {window ? (
          <Card label="Best windows" className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">Best windows</h2>
            {top.length ? (
              <ol className="flex flex-col gap-3">
                {top.map((w, i) => (
                  <WindowCard key={w.start} w={w} rank={i + 1} groupId={groupId} />
                ))}
              </ol>
            ) : (
              <Muted>{view.responded ? "No window fits yet. Try a wider range or a lower minimum." : "Once people give their dates, the best windows show here."}</Muted>
            )}
            {top.length && trip.dates_status !== "locked" ? (
              <SendVote groupId={groupId} voting={trip.dates_status === "voting"} windows={top.map((w) => ({ start: w.start, end: w.end, label: formatDateRange(w.start, w.end) }))} />
            ) : null}
          </Card>
        ) : null}

        {options.length && trip.dates_status === "voting" ? (
          <Card label="Vote" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">The vote</h2>
              <Pill tone="warn">Open</Pill>
            </div>
            <p className="text-sm text-muted">Friends vote on the trip page or by text. Lock the dates when you&apos;re ready.</p>
            <ul className="flex flex-col divide-y divide-line">
              {options.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium">{formatDateRange(o.start, o.end)}</p>
                    <p className="text-muted">
                      {o.yes} yes · {o.maybe} maybe · {o.no} no
                    </p>
                  </div>
                  <LockButton groupId={groupId} start={o.start} end={o.end} label={formatDateRange(o.start, o.end)} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      <div className="flex flex-col gap-6">
        <Card label="Suggestions" className="flex flex-col gap-3">
          <div>
            <h2 className="font-semibold">Suggestions</h2>
            <p className="text-sm text-muted">Ideas from the group&apos;s answers and calendars, each with its reason. Accepted ones show on the trip page.</p>
          </div>
          <Suggestions groupId={groupId} items={suggestions} />
        </Card>
        <Card label="How dates stay private" className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">How dates stay private</h2>
          <p className="text-muted">
            Calendars share busy or free by day, never event names. Each person picks whether you see their name and reason, their name only, or neither. Apple Calendar users can text their free dates.
          </p>
        </Card>
      </div>
    </div>
  );
}

function WindowCard({ w, rank, groupId }: { w: RankedWindow; rank: number; groupId: string }) {
  const label = formatDateRange(w.start, w.end);
  const privateOut = w.anonymous.busy;
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-line p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">
          <span className="mr-2 text-muted">{rank}.</span>
          {label}
        </p>
        <p className="text-sm">
          <span className="font-semibold text-primary">{w.canMake}</span> of {w.total} can make it
        </p>
      </div>
      {w.soft ? <p className="text-sm text-muted">{w.soft} might have to move something.</p> : null}
      {w.out.length || privateOut ? (
        <p className="text-sm text-muted">
          Out: {[...w.out.map((o) => o.name), ...(privateOut ? [`${privateOut} private`] : [])].join(", ")}
        </p>
      ) : (
        <p className="text-sm text-primary">Nobody&apos;s out.</p>
      )}
      <div className="self-start">
        <LockButton groupId={groupId} start={w.start} end={w.end} label={label} />
      </div>
    </li>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function HeatGrid({ days }: { days: HeatDay[] }) {
  if (!days.length) return null;
  const firstDow = (new Date(`${days[0].day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (HeatDay | null)[] = [...Array(firstDow).fill(null), ...days];
  const fmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <ul className="grid grid-cols-7 gap-1" aria-label="Free people by day">
        {cells.map((d, i) =>
          d ? (
            <li
              key={d.day}
              aria-label={`${fmt.format(new Date(`${d.day}T00:00:00Z`))}: ${d.free} of ${d.total} free${d.busyNames.length ? `. Busy: ${d.busyNames.join(", ")}` : ""}${d.softNames.length ? `. Maybe: ${d.softNames.join(", ")}` : ""}`}
              title={[d.busyNames.length ? `Busy: ${d.busyNames.join(", ")}` : "", d.softNames.length ? `Maybe: ${d.softNames.join(", ")}` : ""].filter(Boolean).join("\n") || undefined}
              className={`flex aspect-square flex-col items-center justify-center rounded-lg text-xs ${heat(d)}`}
            >
              <span className="font-semibold">{Number(d.day.slice(8))}</span>
              <span className="text-[10px] opacity-80">
                {d.free}/{d.total}
              </span>
            </li>
          ) : (
            <li key={`pad-${i}`} aria-hidden="true" />
          ),
        )}
      </ul>
      <p className="text-xs text-muted">Darker green: more people free. Orange: fewer than half.</p>
    </div>
  );
}

function heat(d: HeatDay): string {
  if (!d.total) return "bg-surface-2 text-muted";
  const share = d.free / d.total;
  if (share >= 0.9) return "bg-primary text-on-primary";
  if (share >= 0.7) return "bg-primary/70 text-on-primary";
  if (share >= 0.5) return "bg-surface-2 text-ink";
  return "bg-accent-bg text-accent-text";
}
