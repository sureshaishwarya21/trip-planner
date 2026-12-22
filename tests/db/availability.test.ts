import { beforeAll, describe, expect, it } from "vitest";
import { admin, anonClient, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { getTrip, startTrip } from "@/lib/core/trips";
import {
  anonymousAlone,
  disconnectCalendar,
  getDatesView,
  getDateVote,
  getMyAvailability,
  lockDates,
  myCalendarConnections,
  saveCalendarPrefs,
  saveMyBusyDays,
  saveMyFreeDays,
  sendDatesToVote,
  setDateWindow,
  voteOnDates,
} from "@/lib/core/availability";
import { decideSuggestion, generateSuggestions, listSuggestions, suggestionInput } from "@/lib/core/suggestions";
import { saveConnection, syncUser } from "@/lib/calendar/sync";
import type { SpendLog } from "@/lib/agent/spend";

process.env.CALENDAR_FAKE = "1";
process.env.CALENDAR_TOKEN_KEY = Buffer.alloc(32, 3).toString("base64");

let org: TestUser;
let ana: TestUser;
let ben: TestUser;
let cy: TestUser;
let outsider: TestUser;
let groupId: string;
let tripId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const noSpend: SpendLog = { capReached: async () => false, record: async () => undefined } as unknown as SpendLog;

beforeAll(async () => {
  [org, ana, ben, cy, outsider] = await Promise.all(["aorg", "aana", "aben", "acy", "aout"].map(createUser));
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Cabin weekend" }));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  for (const u of [ana, ben, cy]) await approveJoin((await joinGroup(actor(u), token)).groupId, u.id);
  for (const [u, name] of [[org, "Org"], [ana, "Ana"], [ben, "Ben"], [cy, "Cy"]] as const) await admin.from("profiles").update({ display_name: name }).eq("user_id", u.id);
});

describe("date window", () => {
  it("only organizers set it, and it's checked", async () => {
    await expect(setDateWindow(actor(ana), groupId, { windowStart: "2027-01-22", windowEnd: "2027-02-07", nights: 2 })).rejects.toMatchObject({ code: "forbidden" });
    await expect(setDateWindow(actor(org), groupId, { windowStart: "2027-02-07", windowEnd: "2027-01-22", nights: 2 })).rejects.toMatchObject({ code: "invalid" });
    await expect(setDateWindow(actor(org), groupId, { windowStart: "2027-01-22", windowEnd: "2027-01-23", nights: 2 })).rejects.toMatchObject({ code: "invalid" });
    const t = await setDateWindow(actor(org), groupId, { windowStart: "2027-01-22", windowEnd: "2027-02-07", nights: 2, minPeople: 2 });
    expect(t).toMatchObject({ window_start: "2027-01-22", window_end: "2027-02-07", trip_nights: 2, min_people: 2 });
  });
});

describe("availability and privacy", () => {
  it("each person saves their own days; nobody else can read or write them", async () => {
    await saveMyBusyDays(actor(ana), tripId, { busy: ["2027-01-29", "2030-01-01"], soft: ["2027-02-05"] });
    const mine = await getMyAvailability(actor(ana), tripId);
    expect(mine).toMatchObject({ responded: true, freeDaysOnly: false });
    // Days outside the window are dropped.
    expect(mine.days.map((d) => `${d.day}:${d.status}`)).toEqual(["2027-01-29:busy", "2027-02-05:soft"]);

    // Other members, organizers and outsiders can't read Ana's rows directly.
    for (const u of [org, ben, outsider]) expect(ok(await u.client.from("availability_days").select("*").eq("user_id", ana.id))).toEqual([]);
    // Nobody can write rows for someone else, or fake a calendar row or a reason label.
    expect((await ben.client.from("availability_days").insert({ trip_id: tripId, user_id: ana.id, day: "2027-01-30", status: "busy", source: "manual" })).error).not.toBeNull();
    expect((await ana.client.from("availability_days").insert({ trip_id: tripId, user_id: ana.id, day: "2027-01-30", status: "busy", source: "google" })).error).not.toBeNull();
    expect((await ana.client.from("availability_days").insert({ trip_id: tripId, user_id: ana.id, day: "2027-01-30", status: "busy", source: "manual", label: "work" })).error).not.toBeNull();
    expect((await outsider.client.from("availability_days").insert({ trip_id: tripId, user_id: outsider.id, day: "2027-01-30", status: "busy", source: "manual" })).error).not.toBeNull();
  });

  it("texted free days make every other day busy", async () => {
    await expect(saveMyFreeDays(actor(ben), tripId, ["2030-01-01"])).rejects.toMatchObject({ code: "invalid" });
    await saveMyFreeDays(actor(ben), tripId, ["2027-01-29", "2027-01-30", "2027-01-31", "2027-02-05", "2027-02-06", "2027-02-07"]);
    expect((await getMyAvailability(actor(ben), tripId)).freeDaysOnly).toBe(true);
  });

  it("organizers see named people by day, reasons only if shared, and anonymous people only as totals", async () => {
    await saveCalendarPrefs(actor(cy), { privacy: "anonymous" });
    await saveMyBusyDays(actor(cy), tripId, { busy: ["2027-02-06"] });

    // Only organizers can call the view functions; a member gets nothing.
    expect(ok(await ana.client.rpc("trip_availability", { p_trip_id: tripId }))).toEqual([]);
    expect(ok(await outsider.client.rpc("trip_anonymous_days", { p_trip_id: tripId }))).toEqual([]);
    // The raw grid isn't callable by clients at all.
    expect((await org.client.rpc("availability_grid", { p_trip_id: tripId })).error).not.toBeNull();

    const named = ok(await org.client.rpc("trip_availability", { p_trip_id: tripId }));
    expect(new Set(named.map((r) => r.display_name))).toEqual(new Set(["Ana", "Ben"]));
    expect(named.some((r) => r.user_id === cy.id)).toBe(false);
    expect(named.find((r) => r.display_name === "Ben" && r.day === "2027-01-25")?.status).toBe("busy");

    const view = await getDatesView(actor(org), groupId);
    expect(view).toMatchObject({ responded: 3, members: 4 });
    const feb6 = view.grid.find((d) => d.day === "2027-02-06")!;
    // Cy is busy that day but appears only in the count, never by name.
    expect(feb6.busy).toBe(1);
    expect(feb6.busyNames).toEqual([]);
    expect(JSON.stringify(view)).not.toContain(cy.id);
    // Jan 29 to 31: Ana is out; Ben is free; Cy is free (anonymous, counted).
    // Ties go to the earliest window: Jan 22 (Ben out) comes first.
    expect(view.top[0]).toMatchObject({ start: "2027-01-22", canMake: 2 });
    expect(view.top[0].out.map((o) => o.name)).toEqual(["Ben"]);
    const best = view.top.find((w) => w.start === "2027-01-29")!;
    expect(best).toMatchObject({ end: "2027-01-31" });
    expect(best.canMake).toBe(2);
    expect(best.out.map((o) => o.name)).toEqual(["Ana"]);
    expect(best.anonymous).toEqual({ free: 1, soft: 0, busy: 0 });
    await expect(getDatesView(actor(ana), groupId)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("calendar prefs are private to their owner", async () => {
    expect(ok(await org.client.from("calendar_prefs").select("*").eq("user_id", cy.id))).toEqual([]);
    expect((await org.client.from("calendar_prefs").upsert({ user_id: cy.id, privacy: "name_reason" })).error).not.toBeNull();
  });
});

describe("calendar sync (recording fake)", () => {
  it("connections are server-only; sync writes busy days; disconnect removes them", async () => {
    await saveConnection(org.id, "google", "fake-refresh-basic-token");
    // No client can read the encrypted secret, even its owner.
    expect((await org.client.from("calendar_connections").select("*")).error).not.toBeNull();
    const stored = ok(await admin.from("calendar_connections").select("secret_enc").eq("user_id", org.id).single());
    expect(stored.secret_enc).not.toContain("fake-refresh");

    const r = await syncUser(org.id, { spend: noSpend });
    expect(r).toMatchObject({ trips: 1, connections: 1, errors: 0 });
    // The fake is busy on days whose day of month is 1 mod 7 (a workday) or 4 mod 7 (all day).
    const days = (await getMyAvailability(actor(org), tripId)).days.filter((d) => d.source === "google").map((d) => d.day);
    expect(days).toEqual(["2027-01-22", "2027-01-25", "2027-01-29", "2027-02-01", "2027-02-04"]);
    expect((await myCalendarConnections(actor(org)))[0]).toMatchObject({ provider: "google", lastError: null });

    await disconnectCalendar(actor(org), "google");
    expect(await myCalendarConnections(actor(org))).toEqual([]);
    expect((await getMyAvailability(actor(org), tripId)).days.filter((d) => d.source === "google")).toEqual([]);
  });
});

describe("vote and lock", () => {
  it("organizers send options; members vote once each while voting is open; organizers lock", async () => {
    expect((await getDateVote(actor(ana), groupId)).options).toEqual([]);
    await expect(sendDatesToVote(actor(ana), groupId, [{ start: "2027-01-29", end: "2027-01-31" }])).rejects.toMatchObject({ code: "forbidden" });
    const options = await sendDatesToVote(actor(org), groupId, [
      { start: "2027-01-29", end: "2027-01-31" },
      { start: "2027-02-05", end: "2027-02-07" },
    ]);
    expect(options).toHaveLength(2);
    // Outsiders still see nothing.
    expect(ok(await outsider.client.from("date_options").select("*").eq("trip_id", tripId))).toEqual([]);

    await voteOnDates(actor(ana), options[1].id, "yes");
    await voteOnDates(actor(ben), options[1].id, "yes");
    await voteOnDates(actor(ben), options[1].id, "maybe");
    await voteOnDates(actor(cy), options[0].id, "no");
    await expect(voteOnDates(actor(outsider), options[0].id, "yes")).rejects.toBeTruthy();

    const anaView = await getDateVote(actor(ana), groupId);
    expect(anaView.options.find((o) => o.id === options[1].id)).toMatchObject({ yes: 1, maybe: 1, no: 0, mine: "yes" });
    // Members see totals but not each other's votes.
    expect(ok(await ana.client.from("date_votes").select("user_id")).every((v) => v.user_id === ana.id)).toBe(true);
    expect(ok(await org.client.from("date_votes").select("user_id")).length).toBe(3);

    const locked = await lockDates(actor(org), groupId, { start: "2027-02-05", end: "2027-02-07" });
    expect(locked).toMatchObject({ start_date: "2027-02-05", end_date: "2027-02-07", status: "dates_locked", dates_status: "locked" });
    await expect(voteOnDates(actor(ana), options[0].id, "yes")).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("suggestions", () => {
  it("the model sees totals only; organizers accept or dismiss; members see accepted ones", async () => {
    const { input } = await suggestionInput(actor(org), groupId);
    const text = JSON.stringify(input);
    for (const name of ["Ana", "Ben", "Cy", ana.id]) expect(text).not.toContain(name);

    const made = await generateSuggestions(actor(org), groupId, async () => [
      { kind: "activity", title: "Snowshoe loop", reason: "Most people picked hiking" },
      { kind: "destination", title: "Lake Placid", reason: "Fits a drive-in weekend" },
    ]);
    expect(made).toHaveLength(2);
    await expect(generateSuggestions(actor(ana), groupId, async () => [])).rejects.toMatchObject({ code: "forbidden" });
    expect(await listSuggestions(actor(ana), tripId)).toEqual([]);
    await decideSuggestion(actor(org), made.find((s) => s.title === "Snowshoe loop")!.id, true);
    await decideSuggestion(actor(org), made.find((s) => s.title === "Lake Placid")!.id, false);
    expect((await listSuggestions(actor(ana), tripId)).map((s) => s.title)).toEqual(["Snowshoe loop"]);
    await expect(decideSuggestion(actor(ana), made[0].id, false)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("trip calendar feed", () => {
  it("is readable only with the trip's token, and has no codes or prices", async () => {
    const t = await getTrip(actor(org), tripId);
    const b = ok(await admin.from("trip_bookings").insert({ trip_id: tripId, kind: "lodging", name: "Otter Lodge", start_date: "2027-02-05", end_date: "2027-02-07", total_cost_minor: 420000, currency: "USD" }).select("id").single());
    ok(await admin.from("trip_booking_codes").insert({ booking_id: b.id, confirmation_code: "HMX42" }).select());
    const rows = ok(await anonClient().rpc("trip_feed", { p_token: t.ics_token }));
    expect(rows[0]).toMatchObject({ name: "Cabin weekend", start_date: "2027-02-05", booking_name: "Otter Lodge" });
    expect(JSON.stringify(rows)).not.toMatch(/HMX42|420000/);
    expect(ok(await anonClient().rpc("trip_feed", { p_token: "0".repeat(64) }))).toEqual([]);
  });
});

describe("date tools in chat", () => {
  it("a friend texts free days and votes by number; lock needs the organizer's YES", async () => {
    const { runTool } = await import("@/lib/agent/tools");
    const { buildContext } = await import("@/lib/agent/context");
    const [org2, dee] = await Promise.all([createUser("torg"), createUser("tdee")]);
    const g = await startTrip(actor(org2), { name: "Text trip" });
    const tok = ok(await org2.client.from("group_invites").select("token").eq("group_id", g.groupId).single()).token;
    await approveJoin((await joinGroup(actor(dee), tok)).groupId, dee.id);
    await setDateWindow(actor(org2), g.groupId, { windowStart: "2027-04-01", windowEnd: "2027-04-10", nights: 2 });
    const env = async (u: TestUser, userText: string) => ({
      actor: actor(u),
      ctx: await buildContext(actor(u), { channel: "imessage", focusGroupId: g.groupId, lastAgentMessage: null }),
      userText,
      setGroup: () => undefined,
      attach: () => undefined,
    });

    const free = await runTool(await env(dee, "I'm free the 2nd to the 4th"), "set_my_free_dates", { days: ["2027-04-02", "2027-04-03", "2027-04-04"] });
    expect(JSON.parse(free.content)).toMatchObject({ saved_free_days: 3, counting_you_out: "Apr 1 and Apr 5 to 10" });
    expect((await getMyAvailability(actor(dee), g.tripId)).freeDaysOnly).toBe(true);

    // A member can't open a vote or set the window.
    expect((await runTool(await env(dee, "send it"), "send_date_vote", { windows: [{ start: "2027-04-02", end: "2027-04-04" }] })).isError).toBe(true);

    const options = await runTool(await env(org2, "what are the best dates"), "get_date_options", {});
    const best = JSON.parse(options.content).best_windows;
    expect(best[0]).toMatchObject({ start: "2027-04-02", end: "2027-04-04", can_make: "1 of 1" });
    // Chat never names who's out.
    expect(options.content).not.toContain("Dee");

    await runTool(await env(org2, "send those"), "send_date_vote", { windows: [{ start: best[0].start, end: best[0].end }] });
    const voted = await runTool(await env(dee, "1 works"), "vote_dates", { votes: [{ number: 1, vote: "yes" }] });
    expect(voted.isError).toBe(false);
    expect(JSON.parse((await runTool(await env(dee, "?"), "get_date_options", {})).content).options[0]).toMatchObject({ yes: 1, your_vote: "yes" });

    expect((await runTool(await env(org2, "lock april 2"), "lock_dates", { start: "2027-04-02", end: "2027-04-04" })).isError).toBe(true);
    const locked = await runTool(await env(org2, "yes"), "lock_dates", { start: "2027-04-02", end: "2027-04-04" });
    expect(JSON.parse(locked.content)).toEqual({ locked: "Apr 2 to 4, 2027" });
  });
});

describe("lone anonymous warning", () => {
  it("is true only for someone who'd be the only anonymous person, and rechecks as others switch", async () => {
    // Cy is the only anonymous member of the cabin trip.
    expect(await anonymousAlone(actor(cy))).toBe(true);
    // Ana would not be alone: Cy is already anonymous.
    expect(await anonymousAlone(actor(ana))).toBe(false);
    await saveCalendarPrefs(actor(ana), { privacy: "anonymous" });
    expect(await anonymousAlone(actor(cy))).toBe(false);
    await saveCalendarPrefs(actor(ana), { privacy: "name_only" });
    expect(await anonymousAlone(actor(cy))).toBe(true);
    // Outsiders learn nothing about this group: with no trips of their own, they're never "alone".
    expect(await anonymousAlone(actor(outsider))).toBe(false);
  });
});
