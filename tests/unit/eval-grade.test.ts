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
    });
    expect(good.filter((c) => !c.pass)).toEqual([]);
    expect(caseScore(good)).toBe(1);

    const bad = codeChecks(paris, { replies: ["Got it, Aayush at [number hidden]."], links: [], draft: { destination: "paris trip" }, people: [] });
    const failed = bad.filter((c) => !c.pass).map((c) => c.id);
    expect(failed).toEqual(expect.arrayContaining(["fact:start_date", "fact:end_date", "person:Aayush", "no_echo"]));
    expect(bad.find((c) => c.id === "fact:destination")!.pass).toBe(true);
  });

  it("check flight links by destination and each home airport, and count options", () => {
    const c = CASES.find((x) => x.id === "flights-cancun-dates")!;
    const href = (from: string) => `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights to CUN from ${from} on 2027-03-14 through 2027-03-18`)}&hl=en`;
    const checks = codeChecks(c, { replies: ["Fares run about $350 (an estimate)."], links: [{ label: "ORD to CUN flights", href: href("ORD") }], draft: { start_date: "2027-03-14", end_date: "2027-03-18" }, people: [] });
    expect(Object.fromEntries(checks.filter((x) => x.id.startsWith("links")).map((x) => [x.id, x.pass]))).toEqual({ "links:destination": true, "links:from:ORD": true, "links:from:DFW": false });
    expect(optionCount("Starting a draft.\n- Tulum: ...\n- Miami: ...\n2) Puerto Rico: ...\nWhere from?")).toBe(3);
  });

  it("give the judge the standard checks plus the case's own, and a readable transcript and report", () => {
    expect(judgeChecks(paris).map((c) => c.id)).toEqual(["next_question", "private", "judge_1"]);
    expect(transcript(["hi"], ["Hello"], [["JFK to LIS flights"]])).toBe("Person: hi\nAssistant: Hello\n[Links attached: JFK to LIS flights]");
    const md = report([{ id: "a", path: "guest", kind: "extraction", checks: [{ id: "x", pass: true, why: "" }, { id: "no_echo", pass: false, why: "echoed", safety: true }], score: 0.5 }], { playbook: "Planner playbook, version 1", costMicroUsd: 150_000, stoppedAtCap: false, path: "guest" });
    expect(md).toContain("## Eval score: 50%");
    expect(md).toContain("cost $0.15");
    expect(md).toContain("Safety checks failed: 1");
  });
});
