import { beforeAll, describe, expect, it } from "vitest";
import { admin, anonClient, approveJoin, createUser, ok, done, type TestUser } from "./helpers";

/**
 * Row-level security, proven against the real local database.
 *
 * Cast: an organizer, a member, a non-member, and a removed person, plus a
 * group with a trip, a booking with a confirmation code, an RSVP, and a
 * pending import.
 */
let organizer: TestUser;
let member: TestUser;
let outsider: TestUser;
let removed: TestUser;
let groupId: string;
let inviteToken: string;
let tripId: string;
let bookingId: string;

beforeAll(async () => {
  [organizer, member, outsider, removed] = await Promise.all([
    createUser("organizer"),
    createUser("member"),
    createUser("outsider"),
    createUser("removed"),
  ]);

  groupId = ok(await organizer.client.rpc("create_group", { p_name: "Cabin weekend" }));
  inviteToken = ok(
    await organizer.client.from("group_invites").select("token").eq("group_id", groupId).single(),
  ).token;
  ok(await member.client.rpc("join_group", { p_token: inviteToken }));
  await approveJoin(groupId, member.id);

  // The removed person was a member, then got removed (set up directly;
  // the remove action itself isn't in the POC).
  done(await admin.from("group_removals").insert({ group_id: groupId, user_id: removed.id, removed_by: organizer.id }));

  done(await organizer.client.from("profiles").update({ display_name: "Olivia", home_airports: ["SFO"] }).eq("user_id", organizer.id));
  done(await member.client.from("profiles").update({ display_name: "Max", home_airports: ["JFK", "EWR"], birth_month: 3, birth_day: 14, ski: "snowboard", activities: ["hiking"], dietary: ["vegetarian"] }).eq("user_id", member.id));
  done(await member.client.from("profile_details").update({ phone: "+15555550100", citizenship_country: "US", visa_note: "none needed", budget_comfort: "low" }).eq("user_id", member.id));
  done(await member.client.from("profile_private").update({ birth_year: 1996 }).eq("user_id", member.id));
  // The member confirmed setup for this group, which shares the organizer tier with its organizers.
  done(await member.client.from("private_shares").insert({ user_id: member.id, group_id: groupId }));
  done(await member.client.from("loyalty_accounts").insert({ user_id: member.id, program: "United MileagePlus", balance: 42000 }));
  done(await member.client.from("cards_held").insert({ user_id: member.id, product: "Chase Sapphire Preferred" }));
  done(await outsider.client.from("profiles").update({ display_name: "Nobody" }).eq("user_id", outsider.id));

  tripId = ok(
    await organizer.client
      .from("trips")
      .insert({ group_id: groupId, name: "Otter Lodge weekend", entry_mode: "imported", status: "dates_locked", start_date: "2027-01-29", end_date: "2027-01-31", created_by: organizer.id })
      .select("id")
      .single(),
  ).id;
  bookingId = ok(
    await organizer.client
      .from("trip_bookings")
      .insert({ trip_id: tripId, kind: "lodging", name: "Otter Lodge", total_cost_minor: 420000, currency: "USD", created_by: organizer.id })
      .select("id")
      .single(),
  ).id;
  done(await organizer.client.from("trip_booking_codes").insert({ booking_id: bookingId, confirmation_code: "HMXYZ123" }));
  done(await member.client.from("trip_members").insert({ trip_id: tripId, user_id: member.id, rsvp: "in" }));
  done(await organizer.client.from("pending_imports").insert({ group_id: groupId, created_by: organizer.id, fields: { name: "Car rental" } }));
});

