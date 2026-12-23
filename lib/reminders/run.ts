import "server-only";
import { APP_NAME } from "@/lib/config";
import { computeBalances, settleUp } from "@/lib/ledger/balances";
import { formatMinor } from "@/lib/money";
import type { Channel } from "@/lib/providers/channels/types";
import { type DeadlineKind, needs, paidCheckText, reminderText, stageFor, wentAgainText } from "@/lib/reminders/plan";
import { localNow, okToText, recipientTimeZone } from "@/lib/reminders/time-zone";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
export type RunSummary = { trips: number; sent: number; quiet: number; notTexted: number };

const PAID_CHECK_AFTER_MS = 24 * 3_600_000;

/**
 * The daily reminder job. Texts go only to people who have texted Quorum
 * themselves (they have a 1:1 thread), through the channel adapter, whose
 * sends check the STOP list. At most one text per person per run, only from
 * 9am to 8pm their time; anything held back goes out on a later run while
 * it's still due. Each reminder is sent once (reminders_sent).
 */
export async function runReminders(channel: Channel, now = new Date(), db: Admin = createAdminClient()): Promise<RunSummary> {
  const summary: RunSummary = { trips: 0, sent: 0, quiet: 0, notTexted: 0 };
  const horizon = new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: deadlines }, { data: opens }] = await Promise.all([
    db.from("trip_deadlines").select("trip_id, kind, due_date").gte("due_date", horizon),
    db.from("pay_link_opens").select("trip_id, from_user, to_user, amount_minor, currency, opened_at").lte("opened_at", new Date(now.getTime() - PAID_CHECK_AFTER_MS).toISOString()),
  ]);
  const tripIds = [...new Set([...(deadlines ?? []).map((d) => d.trip_id), ...(opens ?? []).map((o) => o.trip_id)])];

  for (const tripId of tripIds) {
    const { data: trip } = await db.from("trips").select("id, group_id, name, status, international, end_date, flight_currency").eq("id", tripId).maybeSingle();
    if (!trip || trip.status === "done") continue;
    summary.trips++;
    const [members, tripMembers, sent] = await Promise.all([
      db.from("group_members").select("user_id, role").eq("group_id", trip.group_id),
      db.from("trip_members").select("user_id, rsvp, availability_set_at, flight_booked_at").eq("trip_id", tripId),
      db.from("reminders_sent").select("user_id, kind, stage").eq("trip_id", tripId),
    ]);
    const ids = (members.data ?? []).map((m) => m.user_id);
    if (!ids.length) continue;
    const [identities, threads, profiles] = await Promise.all([
      db.from("channel_identities").select("user_id, external_id").eq("channel", "imessage").in("user_id", ids),
      db.from("agent_threads").select("user_id").eq("channel", "imessage").in("user_id", ids),
      db.from("profiles").select("user_id, display_name, time_zone").in("user_id", ids),
    ]);
    const phone = new Map((identities.data ?? []).map((i) => [i.user_id, i.external_id]));
    const texted = new Set((threads.data ?? []).map((t) => t.user_id));
    const profile = new Map((profiles.data ?? []).map((p) => [p.user_id, p]));
    const name = (id: string) => profile.get(id)?.display_name?.trim() || "a friend";
    const organizer = (members.data ?? []).find((m) => m.role === "organizer")?.user_id;
    const organizerTz = organizer ? recipientTimeZone({ timeZone: profile.get(organizer)?.time_zone, phone: phone.get(organizer) }) : null;
    const already = new Set((sent.data ?? []).map((s) => `${s.user_id}:${s.kind}:${s.stage}`));
    const owes = await owesByPerson(db, trip, ids, name);
    const tripState = { name: trip.name, datesLocked: trip.status !== "draft", international: !!trip.international, endDate: trip.end_date };
    const tripDeadlines = (deadlines ?? []).filter((d) => d.trip_id === tripId).sort((a, b) => a.due_date.localeCompare(b.due_date));
    const tripOpens = (opens ?? []).filter((o) => o.trip_id === tripId);

    for (const userId of ids) {
      const to = phone.get(userId);
      const tm = (tripMembers.data ?? []).find((m) => m.user_id === userId);
      const person = { rsvp: tm?.rsvp ?? null, datesGiven: !!tm?.availability_set_at, flightBooked: !!tm?.flight_booked_at, owes: owes.get(userId) ?? [] };

      // The one text this person could get today, earliest deadline first, then a did-you-pay check.
      let next: { kind: DeadlineKind | "paid_check"; stage: "soon" | "due" | "check"; text: string } | null = null;
      const tz = recipientTimeZone({ timeZone: profile.get(userId)?.time_zone, phone: to }, organizerTz);
      const today = localNow(now, tz).date;
      for (const d of tripDeadlines) {
        const kind = d.kind as DeadlineKind;
        const stage = stageFor(today, d.due_date);
        if (!stage || already.has(`${userId}:${kind}:${stage}`) || !needs(kind, person, tripState)) continue;
        next = { kind, stage, text: reminderText(APP_NAME, kind, stage, d.due_date, person, tripState) };
        break;
      }
      const open = tripOpens.find((o) => o.from_user === userId);
      if (!next && open && !already.has(`${userId}:paid_check:check`)) {
        next = { kind: "paid_check", stage: "check", text: paidCheckText(APP_NAME, trip.name, name(open.to_user), formatMinor(open.amount_minor, open.currency)) };
      }
      if (!next) continue;
      if (!to || !texted.has(userId)) {
        summary.notTexted++;
        continue;
      }
      if (!okToText(now, tz)) {
        summary.quiet++;
        continue;
      }
      // Record first, so a crash after sending can't cause a repeat.
      const { error } = await db.from("reminders_sent").insert({ trip_id: tripId, user_id: userId, kind: next.kind, stage: next.stage, channel: "imessage" });
      if (error) continue;
      await channel.sendPrivate(to, next.text);
      summary.sent++;
    }
  }
  await askWentAgain(channel, now, db, summary);
  return summary;
}

