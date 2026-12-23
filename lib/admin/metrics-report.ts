import "server-only";
import { type FunnelRow, type Metrics, autoInternalReason, computeMetrics } from "@/lib/admin/metrics";
import { createAdminClient } from "@/lib/supabase/admin";

export interface TripFlagRow {
  tripId: string;
  tripName: string;
  people: number;
  createdAt: string;
  internal: boolean;
  /** "Set by you", or the automatic rule that marked it. */
  why: string;
}

export interface MetricsReport {
  metrics: Metrics;
  trips: TripFlagRow[];
  abandonedGuestChats: { thisMonth: number; total: number };
  fakeDoorClicks: { thisMonth: number; total: number };
}

function adminIds(): string[] {
  return (process.env.ADMIN_USER_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/** Reads the funnel with the secret key. Callers check isAdmin first. */
export async function metricsReport(now = new Date()): Promise<MetricsReport> {
  const admin = createAdminClient();
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const [funnel, abandoned, abandonedMonth, clicks] = await Promise.all([
    admin.rpc("admin_trip_funnel"),
    // A guest chat with replies that went quiet for a day and was never carried into an account.
    admin.from("guest_sessions").select("id", { count: "exact", head: true }).gt("replies", 0).lt("updated_at", dayAgo),
    admin.from("guest_sessions").select("id", { count: "exact", head: true }).gt("replies", 0).lt("updated_at", dayAgo).gte("updated_at", monthStart),
    admin.from("fake_door_clicks").select("month, clicks"),
  ]);
  for (const r of [funnel, abandoned, abandonedMonth, clicks]) if (r.error) throw r.error;
  const rows: FunnelRow[] = (funnel.data ?? []).map((r) => ({
    tripId: r.trip_id,
    tripName: r.trip_name,
    organizerId: r.organizer_id,
    organizerOptedOut: r.organizer_opted_out,
    internalFlag: r.internal_flag,
    createdAt: r.created_at,
    people: r.people,
    invited: r.invited,
    setUp: r.set_up,
    fifthSetUpAt: r.fifth_set_up_at,
    guestClaimedAt: r.guest_claimed_at,
    datesLockedAt: r.dates_locked_at,
    firstBookingAt: r.first_booking_at,
    endDate: r.end_date,
    status: r.status,
    lastActivityAt: r.last_activity_at,
    costMicroUsd: Number(r.cost_microusd),
  }));
  const ids = adminIds();
  const month = monthStart.slice(0, 10);
  return {
    metrics: computeMetrics(rows, { adminIds: ids, now }),
    trips: rows
      .map((r) => {
        const auto = autoInternalReason(r, ids, now);
        return {
          tripId: r.tripId,
          tripName: r.tripName,
          people: r.people,
          createdAt: r.createdAt,
          internal: r.internalFlag ?? auto !== null,
          why: r.internalFlag !== null ? "Set by you" : (auto ?? "Real by default"),
        };
      })
      .reverse(),
    abandonedGuestChats: { thisMonth: abandonedMonth.count ?? 0, total: abandoned.count ?? 0 },
    fakeDoorClicks: {
      thisMonth: (clicks.data ?? []).find((c) => c.month === month)?.clicks ?? 0,
      total: (clicks.data ?? []).reduce((n, c) => n + c.clicks, 0),
    },
  };
}

/** The PM's switch: mark a trip internal or real. */
export async function setTripInternal(tripId: string, internal: boolean): Promise<void> {
  const { error } = await createAdminClient().from("trip_flags").upsert({ trip_id: tripId, internal, set_at: new Date().toISOString() }, { onConflict: "trip_id" });
  if (error) throw error;
}

/** This month's learning note inputs, read with the secret key. Callers check isAdmin first. */
export async function learningNoteInput(now = new Date()) {
  const admin = createAdminClient();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const [signals, outcomes, abandoned, clicks] = await Promise.all([
    admin.from("learning_signals").select("trip_type, signal, count").eq("month", month),
    admin.from("trip_outcomes").select("went_again_yes, went_again_no, month"),
    admin.from("guest_sessions").select("id", { count: "exact", head: true }).gt("replies", 0).lt("updated_at", dayAgo).gte("updated_at", `${month}T00:00:00Z`),
    admin.from("fake_door_clicks").select("clicks").eq("month", month),
  ]);
  for (const r of [signals, outcomes, abandoned, clicks]) if (r.error) throw r.error;
  return {
    month: month.slice(0, 7),
    signals: (signals.data ?? []).map((s) => ({ tripType: s.trip_type, signal: s.signal, count: s.count })),
    abandonedGuestChats: abandoned.count ?? 0,
    outcomes: (outcomes.data ?? []).filter((o) => o.month === month).length,
    wentAgain: {
      yes: (outcomes.data ?? []).reduce((n, o) => n + o.went_again_yes, 0),
      no: (outcomes.data ?? []).reduce((n, o) => n + o.went_again_no, 0),
    },
    fakeDoorClicks: clicks.data?.[0]?.clicks ?? 0,
  };
}