describe("a non-member", () => {
  it("can't read any of the group's data", async () => {
    const c = outsider.client;
    expect(ok(await c.from("groups").select("id").eq("id", groupId))).toEqual([]);
    expect(ok(await c.from("group_members").select("user_id").eq("group_id", groupId))).toEqual([]);
    expect(ok(await c.from("group_invites").select("token").eq("group_id", groupId))).toEqual([]);
    expect(ok(await c.from("trips").select("id").eq("group_id", groupId))).toEqual([]);
    expect(ok(await c.from("trip_members").select("user_id").eq("trip_id", tripId))).toEqual([]);
    expect(ok(await c.from("trip_bookings").select("id").eq("trip_id", tripId))).toEqual([]);
    expect(ok(await c.from("trip_booking_codes").select("booking_id"))).toEqual([]);
    expect(ok(await c.from("pending_imports").select("id").eq("group_id", groupId))).toEqual([]);
  });

  it("can't read the members' profiles at any tier", async () => {
    const c = outsider.client;
    expect(ok(await c.from("profiles").select("user_id").in("user_id", [organizer.id, member.id]))).toEqual([]);
    expect(ok(await c.from("profile_details").select("user_id").eq("user_id", member.id))).toEqual([]);
    expect(ok(await c.from("profile_private").select("user_id").eq("user_id", member.id))).toEqual([]);
    expect(ok(await c.from("loyalty_accounts").select("id").eq("user_id", member.id))).toEqual([]);
    expect(ok(await c.from("cards_held").select("id").eq("user_id", member.id))).toEqual([]);
  });

  it("can't write to the group's trips, bookings, or RSVPs", async () => {
    const c = outsider.client;
    expect((await c.from("trips").insert({ group_id: groupId, name: "Hijack", entry_mode: "new", created_by: outsider.id })).error).not.toBeNull();
    expect((await c.from("trip_bookings").insert({ trip_id: tripId, kind: "other", created_by: outsider.id })).error).not.toBeNull();
    expect((await c.from("trip_members").insert({ trip_id: tripId, user_id: outsider.id, rsvp: "in" })).error).not.toBeNull();
    await c.from("trips").update({ name: "Renamed" }).eq("id", tripId);
    const trip = ok(await organizer.client.from("trips").select("name").eq("id", tripId).single());
    expect(trip.name).toBe("Otter Lodge weekend");
  });

  it("can't use the organizer-only functions", async () => {
    expect((await outsider.client.rpc("profile_completion_for_group", { p_group_id: groupId })).error).not.toBeNull();
    expect((await outsider.client.rpc("regenerate_invite", { p_group_id: groupId })).error).not.toBeNull();
  });
});

describe("lookup helpers", () => {
  it("don't reveal a trip's or booking's group to a non-member", async () => {
    expect(ok(await member.client.rpc("trip_group", { p_trip_id: tripId }))).toBe(groupId);
    expect((await outsider.client.rpc("trip_group", { p_trip_id: tripId })).data).toBeNull();
    expect((await outsider.client.rpc("booking_group", { p_booking_id: bookingId })).data).toBeNull();
    expect((await removed.client.rpc("trip_group", { p_trip_id: tripId })).data).toBeNull();
  });
});

describe("invite preview", () => {
  it("shows the group name only to someone holding the token", async () => {
    const [row] = ok(await outsider.client.rpc("invite_preview", { p_token: inviteToken }));
    expect(row).toMatchObject({ group_id: groupId, group_name: "Cabin weekend", already_member: false, removed: false });
    expect(ok(await outsider.client.rpc("invite_preview", { p_token: "deadbeef".repeat(4) }))).toEqual([]);
    const [mine] = ok(await removed.client.rpc("invite_preview", { p_token: inviteToken }));
    expect(mine.removed).toBe(true);
    expect((await anonClient().rpc("invite_preview", { p_token: inviteToken })).error).not.toBeNull();
  });
});

describe("a signed-out visitor", () => {
  it("can't read anything", async () => {
    const c = anonClient();
    for (const table of ["groups", "profiles", "profile_details", "trips", "trip_bookings", "trip_members"] as const) {
      const { data } = await c.from(table).select("*");
      expect(data ?? []).toEqual([]);
    }
  });
});

