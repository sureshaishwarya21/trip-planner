import { describe, expect, it } from "vitest";
import { maskContacts } from "@/lib/agent/mask";
import { playbookVersion, prompts } from "@/lib/agent/prompts";
import { flightLinks, googleFlightsUrl } from "@/lib/links/flights";
import { mergePlan, parsePlan, pickPlan, planHasContact, planRows } from "@/lib/trips/plan";

describe("flight links (docs/specs/guest-planner.md, section 7)", () => {
  it("prefills Google Flights with the route and dates, round trip or one way", () => {
    const u = new URL(googleFlightsUrl({ from: "jfk", to: "LIS", depart: "2027-03-12", ret: "2027-03-19" }));
    expect(u.origin + u.pathname).toBe("https://www.google.com/travel/flights");
    expect(u.searchParams.get("q")).toBe("Flights to LIS from JFK on 2027-03-12 through 2027-03-19");
    expect(new URL(googleFlightsUrl({ from: "SFO", to: "LIS", depart: "2027-03-12" })).searchParams.get("q")).toBe("Flights to LIS from SFO on 2027-03-12 one way");
    expect(new URL(googleFlightsUrl({ from: "SFO", to: "LIS" })).searchParams.get("q")).toBe("Flights to LIS from SFO");
  });

  it("gives one link per home airport, skipping repeats, bad codes and the destination itself", () => {
    const links = flightLinks(["JFK", "ewr", "JFK", "LIS", "New York", "BOS"], "LIS", "2027-03-12", "2027-03-19");
    expect(links.map((l) => l.from)).toEqual(["JFK", "EWR", "BOS"]);
    expect(() => googleFlightsUrl({ from: "NYC1", to: "LIS" })).toThrow();
  });
});

describe("trip plan fields", () => {
  it("keeps only plan fields, merges updates, and drops anything that doesn't fit", () => {
    const p = pickPlan({ group_size: 15, season: "spring break", candidates: ["Tulum", "Miami", "Puerto Rico"], name: "ignored", phone: "x" });
    expect(p).toEqual({ group_size: 15, season: "spring break", candidates: ["Tulum", "Miami", "Puerto Rico"] });
    expect(mergePlan(p, { origins: ["NYC", "Boston"], group_size: undefined })).toEqual({ ...p, origins: ["NYC", "Boston"] });
    expect(parsePlan({ group_size: "lots" })).toEqual({});
    expect(parsePlan(null)).toEqual({});
    expect(planRows(p).map((r) => r.label)).toEqual(["Deciding between", "When", "Group size"]);
  });

  it("spots phone numbers and emails in any text field", () => {
    expect(planHasContact({ must_dos: ["call Sam at 415 555 0123"] })).toBe(true);
    expect(planHasContact({ vibe: "email me at a@b.co" })).toBe(true);
    expect(planHasContact({ season: "March 2027", group_size: 15 })).toBe(false);
  });
});

describe("the reply mask", () => {
  it("hides numbers and emails but leaves dates, prices and last-four readbacks", () => {
    expect(maskContacts("Text Aayush at (408) 555-0123 or aayush@example.com")).toBe("Text Aayush at [number hidden] or [email hidden]");
    expect(maskContacts("Jan 15 to 18, 2027-01-15 - 2027-01-18, about $1,200 to $1,800 each, Sam (...0123)")).toBe("Jan 15 to 18, 2027-01-15 - 2027-01-18, about $1,200 to $1,800 each, Sam (...0123)");
  });
});

describe("the planner playbook", () => {
  it("is versioned and appended to both chat prompts, not the screening prompt", () => {
    const p = prompts();
    expect(playbookVersion(p.playbook)).toMatch(/^Planner playbook, version \d+ \(\d{4}-\d{2}-\d{2}\)$/);
    expect(p.reply.endsWith(p.playbook)).toBe(true);
    expect(p.guest.endsWith(p.playbook)).toBe(true);
    expect(p.screen).not.toContain("Planner playbook");
    expect(p.playbook).toContain("3 or 4 options");
    expect(p.playbook).toContain("flight_links");
    expect(p.playbook).not.toMatch(/—/);
  });
});

describe("one flight link per home airport (PM, Dec 22)", () => {
  it("adds links the model left out, for home airports named in a flight question", async () => {
    const { airportCodesIn, completeFlightLinks } = await import("@/lib/agent/flight-links-tool");
    expect(airportCodesIn("we're flying to kauai from SFO, SEA and JFK in march, USD 900 each")).toEqual(["SFO", "SEA", "JFK"]);
    const q = (href: string) => new URL(href).searchParams.get("q");
    // The model attached nothing: the trip's destination airport fills in.
    const none = completeFlightLinks([], "we're flying to kauai from SFO, SEA and JFK in march", { to: "LIH" });
    expect(none.map((a) => (a.kind === "link" ? q(a.href) : ""))).toEqual(["Flights to LIH from SFO", "Flights to LIH from SEA", "Flights to LIH from JFK"]);
    // The model attached one: the rest follow its destination and dates.
    const one = { kind: "link" as const, label: "SFO to LIH flights", href: `https://www.google.com/travel/flights?q=${encodeURIComponent("Flights to LIH from SFO on 2027-03-10 through 2027-03-17")}&hl=en` };
    const rest = completeFlightLinks([one], "flights from SFO, SEA and JFK", {});
    expect(rest.map((a) => (a.kind === "link" ? q(a.href) : ""))).toEqual(["Flights to LIH from SEA on 2027-03-10 through 2027-03-17", "Flights to LIH from JFK on 2027-03-10 through 2027-03-17"]);
    // Not a flight question, or no destination known: nothing added.
    expect(completeFlightLinks([], "dinner near SFO?", { to: "LIH" })).toEqual([]);
    expect(completeFlightLinks([], "flying from SFO", {})).toEqual([]);
  });
});
