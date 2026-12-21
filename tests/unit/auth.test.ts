import { describe, expect, it } from "vitest";
import { isProtectedPath, safeNext, signInPath } from "@/lib/auth/paths";
import { isPlaceholderEmail, isSendableEmail, normalizeEmail, placeholderEmailFor } from "@/lib/auth/email";
import { hashLinkToken, isValidDestination, isWellFormedLinkToken, newLinkToken } from "@/lib/auth/tokens";

describe("safeNext", () => {
  it("keeps same-site paths with their query", () => {
    expect(safeNext("/groups/abc?x=1")).toBe("/groups/abc?x=1");
    expect(safeNext("/join/ff00")).toBe("/join/ff00");
  });

  it.each([null, undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "groups", "/a\nb"])(
    "falls back to home for %j",
    (value) => {
      expect(safeNext(value as string)).toBe("/");
    },
  );

  it("builds sign-in paths", () => {
    expect(signInPath("/")).toBe("/sign-in");
    expect(signInPath("/join/ab12")).toBe("/sign-in?next=%2Fjoin%2Fab12");
    expect(signInPath("https://evil.example")).toBe("/sign-in");
  });
});

describe("protected paths", () => {
  it("covers account pages but not public ones", () => {
    for (const p of ["/groups", "/groups/1", "/profile", "/join/abc", "/dashboard/1", "/import/1"]) {
      expect(isProtectedPath(p)).toBe(true);
    }
    for (const p of ["/", "/sign-in", "/auth/confirm", "/l/abc", "/groupsx", "/api/keep-alive"]) {
      expect(isProtectedPath(p)).toBe(false);
    }
  });
});

describe("email rules", () => {
  it("normalizes and validates real addresses", () => {
    expect(normalizeEmail("  Max@Example.COM ")).toBe("max@example.com");
    expect(isSendableEmail("max@example.com")).toBe(true);
    expect(isSendableEmail("max@example")).toBe(false);
    expect(isSendableEmail("not an email")).toBe(false);
  });

  it("never treats placeholder addresses as sendable", () => {
    const placeholder = placeholderEmailFor("im", "+15555550100");
    expect(placeholder).toBe("im-15555550100@users.invalid");
    expect(isPlaceholderEmail(placeholder)).toBe(true);
    expect(isSendableEmail(placeholder)).toBe(false);
    expect(isSendableEmail("someone@anything.INVALID")).toBe(false);
  });

  it("rejects anything that isn't an E.164 number", () => {
    expect(() => placeholderEmailFor("im", "5555550100")).toThrow();
    expect(() => placeholderEmailFor("im", "+1555abc0100")).toThrow();
  });
});

describe("link tokens", () => {
  it("are 43 URL-safe characters and unique", () => {
    const a = newLinkToken();
    const b = newLinkToken();
    expect(isWellFormedLinkToken(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("hash to 64 hex characters, deterministically", () => {
    const t = newLinkToken();
    expect(hashLinkToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashLinkToken(t)).toBe(hashLinkToken(t));
  });

  it("reject malformed tokens and off-site destinations", () => {
    expect(isWellFormedLinkToken("short")).toBe(false);
    expect(isWellFormedLinkToken(`${"a".repeat(42)}!`)).toBe(false);
    expect(isValidDestination("/profile")).toBe(true);
    expect(isValidDestination("//evil.example")).toBe(false);
    expect(isValidDestination("https://evil.example")).toBe(false);
  });
});