describe("profile visibility tiers, field by field", () => {
  it("members see the shared tier of each other's profiles", async () => {
    const row = ok(await organizer.client.from("profiles").select("*").eq("user_id", member.id).single());
    expect(row).toMatchObject({
      display_name: "Max",
      home_airports: ["JFK", "EWR"],
      birth_month: 3,
      birth_day: 14,
      ski: "snowboard",
      activities: ["hiking"],
      dietary: ["vegetarian"],
    });
    const back = ok(await member.client.from("profiles").select("display_name").eq("user_id", organizer.id).single());
    expect(back.display_name).toBe("Olivia");
  });

  it("members can't see each other's organizer tier", async () => {
    expect(ok(await member.client.from("profile_details").select("*").eq("user_id", organizer.id))).toEqual([]);
  });

  it("organizers see a member's phone, citizenship, visa note, and budget", async () => {
    const row = ok(await organizer.client.from("profile_details").select("*").eq("user_id", member.id).single());
    expect(row).toMatchObject({ phone: "+15555550100", citizenship_country: "US", visa_note: "none needed", budget_comfort: "low" });
  });

  it("the organizer tier is shared per group: another group's organizer can't read it, even after the person joins (QA C1)", async () => {
    const otherGroup = ok(await outsider.client.rpc("create_group", { p_name: "Someone else's trip" }));
    const otherToken = ok(await outsider.client.from("group_invites").select("token").eq("group_id", otherGroup).single()).token;
    ok(await member.client.rpc("join_group", { p_token: otherToken }));
    await approveJoin(otherGroup, member.id);
    expect(ok(await outsider.client.from("profile_details").select("*").eq("user_id", member.id))).toEqual([]);
    // Sharing with a group you're not in is refused.
    const bad = await outsider.client.from("private_shares").insert({ user_id: member.id, group_id: otherGroup });
    expect(bad.error).not.toBeNull();
    // Tidy up so later tests see the member in one group.
    done(await member.client.rpc("leave_group", { p_group_id: otherGroup }));
  });

  it("only the person sees their birth year, loyalty programs, and cards", async () => {
    expect(ok(await organizer.client.from("profile_private").select("*").eq("user_id", member.id))).toEqual([]);
    expect(ok(await organizer.client.from("loyalty_accounts").select("*").eq("user_id", member.id))).toEqual([]);
    expect(ok(await organizer.client.from("cards_held").select("*").eq("user_id", member.id))).toEqual([]);
    expect(ok(await member.client.from("profile_private").select("birth_year").eq("user_id", member.id).single()).birth_year).toBe(1996);
    expect(ok(await member.client.from("loyalty_accounts").select("balance").eq("user_id", member.id))).toEqual([{ balance: 42000 }]);
  });

  it("nobody can edit someone else's profile", async () => {
    await organizer.client.from("profiles").update({ display_name: "Hacked" }).eq("user_id", member.id);
    await organizer.client.from("profile_details").update({ budget_comfort: "high" }).eq("user_id", member.id);
    expect(ok(await member.client.from("profiles").select("display_name").eq("user_id", member.id).single()).display_name).toBe("Max");
    expect(ok(await member.client.from("profile_details").select("budget_comfort").eq("user_id", member.id).single()).budget_comfort).toBe("low");
  });
});

describe("a member", () => {
  it("reads the group, trip, bookings, and RSVPs", async () => {
    const c = member.client;
    expect(ok(await c.from("groups").select("name").eq("id", groupId))).toEqual([{ name: "Cabin weekend" }]);
    expect(ok(await c.from("trips").select("id").eq("id", tripId))).toHaveLength(1);
    expect(ok(await c.from("trip_bookings").select("name").eq("id", bookingId))).toEqual([{ name: "Otter Lodge" }]);
    expect(ok(await c.from("trip_members").select("rsvp").eq("trip_id", tripId))).toEqual([{ rsvp: "in" }]);
  });

  it("can't see confirmation codes, the invite token, removals, or others' pending imports", async () => {
    const c = member.client;
    expect(ok(await c.from("trip_booking_codes").select("*"))).toEqual([]);
    expect(ok(await c.from("group_invites").select("*").eq("group_id", groupId))).toEqual([]);
    expect(ok(await c.from("group_removals").select("*").eq("group_id", groupId))).toEqual([]);
    expect(ok(await c.from("pending_imports").select("*").eq("group_id", groupId))).toEqual([]);
  });

  it("can't create trips or bookings", async () => {
    const c = member.client;
    expect((await c.from("trips").insert({ group_id: groupId, name: "Mine", entry_mode: "new", created_by: member.id })).error).not.toBeNull();
    expect((await c.from("trip_bookings").insert({ trip_id: tripId, kind: "car", created_by: member.id })).error).not.toBeNull();
  });

  it("sets only their own RSVP", async () => {
    expect((await member.client.from("trip_members").insert({ trip_id: tripId, user_id: organizer.id, rsvp: "out" })).error).not.toBeNull();
    done(await member.client.from("trip_members").update({ rsvp: "maybe" }).eq("trip_id", tripId).eq("user_id", member.id));
    expect(ok(await organizer.client.from("trip_members").select("rsvp").eq("user_id", member.id).single()).rsvp).toBe("maybe");
  });

  it("can't use organizer-only functions", async () => {
    expect((await member.client.rpc("profile_completion_for_group", { p_group_id: groupId })).error).not.toBeNull();
    expect((await member.client.rpc("regenerate_invite", { p_group_id: groupId })).error).not.toBeNull();
  });
});

