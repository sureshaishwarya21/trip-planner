import "server-only";
import type { SpendLog } from "@/lib/agent/spend";
import { decryptSecret, encryptSecret } from "@/lib/calendar/crypto";
import { rowsFromBusy, rowsFromClassified, type DayRow } from "@/lib/calendar/days";
import { classifyEvents } from "@/lib/providers/anthropic";
import { google } from "@/lib/providers/calendar";
import { fetchIcs, icalSource, IcalUrlError } from "@/lib/providers/calendar/ical";
import type { CalendarSource } from "@/lib/providers/calendar/types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Server side of calendar sync. Connections hold encrypted secrets that no
 * client can read, so this module uses the server key, and only ever for the
 * person who connected (their user ID comes from their own session).
 *
 * Titles from the smarter read exist only inside syncUser: they're sent to
 * the classifier, mapped to day rows, and dropped. They are never stored or logged.
 */

export type Provider = "google" | "ical";

export async function saveConnection(userId: string, provider: Provider, secret: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("calendar_connections")
    .upsert({ user_id: userId, provider, secret_enc: encryptSecret(secret), last_error: null }, { onConflict: "user_id,provider" });
  if (error) throw new Error(error.message);
}

/** Checks an iCal link by reading it once, then saves it encrypted. */
export async function connectIcal(userId: string, url: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fetchIcs(url);
  } catch (e) {
    return { ok: false, error: e instanceof IcalUrlError ? e.message : "Couldn't read that calendar link." };
  }
  await saveConnection(userId, "ical", url.trim());
  return { ok: true };
}

export async function revokeGoogle(userId: string): Promise<void> {
  const { data } = await createAdminClient().from("calendar_connections").select("secret_enc").eq("user_id", userId).eq("provider", "google").maybeSingle();
  const g = google();
  if (data && g) await g.revoke(decryptSecret(data.secret_enc)).catch(() => null);
}

function sourceFor(provider: Provider, secret: string): CalendarSource | null {
  if (provider === "ical") return icalSource(secret);
  return google()?.source(secret) ?? null;
}

type TripWindow = { id: string; group_id: string; window_start: string; window_end: string };

/** Trips the person is on that are planning dates. */
async function planningTrips(userId: string, onlyTripId?: string): Promise<TripWindow[]> {
  const admin = createAdminClient();
  const { data: groups } = await admin.from("group_members").select("group_id").eq("user_id", userId);
  const ids = (groups ?? []).map((g) => g.group_id);
  if (!ids.length) return [];
  let q = admin.from("trips").select("id, group_id, window_start, window_end, dates_status, status").in("group_id", ids).neq("status", "done").not("window_start", "is", null).not("window_end", "is", null).neq("dates_status", "locked");
  if (onlyTripId) q = q.eq("id", onlyTripId);
  const { data } = await q;
  return (data ?? []) as TripWindow[];
}

export type SyncResult = { trips: number; connections: number; errors: number };

/**
 * Reads each of the person's calendars for every trip they're planning and
 * replaces that calendar's day rows. With the smarter read on (and under the
 * spend caps), events are classified; otherwise only free/busy is used.
 */
export async function syncUser(userId: string, opts: { spend: SpendLog; tripId?: string; utcOffsetMinutes?: number } ): Promise<SyncResult> {
  const admin = createAdminClient();
  const [{ data: conns }, { data: prefs }, trips] = await Promise.all([
    admin.from("calendar_connections").select("provider, secret_enc").eq("user_id", userId),
    admin.from("calendar_prefs").select("smart_read").eq("user_id", userId).maybeSingle(),
    planningTrips(userId, opts.tripId),
  ]);
  const result: SyncResult = { trips: trips.length, connections: conns?.length ?? 0, errors: 0 };
  if (!conns?.length || !trips.length) return result;

  for (const c of conns) {
    const provider = c.provider as Provider;
    let lastError: string | null = null;
    try {
      const source = sourceFor(provider, decryptSecret(c.secret_enc));
      if (!source) throw new Error("This calendar type isn't set up on this server.");
      for (const t of trips) {
        const range = { start: t.window_start, end: t.window_end };
        let rows: DayRow[] | null = null;
        if (prefs?.smart_read && !(await opts.spend.capReached(t.group_id, userId))) {
          let events = await source.events(range);
          const r = await classifyEvents(events.map((e) => e.title));
          if (r.ok) {
            await opts.spend.record({ groupId: t.group_id, userId, channel: "webchat", model: r.model, kind: "calendar", ...r.usage });
            const byIndex = new Map(r.classes.map((k) => [k.index, k]));
            rows = rowsFromClassified(events, events.map((_, i) => byIndex.get(i)), range, opts.utcOffsetMinutes);
          }
          // Drop the titles as soon as they're classified.
          events = [];
        }
        rows ??= rowsFromBusy(await source.busy(range), range, opts.utcOffsetMinutes);
        await admin.from("availability_days").delete().eq("trip_id", t.id).eq("user_id", userId).eq("source", provider);
        if (rows.length) {
          const { error } = await admin.from("availability_days").insert(rows.map((r) => ({ trip_id: t.id, user_id: userId, day: r.day, status: r.status, label: r.label, source: provider })));
          if (error) throw new Error(error.message);
        }
        await admin.from("trip_members").upsert({ trip_id: t.id, user_id: userId, availability_set_at: new Date().toISOString(), free_days_only: false }, { onConflict: "trip_id,user_id" });
      }
    } catch (e) {
      result.errors++;
      lastError = e instanceof IcalUrlError ? e.message : "Couldn't read this calendar. Try reconnecting it.";
    }
    await admin.from("calendar_connections").update({ last_synced_at: new Date().toISOString(), last_error: lastError }).eq("user_id", userId).eq("provider", provider);
  }
  return result;
}

/** Organizers' "refresh calendars": everyone on the trip with a connection, at most every 10 minutes per trip. */
export async function syncTrip(tripId: string, spend: SpendLog): Promise<{ people: number; skipped: boolean }> {
  const admin = createAdminClient();
  const { data: members } = await admin.from("trip_members").select("user_id").eq("trip_id", tripId);
  const ids = (members ?? []).map((m) => m.user_id);
  if (!ids.length) return { people: 0, skipped: false };
  const { data: conns } = await admin.from("calendar_connections").select("user_id, last_synced_at").in("user_id", ids);
  const fresh = (conns ?? []).every((c) => c.last_synced_at && Date.now() - Date.parse(c.last_synced_at) < 10 * 60_000);
  if (conns?.length && fresh) return { people: conns.length, skipped: true };
  const people = [...new Set((conns ?? []).map((c) => c.user_id))];
  for (const u of people) await syncUser(u, { spend, tripId });
  return { people: people.length, skipped: false };
}
