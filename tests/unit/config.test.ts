import { describe, expect, it } from "vitest";
import {
  AGENT_EFFORT,
  AGENT_MAX_TOOL_ROUNDS,
  AGENT_MODEL,
  APP_NAME,
  IMPORT_EFFORT,
  IMPORT_MODEL,
  SCREEN_MODEL,
} from "@/lib/config";

describe("config", () => {
  it("names the product Quorum", () => {
    expect(APP_NAME).toBe("Quorum");
  });

  it("uses the approved models", () => {
    expect(IMPORT_MODEL).toBe("claude-opus-5-5");
    expect(IMPORT_EFFORT).toBe("low");
    expect(SCREEN_MODEL).toBe("claude-haiku-5-5");
    expect(AGENT_MODEL).toBe("claude-sonnet-5-5");
    expect(AGENT_EFFORT).toBe("low");
  });

  it("caps agent tool rounds at 5", () => {
    expect(AGENT_MAX_TOOL_ROUNDS).toBe(5);
  });
});
