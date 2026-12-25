import { describe, expect, it } from "vitest";
import { adviceLines, flightAdvice, groupSummary, hotelAdvice, sources } from "@/lib/points/coach";
import { POINTS, staleEntries } from "@/lib/points/data";
import { routeKeys } from "@/lib/points/regions";
import { awardLinks } from "@/lib/links/awards";
import { CARDS, LOYALTY_PROGRAMS } from "@/lib/profile/options";

const money = (m: number) => `$${(m / 100).toFixed(0)}`;

describe("the points data file", () => {
  it("gives every entry a public source and a last-checked field, and names only curated cards and programs", () => {
    const names = new Set<string>(LOYALTY_PROGRAMS);
    for (const c of POINTS.currencies) {
      expect(names.has(c.name), c.name).toBe(true);
      for (const card of c.cards) expect(CARDS as readonly string[], card).toContain(card);
      for (const p of c.partners) expect(names.has(p.program), p.program).toBe(true);
      expect(c.source).toMatch(/^https:\/\//);
      expect(c).toHaveProperty("last_checked");
    }
    for (const c of POINTS.cobrand_cards) {
      expect(CARDS as readonly string[]).toContain(c.card);
      expect(names.has(c.program)).toBe(true);
    }
    for (const p of POINTS.programs) expect(names.has(p.name), p.name).toBe(true);
    for (const e of [...POINTS.flight_awards, ...POINTS.sweet_spots]) {
      expect(e.source).toMatch(/^https:\/\//);
      expect(e).toHaveProperty("last_checked");
    }
  });

  it("lists entries never checked or older than 90 days for the monthly note", () => {
    const fresh = structuredClone(POINTS);
    for (const list of [fresh.currencies, fresh.programs, fresh.flight_awards, fresh.sweet_spots] as { last_checked: string | null }[][]) for (const e of list) e.last_checked = "2027-01-01";
    expect(staleEntries("2027-03-01", fresh)).toEqual([]);
    fresh.currencies[0].last_checked = "2026-11-01";
    fresh.sweet_spots[0].last_checked = null;
    expect(staleEntries("2027-03-01", fresh).map((e) => e.lastChecked)).toEqual(["2026-11-01", null]);
  });
});

describe("routes", () => {
  it("maps airports to award routes, most specific first, either direction", () => {
    expect(routeKeys("SFO", "LIH")).toEqual(["us_west-hawaii", "us-hawaii"]);
    expect(routeKeys("LIH", "JFK")).toEqual(["us-hawaii"]);
    expect(routeKeys("BOS", "CDG")).toEqual(["us-europe"]);
    expect(routeKeys("XXX", "YYY")).toEqual([]);
  });
});

describe("the coach", () => {
  it("knows which cards transfer and which only earn", () => {
    const s = sources({ programs: [], cards: ["Chase Freedom Flex", "Delta SkyMiles Gold"] });
    expect(s.currencies).toEqual([]);
    expect([...s.direct.keys()]).toEqual(["Delta SkyMiles"]);
    expect(s.notes[0]).toContain("Freedom cards");
  });

  it("says use Chase points through United or Aeroplan for Kauai when the balance covers it and the value is good", () => {
    const a = flightAdvice({ programs: [{ program: "Chase Ultimate Rewards", balance: 80000 }], cards: ["Chase Sapphire Preferred"] }, { from: "SFO", to: "LIH", cashMinor: 45000 });
    expect(a.choice).toBe("points");
    expect(a.best?.via?.currency).toBe("Chase Ultimate Rewards");
    expect(["Air Canada Aeroplan", "British Airways Executive Club", "United MileagePlus"]).toContain(a.best?.program);
    expect(a.best!.enough).toBe(true);
    expect(a.savingsMinor).toBe(45000 - 600);
    expect(a.sweetSpots.map((s) => s.text).join(" ")).toMatch(/Hawaii/);
    const text = adviceLines(a, { money }).join(" ");
    expect(text).toContain("estimate");
    expect(text).toContain("You have enough points for this");
    expect(text).not.toContain("80,000");
    expect(text).not.toContain("80000");
  });

  it("says pay cash when the points don't cover it, or the fare is cheap", () => {
    expect(flightAdvice({ programs: [{ program: "United MileagePlus", balance: 4000 }], cards: [] }, { from: "SFO", to: "LIH", cashMinor: 45000 }).choice).toBe("cash");
    expect(flightAdvice({ programs: [{ program: "United MileagePlus", balance: 90000 }], cards: [] }, { from: "SFO", to: "LAX", cashMinor: 6900 }).choice).toBe("cash");
  });

  it("asks to check when only the card is known, and has nothing for cards that don't fit", () => {
    expect(flightAdvice({ programs: [], cards: ["United Explorer"] }, { from: "SFO", to: "LIH", cashMinor: 45000 }).choice).toBe("check");
    expect(flightAdvice({ programs: [], cards: ["Apple Card"] }, { from: "SFO", to: "LIH", cashMinor: 45000 }).choice).toBe("none");
  });

  it("prices fare-based programs from the cash fare", () => {
    const a = flightAdvice({ programs: [{ program: "Southwest Rapid Rewards", balance: 50000 }], cards: [] }, { from: "OAK", to: "LAS", cashMinor: 13600 });
    expect(a.best?.program).toBe("Southwest Rapid Rewards");
    expect(a.best?.estimate).toBe(10000);
  });

  it("handles hotels by chain, with the sweet spots", () => {
    const a = hotelAdvice({ programs: [{ program: "Chase Ultimate Rewards", balance: 60000 }], cards: ["Chase Sapphire Reserve"] }, { chain: "Grand Hyatt Kauai", nights: 3, cashPerNightMinor: 45000 });
    expect(a.best?.program).toBe("World of Hyatt");
    expect(a.choice).toBe("points");
    expect(a.sweetSpots[0].estimate).toContain("estimate");
    expect(hotelAdvice({ programs: [], cards: [] }, { chain: "Hilton Hawaiian Village", nights: 5 }).sweetSpots[0].text).toContain("5th award night");
  });

  it("sums the group without any balance", () => {
    const yes = flightAdvice({ programs: [{ program: "Chase Ultimate Rewards", balance: 80000 }], cards: [] }, { from: "SFO", to: "LIH", cashMinor: 45000 });
    const no = flightAdvice({ programs: [], cards: [] }, { from: "SFO", to: "LIH", cashMinor: 45000 });
    expect(groupSummary([{ advice: yes }, { advice: yes }, { advice: no }])).toEqual({ count: 2, savingsMinor: 2 * 44400 });
  });

  it("links to official award search and to award tools, nothing else", () => {
    const links = awardLinks(["United MileagePlus", "World of Hyatt"]);
    expect(links[0]).toEqual({ label: "United MileagePlus award search", url: "https://www.united.com/en/us" });
    expect(links.map((l) => l.label)).toContain("Search awards on seats.aero");
    for (const l of links) expect(l.url).toMatch(/^https:\/\//);
  });
});

describe("the chat tool", async () => {
  const { pointsResult, pointsAdvice, guestHoldings, GROUP_POINTS_LINE, pointsSchema } = await import("@/lib/agent/points-tool");
  it("never returns a balance, labels estimates, and attaches only award search links", () => {
    const attached: { label: string; href: string }[] = [];
    const a = pointsAdvice({ programs: [{ program: "Chase Ultimate Rewards", balance: 83000 }], cards: [] }, { kind: "flight", from: "SFO", to: "LIH", cash_usd: 450 });
    const r = pointsResult(a, (x) => { if (x.kind === "link") attached.push(x); }, { hasProfilePoints: true, profileHref: null });
    const json = JSON.stringify(r);
    expect(json).not.toMatch(/83,?000|83k/);
    expect(json).toContain("estimate");
    expect(attached.length).toBeGreaterThan(0);
    for (const l of attached) expect(l.href).toMatch(/^https:\/\//);
  });

  it("points people with nothing saved to their private profile", () => {
    const attached: { label: string; href: string }[] = [];
    const r = pointsResult(pointsAdvice({ programs: [], cards: [] }, { kind: "flight", from: "SFO", to: "LIH" }), (x) => { if (x.kind === "link") attached.push(x); }, { hasProfilePoints: false, profileHref: "https://example.test/profile" });
    expect(attached.some((l) => l.href === "https://example.test/profile")).toBe(true);
    expect(r.rules.join(" ")).toContain("Never ask for cards");
  });

  it("turns names a guest mentioned into holdings without balances", () => {
    const h = guestHoldings(["Chase Sapphire Preferred", "World of Hyatt", "made up"]);
    expect(h.programs).toEqual([]);
    expect(h.cards).toContain("Chase Sapphire Preferred");
    const a = pointsAdvice(h, { kind: "flight", from: "SFO", to: "LIH", cash_usd: 450 });
    expect(a.best?.enough).toBeNull();
    expect(a.choice).toBe("check");
  });

  it("keeps the group chat to one line with no names or numbers", () => {
    expect(GROUP_POINTS_LINE).toBe("Some of you could use points. Text me 1:1 and I'll tell you privately.");
    expect(pointsSchema.safeParse({ kind: "flight", from: "SFO" }).success).toBe(false);
  });
});

describe("Bilt partners (Dec 25 check)", () => {
  it("match Bilt's list: no American, with Southwest, JetBlue and Wyndham", () => {
    const bilt = POINTS.currencies.find((c) => c.name === "Bilt Rewards")!;
    const names = bilt.partners.map((p) => p.program);
    expect(names).not.toContain("American AAdvantage");
    for (const n of ["Southwest Rapid Rewards", "JetBlue TrueBlue", "Wyndham Rewards"]) expect(names).toContain(n);
    const a = flightAdvice({ programs: [{ program: "Bilt Rewards", balance: 50000 }], cards: [] }, { from: "DFW", to: "LAX", cashMinor: 30000 });
    expect(a.options.some((o) => o.program === "American AAdvantage")).toBe(false);
  });
});
