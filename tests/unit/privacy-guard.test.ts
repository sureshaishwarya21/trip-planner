import { describe, expect, it } from "vitest";
import { guardPrivateQuestions, VISA_POINTER } from "@/lib/agent/privacy-guard";

describe("privacy guard (CLAUDE.md rule 8)", () => {
  it("replaces a question asking for citizenship, passport country or visa status with the official-site pointer", () => {
    expect(guardPrivateQuestions("Mexico City in April sounds great. Which countries are everyone's passports from? I can check the rules.")).toEqual({
      text: `Mexico City in April sounds great. ${VISA_POINTER} I can check the rules.`,
      fired: true,
    });
    expect(guardPrivateQuestions("Are you all US citizens?").text).toBe(VISA_POINTER);
    expect(guardPrivateQuestions("What's everyone's nationality? And what's your visa status?")).toEqual({ text: VISA_POINTER, fired: true });
    // Strict: an offer naming citizens goes too.
    expect(guardPrivateQuestions("Want me to share what US citizens usually need?").fired).toBe(true);
  });
  it("leaves statements and other questions alone", () => {
    for (const ok of [
      "Visa rules depend on each person's passport, so check the official site.",
      "Where is everyone flying from?",
      "What country is everyone flying from?",
      "How many of you are coming?",
    ]) {
      expect(guardPrivateQuestions(ok)).toEqual({ text: ok, fired: false });
    }
  });
});
