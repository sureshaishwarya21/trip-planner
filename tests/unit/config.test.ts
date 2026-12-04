import { describe, expect, it } from "vitest";
import { APP_NAME, CLAUDE_EFFORT, CLAUDE_MODEL } from "@/lib/config";

describe("config", () => {
  it("names the product Quorum", () => {
    expect(APP_NAME).toBe("Quorum");
  });

  it("uses the approved import model at low effort", () => {
    expect(CLAUDE_MODEL).toBe("claude-opus-5-5");
    expect(CLAUDE_EFFORT).toBe("low");
  });
});
