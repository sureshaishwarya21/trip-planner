import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractPrompt } from "@/lib/agent/prompts";
import { introMessage, MissingOrganizerName, setupOpening } from "@/lib/agent/templates";
import { PRIVATE_DETAILS_LINE, groupMode } from "@/lib/config";

const md = readFileSync("docs/agent/system-prompt.md", "utf8");

describe("agent prompts", () => {
  it("loads both prompts from the doc with the app name filled in", () => {
    const reply = extractPrompt(md, "Reply prompt");
    expect(reply).toContain("You are Quorum");
    expect(reply).not.toContain("{{");
    expect(reply).toContain("Never ask for budget, visa situation, citizenship");
    expect(extractPrompt(md, "Screening prompt")).toContain("Return only JSON");
    expect(() => extractPrompt(md, "Missing")).toThrow();
  });

  it("puts the private-details line in the intro and the first setup message", () => {
    expect(setupOpening({ firstName: "Sam", tripName: "Cabin" })).toContain(PRIVATE_DETAILS_LINE);
    for (const mode of ["group", "direct"] as const) {
      expect(introMessage({ organizerName: "Priya", tripName: "Cabin", link: "https://x/join/t", mode })).toContain(PRIVATE_DETAILS_LINE);
    }
  });

  it("defaults to direct mode unless group mode is set", () => {
    expect(groupMode({})).toBe("direct");
    expect(groupMode({ MESSAGING_GROUP_MODE: "group" })).toBe("group");
    expect(groupMode({ MESSAGING_GROUP_MODE: "yes" })).toBe("direct");
  });
  it("won't write the group-mode intro without the organizer's name", () => {
    expect(() => introMessage({ organizerName: " ", tripName: "Cabin", link: "https://x/join/t", mode: "group" })).toThrow(MissingOrganizerName);
  });
});
