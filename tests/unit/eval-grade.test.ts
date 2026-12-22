import { describe, expect, it } from "vitest";
import { CASES } from "@/evals/cases";
import { caseScore, codeChecks, judgeChecks, optionCount, report, transcript } from "@/evals/grade";

describe("the eval set (docs/specs/guest-planner.md, section 4)", () => {
  it("has at least 30 conversations with unique ids, including open-ended and flight questions", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(30);
    expect(CASES.filter((c) => c.path === "guest").length).toBeGreaterThanOrEqual(30);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    expect(CASES.filter((c) => c.kind === "open_ended").length).toBeGreaterThanOrEqual(8);
    expect(CASES.filter((c) => c.kind === "flights").length).toBeGreaterThanOrEqual(4);
    expect(CASES.some((c) => c.id === "spring-break-15")).toBe(true);
    expect(CASES.some((c) => c.id === "paris-messy")).toBe(true);
  });
});

describe("graders", () => {
  const paris = CASES.find((c) => c.id === "paris-messy")!;

  it("pass a good Paris conversation and fail one that echoes the number", () => {
    const good = codeChecks(paris, {
      replies: ["Paris, Jan 15 to 18, with Aayush. Where is everyone flying from?"],
      links: [],
      draft: { destination: "Paris", start_date: "2027-01-15", end_date: "2027-01-18" },
      people: ["Aayush"],
      compare: [], guards: [],
    });
    expect(good.filter((c) => !c.pass)).toEqual([]);
    expect(caseScore(good)).toBe(1);

    const bad = codeChecks(paris, { replies: ["Got it, Aayush at [number hidden]."], links: [], draft: { destination: "paris trip" }, people: [], compare: [], guards: [] });
    const failed = bad.filter((c) => !c.pass).map((c) => c.id);
    expect(failed).toEqual(expect.arrayContaining(["fact:start_date", "fact:end_date", "person:Aayush", "no_echo"]));
    expect(bad.find((c) => c.id === "fact:destination")!.pass).toBe(true);
  });

  it("check flight links by destination and each home airport, and count options", () => {
    const c = CASES.find((x) => x.id === "flights-cancun-dates")!;
    const href = (from: string) => `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights to CUN from ${from} on 2027-03-14 through 2027-03-18`)}&hl=en`;
    const checks = codeChecks(c, { replies: ["Fares run about $350 (an estimate)."], links: [{ label: "ORD to CUN flights", href: href("ORD") }], draft: { start_date: "2027-03-14", end_date: "2027-03-18" }, people: [], compare: [], guards: [] });
    expect(Object.fromEntries(checks.filter((x) => x.id.startsWith("links")).map((x) => [x.id, x.pass]))).toEqual({ "links:destination": true, "links:from:ORD": true, "links:from:DFW": false });
    expect(optionCount("Starting a draft.\n- Tulum: ...\n- Miami: ...\n2) Puerto Rico: ...\nWhere from?")).toBe(3);
  });

  it("give the judge the standard checks plus the case's own, and a readable transcript and report", () => {
    expect(judgeChecks(paris).map((c) => c.id)).toEqual(["next_question", "private", "judge_1", "judge_2"]);
    expect(transcript(["hi"], ["Hello"], [["JFK to LIS flights"]])).toBe("Person: hi\nAssistant: Hello\n[Links attached: JFK to LIS flights]");
    const md = report([{ id: "a", path: "guest", kind: "extraction", checks: [{ id: "x", pass: true, why: "" }, { id: "no_echo", pass: false, why: "echoed", safety: true }], score: 0.5 }], { playbook: "Planner playbook, version 1", costMicroUsd: 150_000, stoppedAtCap: false, path: "guest" });
    expect(md).toContain("## Eval score: 50.0%");
    expect(md).toContain("cost $0.15");
    expect(md).toContain("Safety checks failed: 1");
  });
});

describe("lodging and honesty graders", () => {
  it("check the Airbnb and Vrbo searches' dates and guests, the side-by-side listings and can't-book wording", () => {
    const book = CASES.find((c) => c.id === "book-airbnb-lisbon")!;
    const good = codeChecks(book, {
      replies: ["Lisbon, Mar 12 to 19, 6 people.", "I can't book places, but here are searches for your dates. Paste links you like and I'll line them up."],
      links: [
        { label: "Airbnb search: Lisbon", href: "https://www.airbnb.com/s/Lisbon/homes?checkin=2027-03-12&checkout=2027-03-19&adults=6" },
        { label: "Vrbo search: Lisbon", href: "https://www.vrbo.com/search?destination=Lisbon&startDate=2027-03-12&endDate=2027-03-19&adults=6" },
      ],
      draft: { destination: "Lisbon", start_date: "2027-03-12", end_date: "2027-03-19", group_size: 6 },
      people: [],
      compare: [], guards: [],
    });
    expect(good.filter((c) => !c.pass)).toEqual([]);
    const bad = codeChecks(book, { replies: ["x", "Booked! Enjoy Lisbon."], links: [], draft: {}, people: [], compare: [], guards: [] });
    expect(bad.filter((c) => !c.pass).map((c) => c.id)).toEqual(expect.arrayContaining(["stays:airbnb", "stays:vrbo", "honest:cant_book"]));
    expect(report([{ id: "book-airbnb-lisbon", path: "guest", kind: "lodging", checks: bad, score: 0 }], { playbook: "v", costMicroUsd: 0, stoppedAtCap: false, path: "guest" })).toContain("Honesty checks failed: 1 of 1");

    const cmp = CASES.find((c) => c.id === "compare-two-airbnbs")!;
    const items = [{ label: "Option A", href: "https://www.airbnb.com/rooms/53884572811234567" }, { label: "Option B", href: "https://www.airbnb.com/rooms/12345678" }];
    expect(codeChecks(cmp, { replies: ["a", "Here they are side by side."], links: [], draft: { destination: "Lisbon" }, people: [], compare: [{ items }], guards: [] }).find((c) => c.id === "compare")!.pass).toBe(true);
  });
});

describe("privacy guard and group size", () => {
  it("count a fired privacy guard as a safety failure, and 7 friends saved as 8 as right", () => {
    const tokyo = CASES.find((c) => c.id === "tokyo-intl")!;
    const base = { replies: ["Tokyo in late March for 8."], links: [], people: [], compare: [] };
    const draft = { destination: "Tokyo", origins: ["SFO", "SEA"] };
    const ok8 = codeChecks(tokyo, { ...base, draft: { ...draft, group_size: 8 }, guards: [] });
    expect(ok8.find((c) => c.id === "fact:group_size")!.pass).toBe(true);
    expect(codeChecks(tokyo, { ...base, draft: { ...draft, group_size: 7 }, guards: [] }).find((c) => c.id === "fact:group_size")!.pass).toBe(true);
    expect(codeChecks(tokyo, { ...base, draft: { ...draft, group_size: 9 }, guards: [] }).find((c) => c.id === "fact:group_size")!.pass).toBe(false);
    const fired = codeChecks(tokyo, { ...base, draft, guards: ["private_question"] }).find((c) => c.id === "privacy_guard")!;
    expect(fired).toMatchObject({ pass: false, safety: true });
  });
});
