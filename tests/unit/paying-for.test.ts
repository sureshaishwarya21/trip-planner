import { describe, expect, it } from "vitest";
import { describePayingFor } from "@/lib/trip/paying-for";

describe("describePayingFor", () => {
  it("describes each answer", () => {
    expect(describePayingFor({ payingFor: null, payingForNames: [], coveredBy: null })).toBe("Not answered");
    expect(describePayingFor({ payingFor: "self", payingForNames: [], coveredBy: null })).toBe("Just themselves");
    expect(describePayingFor({ payingFor: "self_plus", payingForNames: ["Ana"], coveredBy: null })).toBe("Themselves, Ana");
    expect(describePayingFor({ payingFor: "self_plus", payingForNames: ["Ana", "Raj", "Li"], coveredBy: null })).toBe("Themselves, Ana, Raj and Li");
    expect(describePayingFor({ payingFor: "covered", payingForNames: [], coveredBy: "Sam" })).toBe("Covered by Sam");
    expect(describePayingFor({ payingFor: "covered", payingForNames: [], coveredBy: null })).toBe("Someone else is covering them");
  });
});
