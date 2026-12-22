import { describe, expect, it } from "vitest";
import { formatMinor, minorDigits, toMinor } from "@/lib/money";
import { formatDateRange, formatDayList, parseIsoDate } from "@/lib/dates";
import { appUrl } from "@/lib/url";

describe("money", () => {
  it("knows each currency's minor digits", () => {
    expect(minorDigits("USD")).toBe(2);
    expect(minorDigits("jpy")).toBe(0);
    expect(minorDigits("KRW")).toBe(0);
    expect(minorDigits("BHD")).toBe(3);
    expect(() => minorDigits("US")).toThrow();
  });

  it("converts decimal amounts to minor units", () => {
    expect(toMinor("1,234.50", "USD")).toBe(123450);
    expect(toMinor(1234.5, "USD")).toBe(123450);
    expect(toMinor("0.1", "USD")).toBe(10);
    expect(toMinor(0.1 + 0.2, "USD")).toBe(30);
    expect(toMinor("19.995", "USD")).toBe(2000);
    expect(toMinor("5000", "JPY")).toBe(5000);
    expect(toMinor("5000.6", "JPY")).toBe(5001);
    expect(toMinor("1.2345", "BHD")).toBe(1235);
    expect(toMinor("0", "EUR")).toBe(0);
  });

  it("rejects junk", () => {
    expect(() => toMinor("12abc", "USD")).toThrow();
    expect(() => toMinor("", "USD")).toThrow();
    expect(() => toMinor("1e9999", "USD")).toThrow();
  });

  it("formats minor units", () => {
    expect(formatMinor(123450, "USD")).toBe("$1,234.50");
    expect(formatMinor(5000, "JPY")).toBe("¥5,000");
  });
});

describe("dates", () => {
  it("formats ranges", () => {
    expect(formatDateRange("2027-01-29", "2027-01-31")).toBe("Jan 29 to 31, 2027");
    expect(formatDateRange("2027-01-30", "2027-02-02")).toBe("Jan 30 to Feb 2, 2027");
    expect(formatDateRange("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 to Jan 2, 2027");
    expect(formatDateRange("2027-01-29", "2027-01-29")).toBe("Jan 29, 2027");
  });

  it("rejects impossible dates", () => {
    expect(() => parseIsoDate("2027-02-30")).toThrow();
    expect(() => parseIsoDate("Jan 5")).toThrow();
  });
});

describe("appUrl", () => {
  it("uses the stable domain for each environment", () => {
    expect(appUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "quorum.vercel.app" })).toBe(
      "https://quorum.vercel.app",
    );
    expect(appUrl({ VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "q-git-x.vercel.app", VERCEL_URL: "q-abc.vercel.app" })).toBe(
      "https://q-git-x.vercel.app",
    );
    expect(appUrl({})).toBe("http://127.0.0.1:3000");
  });

  it("prefers APP_URL in production, whichever domain Vercel reports", () => {
    const prod = { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "trip-planner-bay-delta.vercel.app" };
    expect(appUrl({ ...prod, APP_URL: "https://quorumtrips.vercel.app" })).toBe("https://quorumtrips.vercel.app");
    expect(appUrl({ ...prod, APP_URL: " https://quorumtrips.vercel.app/ " })).toBe("https://quorumtrips.vercel.app");
    // A malformed value is ignored (and flagged by the startup check).
    for (const bad of ["quorumtrips.vercel.app", "http://quorumtrips.vercel.app", "https://quorumtrips.vercel.app/join"]) {
      expect(appUrl({ ...prod, APP_URL: bad })).toBe("https://trip-planner-bay-delta.vercel.app");
    }
    // Previews never use it.
    expect(appUrl({ VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "q-git-x.vercel.app", APP_URL: "https://quorumtrips.vercel.app" })).toBe("https://q-git-x.vercel.app");
  });
});

describe("formatDayList", () => {
  it("joins runs into ranges for a text", () => {
    expect(formatDayList(["2027-03-12", "2027-03-09", "2027-03-10", "2027-03-11", "2027-03-20"])).toBe("Mar 9 to 12 and Mar 20");
    expect(formatDayList(["2027-02-27", "2027-02-28", "2027-03-01", "2027-03-05", "2027-03-07"])).toBe("Feb 27 to Mar 1, Mar 5 and Mar 7");
    expect(formatDayList(["2027-03-05"])).toBe("Mar 5");
  });
});