describe("an organizer", () => {
  it("sees confirmation codes and the invite token", async () => {
    expect(ok(await organizer.client.from("trip_booking_codes").select("confirmation_code").eq("booking_id", bookingId))).toEqual([{ confirmation_code: "HMXYZ123" }]);
    expect(ok(await organizer.client.from("group_invites").select("token").eq("group_id", groupId))).toHaveLength(1);
  });

  it("sees who has finished their profile, as a yes or no only", async () => {
    const rows = ok(await organizer.client.rpc("profile_completion_for_group", { p_group_id: groupId })) as Array<{ display_name: string; is_complete: boolean }>;
    const byName = Object.fromEntries(rows.map((r) => [r.display_name, r.is_complete]));
    // Max has a name, airports, and citizenship; Olivia has no citizenship yet.
    expect(byName).toEqual({ Max: true, Olivia: false });
  });

  it("can't leave while they're the only organizer", async () => {
    expect((await organizer.client.rpc("leave_group", { p_group_id: groupId })).error).not.toBeNull();
    const blocking = ok(await organizer.client.rpc("groups_blocking_account_deletion")) as Array<{ group_id: string }>;
    expect(blocking.map((b) => b.group_id)).toContain(groupId);
  });

  it("regenerating the invite stops the old token working", async () => {
    const fresh = ok(await organizer.client.rpc("regenerate_invite", { p_group_id: groupId }));
    expect(fresh).not.toBe(inviteToken);
    expect((await outsider.client.rpc("join_group", { p_token: inviteToken })).error).not.toBeNull();
    inviteToken = fresh as string;
  });
});

describe("joining by the web link (PM decision D2)", () => {
  it("creates a request that shows nothing of the group until an organizer approves it", async () => {
    const stranger = await createUser("stranger");
    const gid = ok(await stranger.client.rpc("join_group", { p_token: inviteToken }));
    expect(gid).toBe(groupId);
    expect(ok(await stranger.client.from("groups").select("id").eq("id", groupId))).toEqual([]);
    expect(ok(await stranger.client.from("trips").select("id").eq("group_id", groupId))).toEqual([]);
    expect(ok(await stranger.client.from("profiles").select("user_id").eq("user_id", organizer.id))).toEqual([]);
    // Members can't see or decide requests; organizers can.
    expect(ok(await member.client.rpc("list_join_requests", { p_group_id: groupId }))).toEqual([]);
    expect((await member.client.rpc("decide_join_request", { p_group_id: groupId, p_user_id: stranger.id, p_approve: true })).error).not.toBeNull();
    expect((await stranger.client.rpc("decide_join_request", { p_group_id: groupId, p_user_id: stranger.id, p_approve: true })).error).not.toBeNull();
    const pending = ok(await organizer.client.rpc("list_join_requests", { p_group_id: groupId }));
    expect(pending.map((r) => r.user_id)).toEqual([stranger.id]);
    // A request can't be written directly by its requester.
    expect((await stranger.client.from("group_join_requests").insert({ group_id: groupId, user_id: stranger.id })).error).not.toBeNull();
    done(await organizer.client.rpc("decide_join_request", { p_group_id: groupId, p_user_id: stranger.id, p_approve: true }));
    expect(ok(await stranger.client.from("groups").select("id").eq("id", groupId))).toEqual([{ id: groupId }]);
    done(await stranger.client.rpc("leave_group", { p_group_id: groupId }));
  });

  it("a declined request leaves the person outside", async () => {
    const other = await createUser("declined");
    ok(await other.client.rpc("join_group", { p_token: inviteToken }));
    done(await organizer.client.rpc("decide_join_request", { p_group_id: groupId, p_user_id: other.id, p_approve: false }));
    expect(ok(await other.client.from("groups").select("id").eq("id", groupId))).toEqual([]);
    expect(ok(await organizer.client.rpc("list_join_requests", { p_group_id: groupId }))).toEqual([]);
  });
});

