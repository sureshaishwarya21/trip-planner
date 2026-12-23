import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Card, Muted, Page, PageTitle } from "@/components/ui";
import { costReport, isAdmin } from "@/lib/admin/costs";
import { metricsReport } from "@/lib/admin/metrics-report";
import { Metrics } from "@/app/admin/metrics";
import { TripFlags } from "@/app/admin/trip-flags";
import { formatUsd } from "@/lib/agent/cost";
import { limitsFor } from "@/lib/agent/limits";
import { requireActor } from "@/lib/auth/session";
import { EVAL_MONTHLY_CAP_MICROUSD, GUEST_MONTHLY_BUDGET_MICROUSD, evalsAutomatic } from "@/lib/config";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default function AdminPage() {
  return (
    <Page width="wide">
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Admin />
      </Suspense>
    </Page>
  );
}

async function Admin() {
  const actor = await requireActor("/admin");
  // Anyone else gets the same page as a missing one.
  if (!isAdmin(actor.userId)) notFound();
  const [report, metrics] = await Promise.all([costReport(), metricsReport()]);
  const pause = limitsFor(null).appPauseMicroUsd;
  const signedIn = report.month.allMicroUsd - report.month.guestMicroUsd;
  return (
    <>
      <PageTitle eyebrow="Admin">Product metrics</PageTitle>
      <Metrics report={metrics} />

      <Card label="Internal trips" className="flex flex-col gap-3">
        <div>
          <h2 className="font-semibold">Which trips count</h2>
          <p className="text-sm text-muted">Trips count by default. A trip is internal automatically when its name has the word &quot;test&quot;, or when you&apos;re the only member after 7 days. Switch any trip either way.</p>
        </div>
        {metrics.trips.length ? <TripFlags trips={metrics.trips} /> : <Muted>No trips yet.</Muted>}
      </Card>

      <Card label="Learning note" className="flex flex-col gap-2">
        <h2 className="font-semibold">This month&apos;s learning note</h2>
        <p className="text-sm text-muted">Anonymous totals: dismissed suggestions, questions taken out, abandoned guest chats and outcomes. Save it under docs/learned/.</p>
        <a href="/admin/learning-note" className="self-start text-sm font-medium underline underline-offset-2">Download the note</a>
      </Card>

      <h2 className="mt-4 text-xl font-semibold tracking-tight">AI cost</h2>

      <section aria-label="This month" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Total label="All chat this month" value={formatUsd(report.month.allMicroUsd)} note={`Pauses at ${formatUsd(pause)}`} />
        <Total label="Signed-in trips" value={formatUsd(signedIn)} note={`${report.month.calls} model calls in all`} />
        <Total label="Guests (not signed in)" value={formatUsd(report.month.guestMicroUsd)} note={`Guests stop at ${formatUsd(GUEST_MONTHLY_BUDGET_MICROUSD)}`} />
        <Total label="Evals" value={evalsAutomatic() ? `Up to ${formatUsd(EVAL_MONTHLY_CAP_MICROUSD)}` : "By hand"} note="Separate key, not counted here" />
      </section>

      <Card label="By trip" className="flex flex-col gap-3">
        <h2 className="font-semibold">By trip</h2>
        {report.trips.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {report.trips.map((t) => (
              <li key={t.tripId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
                <span>
                  <span className="font-medium">{t.tripName}</span>
                  <span className="text-muted">
                    {" "}
                    · {t.organizerName} · {t.people} {t.people === 1 ? "person" : "people"}
                  </span>
                </span>
                <span className="tabular-nums">
                  {formatUsd(t.monthMicroUsd)} this month · {formatUsd(t.totalMicroUsd)} in all
                  {t.guestMicroUsd ? <span className="text-muted"> (incl. {formatUsd(t.guestMicroUsd)} as a guest)</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Muted>No trip has used chat yet.</Muted>
        )}
      </Card>

      <Card label="By organizer" className="flex flex-col gap-3">
        <h2 className="font-semibold">By organizer</h2>
        {report.organizers.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {report.organizers.map((o) => (
              <li key={o.organizerId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
                <span>
                  <span className="font-medium">{o.organizerName}</span>
                  <span className="text-muted">
                    {" "}
                    · {o.trips} {o.trips === 1 ? "trip" : "trips"}
                  </span>
                </span>
                <span className="tabular-nums">
                  {formatUsd(o.monthMicroUsd)} this month · {formatUsd(o.totalMicroUsd)} in all
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Muted>No organizer has used chat yet.</Muted>
        )}
      </Card>
      <Muted>Totals only. Costs are list prices with uncached input at the cache-write rate, so they run slightly high.</Muted>
    </>
  );
}

function Total({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card label={label} className="flex flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted">{note}</span>
    </Card>
  );
}
