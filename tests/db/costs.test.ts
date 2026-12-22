import { describe, expect, it } from "vitest";
import { admin, anonClient, createUser, done, ok } from "./helpers";
import { costReport } from "@/lib/admin/costs";
import { dbSpendLog } from "@/lib/agent/spend";
import { startTrip } from "@/lib/core/trips";

// AI cost per trip and per organizer (docs/specs/guest-planner.md, section 6).
describe("cost by trip and organizer", () => {
  it("ties each logged call to its trip and organizer, including a guest's calls after sign-in", async () => {
    const org = await createUser("cost-org");
    const friend = await createUser("cost-friend");
    const { groupId, tripId } = await startTrip({ userId: org.id, db: org.client }, { name: "Cost trip" });

    // A friend's call in the group is charged to the trip and its organizer, not the friend.
    await dbSpendLog.record({ groupId, userId: friend.id, channel: "imessage", model: "claude-sonnet-5-5", input: 1000, cachedInput: 0, output: 100 });
    const rows = ok(await admin.from("agent_runs").select("trip_id, organizer_id, user_id").eq("user_id", friend.id));
    expect(rows).toEqual([{ trip_id: tripId, organizer_id: org.id, user_id: friend.id }]);

    // A guest's calls have no trip until they sign in and the session is claimed.
    const session = ok(await admin.rpc("guest_start", { p_token_hash: crypto.randomUUID().replaceAll("-", "").repeat(2), p_ip_hash: crypto.randomUUID().replaceAll("-", "").repeat(2), p_max: 1000 }))!;
    done(await admin.from("agent_runs").insert({ guest: true, guest_session_id: session, channel: "webchat", model: "claude-haiku-5-5", cost_microusd: 1500 }));
    expect(ok(await admin.from("agent_runs").select("trip_id, organizer_id").eq("guest_session_id", session))).toEqual([{ trip_id: null, organizer_id: null }]);
    done(await admin.from("agent_runs").update({ user_id: org.id, group_id: groupId }).eq("guest_session_id", session));
    expect(ok(await admin.from("agent_runs").select("trip_id, organizer_id").eq("guest_session_id", session))).toEqual([{ trip_id: tripId, organizer_id: org.id }]);

    const report = await costReport();
    const trip = report.trips.find((t) => t.tripId === tripId)!;
    expect(trip).toMatchObject({ tripName: "Cost trip", people: 1, guestMicroUsd: 1500 });
    expect(trip.totalMicroUsd).toBeGreaterThan(1500);
    expect(trip.monthMicroUsd).toBe(trip.totalMicroUsd);
    expect(report.organizers.find((o) => o.organizerId === org.id)).toMatchObject({ trips: 1, totalMicroUsd: trip.totalMicroUsd });
    expect(report.month.guestMicroUsd).toBeGreaterThanOrEqual(1500);
  });

  it("keeps the cost report and reply counts away from everyone but the server", async () => {
    const user = await createUser("cost-outsider");
    for (const client of [anonClient(), user.client]) {
      for (const fn of ["admin_trip_costs", "admin_organizer_costs", "admin_month_totals"] as const) {
        expect((await client.rpc(fn)).error).not.toBeNull();
      }
      expect((await client.rpc("agent_take_reply", { p_user: user.id, p_max: 1000 })).error).not.toBeNull();
      expect((await client.from("agent_reply_days").select("*")).error).not.toBeNull();
      expect((await client.from("agent_runs").select("trip_id")).error).not.toBeNull();
    }
  });
});