describe("removed people", () => {
  it("can't rejoin through the current invite", async () => {
    const res = await removed.client.rpc("join_group", { p_token: inviteToken });
    expect(res.error?.message).toMatch(/removed/);
    expect(ok(await removed.client.from("groups").select("id").eq("id", groupId))).toEqual([]);
  });
});

describe("server-only tables", () => {
  it("are closed to signed-in users, even for their own rows", async () => {
    const c = member.client;
    expect((await c.from("link_tokens").insert({ token_hash: "a".repeat(64), user_id: member.id, destination: "/profile", expires_at: new Date(Date.now() + 60_000).toISOString() })).error).not.toBeNull();
    expect((await c.from("link_tokens").select("*")).error?.code).toBe("42501");
    for (const t of ["agent_runs", "channel_identities", "group_channels", "messaging_opt_outs"] as const) {
      expect((await c.from(t).select("*")).error?.code).toBe("42501");
    }
    expect((await c.from("agent_runs").insert({ channel: "webchat", model: "x" })).error).not.toBeNull();
    expect((await c.from("channel_identities").insert({ channel: "imessage", external_id: "+15555550199", user_id: member.id })).error).not.toBeNull();
    expect((await c.from("group_channels").insert({ channel: "imessage", external_chat_id: "chat-1", group_id: groupId })).error).not.toBeNull();
    expect((await c.from("channel_messages_seen").insert({ channel: "imessage", message_id: "m-1" })).error).not.toBeNull();
    expect((await c.from("channel_messages_seen").select("message_id")).error).not.toBeNull();
    expect((await anonClient().from("channel_messages_seen").select("message_id")).error).not.toBeNull();
  });
});

describe("iMessage onboarding tables", () => {
  it("shows invitee phone numbers to organizers only", async () => {
    done(await organizer.client.from("invitees").insert({ group_id: groupId, name: "Sam", phone: "+15555550111", added_by: organizer.id }));
    expect(ok(await organizer.client.from("invitees").select("phone").eq("group_id", groupId))).toEqual([{ phone: "+15555550111" }]);
    expect(ok(await member.client.from("invitees").select("phone").eq("group_id", groupId))).toEqual([]);
    expect(ok(await outsider.client.from("invitees").select("phone").eq("group_id", groupId))).toEqual([]);
    expect((await member.client.from("invitees").insert({ group_id: groupId, name: "X", phone: "+15555550112", added_by: member.id })).error).not.toBeNull();
    expect((await outsider.client.from("invitees").insert({ group_id: groupId, name: "X", phone: "+15555550113", added_by: outsider.id })).error).not.toBeNull();
  });

  it("keeps setup drafts private to their owner", async () => {
    done(await member.client.from("profile_drafts").insert({ user_id: member.id, group_id: groupId, fields: { dietary: ["vegetarian"] } }));
    expect(ok(await organizer.client.from("profile_drafts").select("fields"))).toEqual([]);
    expect(ok(await outsider.client.from("profile_drafts").select("fields"))).toEqual([]);
    expect((await outsider.client.from("profile_drafts").insert({ user_id: outsider.id, group_id: groupId, fields: {} })).error).not.toBeNull();
    expect((await organizer.client.from("profile_drafts").update({ fields: {} }).eq("user_id", member.id).select()).data).toEqual([]);
  });

  it("closes the opt-out list to every signed-in user", async () => {
    expect((await member.client.from("messaging_opt_outs").insert({ phone: "+15555550114" })).error).not.toBeNull();
    expect((await member.client.from("messaging_opt_outs").select("phone")).error).not.toBeNull();
  });

  it("lets each person set only their own paying-for answer", async () => {
    done(await member.client.from("trip_members").upsert({ trip_id: tripId, user_id: member.id, paying_for: "self_plus", paying_for_names: ["Ana"] }, { onConflict: "trip_id,user_id" }));
    expect((await outsider.client.from("trip_members").select("paying_for").eq("trip_id", tripId)).data).toEqual([]);
    expect((await organizer.client.from("trip_members").update({ paying_for: "covered" }).eq("user_id", member.id).select()).data).toEqual([]);
    expect((await member.client.from("trip_members").update({ paying_for: "self", paying_for_names: ["Ana"] }).eq("user_id", member.id)).error).not.toBeNull();
  });
});

