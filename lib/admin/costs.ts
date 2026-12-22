import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * People who may open /admin: a comma-separated list of user IDs in
 * ADMIN_USER_IDS. Unset means nobody, so the page is off by default.
 */
export function isAdmin(userId: string, env: Record<string, string | undefined> = process.env): boolean {
  const ids = (env.ADMIN_USER_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}

export interface CostReport {
  month: { allMicroUsd: number; guestMicroUsd: number; calls: number };
  trips: { tripId: string; tripName: string; organizerName: string; people: number; monthMicroUsd: number; totalMicroUsd: number; guestMicroUsd: number }[];
  organizers: { organizerId: string; organizerName: string; trips: number; monthMicroUsd: number; totalMicroUsd: number }[];
}

/**
 * AI cost totals by trip and by organizer (docs/specs/guest-planner.md,
 * section 6). Totals only: no messages, no numbers, nothing anyone typed.
 * Callers check isAdmin first; this reads with the secret key.
 */
export async function costReport(): Promise<CostReport> {
  const admin = createAdminClient();
  const [month, trips, organizers] = await Promise.all([admin.rpc("admin_month_totals"), admin.rpc("admin_trip_costs"), admin.rpc("admin_organizer_costs")]);
  for (const r of [month, trips, organizers]) if (r.error) throw r.error;
  const m = month.data?.[0];
  return {
    month: { allMicroUsd: Number(m?.all_microusd ?? 0), guestMicroUsd: Number(m?.guest_microusd ?? 0), calls: m?.calls ?? 0 },
    trips: (trips.data ?? []).map((t) => ({
      tripId: t.trip_id,
      tripName: t.trip_name,
      organizerName: t.organizer_name,
      people: t.people,
      monthMicroUsd: Number(t.month_microusd),
      totalMicroUsd: Number(t.total_microusd),
      guestMicroUsd: Number(t.guest_microusd),
    })),
    organizers: (organizers.data ?? []).map((o) => ({
      organizerId: o.organizer_id,
      organizerName: o.organizer_name,
      trips: o.trips,
      monthMicroUsd: Number(o.month_microusd),
      totalMicroUsd: Number(o.total_microusd),
    })),
  };
}
