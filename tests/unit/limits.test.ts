import { describe, expect, it } from "vitest";
import { isAdmin } from "@/lib/admin/costs";
import { limitsFor } from "@/lib/agent/limits";
import { PAUSE_MESSAGE, capMessage } from "@/lib/agent/spend";
import { appPauseMicroUsd, evalsAutomatic } from "@/lib/config";

describe("limits (docs/specs/guest-planner.md, section 6 and decision 2)", () => {
  it("gives everyone 200 replies a day and pauses the app at $8 in January, $7 from Feb 1", () => {
    expect(limitsFor("someone", new Date("2027-01-31T23:59:00Z"))).toEqual({ repliesPerPersonPerDay: 200, appPauseMicroUsd: 8_000_000 });
    expect(limitsFor(null, new Date("2027-02-01T00:00:00Z"))).toEqual({ repliesPerPersonPerDay: 200, appPauseMicroUsd: 7_000_000 });
    expect(appPauseMicroUsd(new Date("2026-12-22T12:00:00Z"))).toBe(8_000_000);
  });

  it("runs evals by hand in January and on their own from Feb 1", () => {
    expect(evalsAutomatic(new Date("2027-01-31T12:00:00Z"))).toBe(false);
    expect(evalsAutomatic(new Date("2027-02-01T00:00:00Z"))).toBe(true);
  });

  it("uses the same pause message at either level, and no limit wording mentions paying", () => {
    expect(PAUSE_MESSAGE).toBe("Quorum's chat is taking a short break. Your trip, dashboard and links all still work.");
    expect(capMessage("monthly")).toBe(PAUSE_MESSAGE);
    for (const text of [capMessage("monthly"), capMessage("person_daily")]) expect(text).not.toMatch(/pay|upgrade|plan|\$/i);
  });

  it("opens /admin only to the listed user IDs, and to nobody when unset", () => {
    expect(isAdmin("a", {})).toBe(false);
    expect(isAdmin("a", { ADMIN_USER_IDS: "" })).toBe(false);
    expect(isAdmin("a", { ADMIN_USER_IDS: "b, a ,c" })).toBe(true);
    expect(isAdmin("ab", { ADMIN_USER_IDS: "a,b" })).toBe(false);
  });
});