describe("agent conversation state", () => {
  it("keeps each thread private to its owner and tied to their own groups", async () => {
    done(await member.client.from("agent_threads").insert({ channel: "webchat", user_id: member.id, group_id: groupId, last_agent_message: "Any dietary needs?" }));
    expect(ok(await organizer.client.from("agent_threads").select("last_agent_message"))).toEqual([]);
    expect(ok(await outsider.client.from("agent_threads").select("last_agent_message"))).toEqual([]);
    // An outsider can't attach a thread to a group they're not in, or write someone else's thread.
    expect((await outsider.client.from("agent_threads").insert({ channel: "webchat", user_id: outsider.id, group_id: groupId })).error).not.toBeNull();
    expect((await outsider.client.from("agent_threads").update({ last_agent_message: "x" }).eq("user_id", member.id).select()).data).toEqual([]);
    expect((await outsider.client.from("agent_threads").insert({ channel: "imessage", user_id: member.id })).error).not.toBeNull();
  });

  it("an outsider's own thread row can't take over anyone else's conversation (QA H1)", async () => {
    // Threads are keyed by owner, so the only row an outsider can write is their own.
    done(await outsider.client.from("agent_threads").insert({ channel: "imessage", user_id: outsider.id }));
    const rows = ok(await admin.from("agent_threads").select("user_id").eq("channel", "imessage").eq("user_id", member.id));
    expect(rows).toEqual([]);
    done(await member.client.from("agent_threads").insert({ channel: "imessage", user_id: member.id, last_agent_message: "hi" }));
  });
});

describe("leaving a group", () => {
  it("removes the member and their RSVPs, and they lose access", async () => {
    done(await member.client.rpc("leave_group", { p_group_id: groupId }));
    expect(ok(await member.client.from("trips").select("id").eq("id", tripId))).toEqual([]);
    expect(ok(await organizer.client.from("trip_members").select("user_id").eq("user_id", member.id))).toEqual([]);
    // Their profile stays, since it's shared across their other groups.
    expect(ok(await member.client.from("profiles").select("display_name").eq("user_id", member.id).single()).display_name).toBe("Max");
  });
});

describe("profile completion", () => {
  it("stamps completed_at the first time the profile is complete", async () => {
    const u = await createUser("completion");
    done(await u.client.from("profiles").update({ display_name: "Ana", home_airports: ["LAX"] }).eq("user_id", u.id));
    expect(ok(await u.client.from("profiles").select("completed_at").eq("user_id", u.id).single()).completed_at).toBeNull();
    done(await u.client.from("profile_details").update({ citizenship_country: "MX" }).eq("user_id", u.id));
    expect(ok(await u.client.from("profiles").select("completed_at").eq("user_id", u.id).single()).completed_at).not.toBeNull();
  });

  it("rejects invalid airports", async () => {
    const res = await organizer.client.from("profiles").update({ home_airports: ["sfo"] }).eq("user_id", organizer.id);
    expect(res.error).not.toBeNull();
  });
});
