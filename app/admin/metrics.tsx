import { Card, Muted } from "@/components/ui";
import type { MetricsReport } from "@/lib/admin/metrics-report";
import { formatUsd } from "@/lib/agent/cost";

const pct = (x: number | null) => (x === null ? "None yet" : `${(Math.floor(x * 1000) / 10).toFixed(1)}%`);
const usd = (x: number | null) => (x === null ? "None yet" : formatUsd(Math.round(x)));
const hours = (h: number | null) => (h === null ? "None yet" : h < 48 ? `${Math.round(h)} hours` : `${(h / 24).toFixed(1)} days`);
const monthName = (key: string) => new Date(`${key}-01T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** Product metrics (spec section 8): counts and timings only, PM only. */
export function Metrics({ report }: { report: MetricsReport }) {
  const m = report.metrics;
  const top = m.funnel[0].trips;
  return (
    <>
      <section aria-label="Product metrics" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Activation" value={pct(m.activationRate)} note={`of ${m.included} started trips reached dates locked`} />
        <Tile label="Friends set up per trip" value={m.medianFriendsSetUp === null ? "None yet" : String(m.medianFriendsSetUp)} note="median" />
        <Tile label="Second trip" value={pct(m.secondTrip.rate)} note={`${m.secondTrip.withSecond} of ${m.secondTrip.organizers} organizers${m.secondTrip.medianDaysToSecond !== null ? `, median ${Math.round(m.secondTrip.medianDaysToSecond)} days later` : ""}`} />
        <Tile label="AI cost per friend set up" value={usd(m.cost.perFriendSetUpMicroUsd)} note={`${usd(m.cost.perTripMicroUsd)} per trip, ${formatUsd(m.cost.totalMicroUsd)} in all`} />
        <Tile label="Start to 5 friends set up" value={hours(m.medianHoursToFiveSetUp)} note="median" />
        <Tile label="Start to dates locked" value={hours(m.medianHoursToDatesLocked)} note="median" />
        <Tile label="Abandoned guest chats" value={String(report.abandonedGuestChats.thisMonth)} note={`this month, ${report.abandonedGuestChats.total} in all`} />
        <Tile label="Fake door clicks" value={String(report.fakeDoorClicks.thisMonth)} note={`this month, ${report.fakeDoorClicks.total} in all`} />
      </section>

      <Card label="Funnel" className="flex flex-col gap-3">
        <div>
          <h2 className="font-semibold">Funnel</h2>
          <p className="text-sm text-muted">
            Trips that reached each step. Leaves out {m.excludedInternal} internal {m.excludedInternal === 1 ? "trip" : "trips"} and {m.excludedOptedOut} from organizers who opted out (those count in cost totals only).
          </p>
        </div>
        {top ? (
          <ol className="flex flex-col gap-2" aria-label="Funnel steps">
            {m.funnel.map((s) => {
              const share = s.trips / top;
              return (
                <li key={s.key} className="group relative grid grid-cols-[minmax(8rem,14rem)_1fr_auto] items-center gap-3 text-sm">
                  <span>{s.label}</span>
                  <span className="relative h-5 rounded-r bg-surface-2" aria-hidden>
                    <span className="absolute inset-y-0 left-0 rounded-r bg-primary" style={{ width: `${Math.max(share * 100, s.trips ? 1 : 0)}%` }} />
                    <span className="pointer-events-none absolute -top-8 left-0 z-10 hidden whitespace-nowrap rounded-lg border border-line bg-surface px-2 py-1 text-xs shadow-sm group-hover:block">
                      {s.trips} {s.trips === 1 ? "trip" : "trips"}, {pct(share)} of started
                    </span>
                  </span>
                  <span className="tabular-nums">{s.trips}</span>
                </li>
              );
            })}
          </ol>
        ) : (
          <Muted>No real trips yet.</Muted>
        )}
      </Card>

      <Card label="Where trips stall" className="flex flex-col gap-2">
        <h2 className="font-semibold">Where trips stall</h2>
        <p className="text-sm text-muted">Trips not completed with nothing new in 14 days, by the last step they reached.</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {m.stalled.map((s) => (
            <li key={s.key}>
              {s.label}: <span className="tabular-nums font-medium">{s.trips}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card label="By month" className="flex flex-col gap-3">
        <h2 className="font-semibold">By month</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1 pr-3 font-medium">Month</th>
                <th className="py-1 pr-3 font-medium">Trips started</th>
                <th className="py-1 pr-3 font-medium">Activation</th>
                <th className="py-1 pr-3 font-medium">Second trip</th>
                <th className="py-1 pr-3 font-medium">AI cost a trip: under 6</th>
                <th className="py-1 pr-3 font-medium">6 to 15</th>
                <th className="py-1 font-medium">16+</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {m.months.map((r) => (
                <tr key={r.month} className="border-t border-line">
                  <td className="py-1.5 pr-3">{monthName(r.month)}</td>
                  <td className="py-1.5 pr-3">{r.tripsStarted}</td>
                  <td className="py-1.5 pr-3">{pct(r.activationRate)}</td>
                  <td className="py-1.5 pr-3">{pct(r.secondTripRate)}</td>
                  <td className="py-1.5 pr-3">{usd(r.costPerTripByBand["under 6"])}</td>
                  <td className="py-1.5 pr-3">{usd(r.costPerTripByBand["6 to 15"])}</td>
                  <td className="py-1.5">{usd(r.costPerTripByBand["16+"])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card label={label} className="flex flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted">{note}</span>
    </Card>
  );
}