/**
 * "Would you go again?" (PR D): one text, 1 to 7 days after a trip with an
 * anonymous outcome ends, to people with a 1:1 thread who haven't answered
 * on the web. Same rules as reminders: STOP list, quiet hours, sent once.
 */
async function askWentAgain(channel: Channel, now: Date, db: Admin, summary: RunSummary) {
  const day = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  const { data: links } = await db.from("trip_outcome_links").select("trip_id");
  if (!links?.length) return;
  // 30 days after a trip the asking is over: drop the link so the outcome can't be traced to the trip.
  const { data: old } = await db.from("trips").select("id").in("id", links.map((l) => l.trip_id)).lt("end_date", day(30));
  if (old?.length) {
    const ids = old.map((t) => t.id);
    await db.from("trip_outcome_links").delete().in("trip_id", ids);
    // Who answered goes too, so nothing is left to match against a trip's totals.
    await db.from("went_again_answers").delete().in("trip_id", ids);
  }
  const { data: trips } = await db.from("trips").select("id, group_id, name, end_date").in("id", links.map((l) => l.trip_id)).gte("end_date", day(7)).lte("end_date", day(1));
  for (const trip of trips ?? []) {
    const [members, answered, sent] = await Promise.all([
      db.from("group_members").select("user_id").eq("group_id", trip.group_id),
      db.from("went_again_answers").select("user_id").eq("trip_id", trip.id),
      db.from("reminders_sent").select("user_id").eq("trip_id", trip.id).eq("kind", "went_again"),
    ]);
    const skip = new Set([...(answered.data ?? []), ...(sent.data ?? [])].map((r) => r.user_id));
    const ids = (members.data ?? []).map((m) => m.user_id).filter((id) => !skip.has(id));
    if (!ids.length) continue;
    const [identities, threads, profiles] = await Promise.all([
      db.from("channel_identities").select("user_id, external_id").eq("channel", "imessage").in("user_id", ids),
      db.from("agent_threads").select("user_id").eq("channel", "imessage").in("user_id", ids),
      db.from("profiles").select("user_id, time_zone").in("user_id", ids),
    ]);
    const phone = new Map((identities.data ?? []).map((i) => [i.user_id, i.external_id]));
    const texted = new Set((threads.data ?? []).map((t) => t.user_id));
    const tzs = new Map((profiles.data ?? []).map((p) => [p.user_id, p.time_zone]));
    for (const userId of ids) {
      const to = phone.get(userId);
      if (!to || !texted.has(userId)) continue;
      if (!okToText(now, recipientTimeZone({ timeZone: tzs.get(userId), phone: to }))) {
        summary.quiet++;
        continue;
      }
      const { error } = await db.from("reminders_sent").insert({ trip_id: trip.id, user_id: userId, kind: "went_again", stage: "check", channel: "imessage" });
      if (error) continue;
      // Point the 1:1 thread at this group, so a YES or NO reply finds the trip.
      await db.from("agent_threads").update({ group_id: trip.group_id }).eq("channel", "imessage").eq("user_id", userId);
      await channel.sendPrivate(to, wentAgainText(APP_NAME, trip.name));
      summary.sent++;
    }
  }
}

/** Each person's open debts, formatted ("$260.00 to Olive"), from the same ledger the Costs page uses. */
async function owesByPerson(db: Admin, trip: { id: string; flight_currency: string | null }, ids: string[], name: (id: string) => string): Promise<Map<string, string[]>> {
  const currency = trip.flight_currency ?? "USD";
  const [expenses, shares, covers, sponsorships, payments] = await Promise.all([
    db.from("expenses").select("id, paid_by, amount_minor, currency").eq("trip_id", trip.id),
    db.from("expense_shares").select("expense_id, user_id, share_minor, expenses!inner(trip_id)").eq("expenses.trip_id", trip.id),
    db.from("trip_covers").select("covered_id, payer_id").eq("trip_id", trip.id),
    db.from("trip_sponsorships").select("sponsor_id, amount_minor, currency").eq("trip_id", trip.id),
    db.from("payments").select("from_user, to_user, amount_minor, currency").eq("trip_id", trip.id),
  ]);
  const ex = (expenses.data ?? []).filter((e) => e.currency === currency);
  const involved = new Set(ids);
  for (const e of ex) involved.add(e.paid_by);
  const balances = computeBalances({
    members: [...involved],
    expenses: ex.map((e) => ({ paidBy: e.paid_by, amountMinor: e.amount_minor, shares: (shares.data ?? []).filter((s) => s.expense_id === e.id).map((s) => ({ userId: s.user_id, shareMinor: s.share_minor })) })),
    covers: (covers.data ?? []).map((c) => ({ coveredId: c.covered_id, payerId: c.payer_id })),
    sponsorships: (sponsorships.data ?? []).filter((s) => s.currency === currency).map((s) => ({ sponsorId: s.sponsor_id, amountMinor: s.amount_minor })),
    payments: (payments.data ?? []).filter((p) => p.currency === currency).map((p) => ({ from: p.from_user, to: p.to_user, amountMinor: p.amount_minor })),
  });
  const out = new Map<string, string[]>();
  for (const t of settleUp(balances)) out.set(t.from, [...(out.get(t.from) ?? []), `${formatMinor(t.amountMinor, currency)} to ${name(t.to)}`]);
  return out;
}
