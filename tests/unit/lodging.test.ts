import { describe, expect, it } from "vitest";
import { compareAttachment, withBookingHonesty, CANT_BOOK_LINE } from "@/lib/agent/lodging-tool";
import { readListingLinks } from "@/lib/core/listings";
import { airbnbSearchUrl, listingUrl, parseListingUrl, staySearchLinks, vrboSearchUrl } from "@/lib/links/lodging";
import { toTexts } from "@/lib/messaging/text";

describe("stay search links (PM, Dec 22)", () => {
  it("prefill Airbnb and Vrbo with the place, dates and guests", () => {
    expect(airbnbSearchUrl({ place: "Lisbon, Portugal", checkIn: "2027-03-12", checkOut: "2027-03-19", guests: 6 })).toBe(
      "https://www.airbnb.com/s/Lisbon%2C%20Portugal/homes?checkin=2027-03-12&checkout=2027-03-19&adults=6",
    );
    expect(vrboSearchUrl({ place: "Lisbon", checkIn: "2027-03-12", checkOut: "2027-03-19", guests: 6 })).toBe(
      "https://www.vrbo.com/search?destination=Lisbon&startDate=2027-03-12&endDate=2027-03-19&adults=6",
    );
  });
  it("leave out bad or missing dates, cap guests at 16 and say so, and need a place", () => {
    expect(airbnbSearchUrl({ place: "Tahoe", checkIn: "2027-02-14", checkOut: "2027-02-12" })).toBe("https://www.airbnb.com/s/Tahoe/homes");
    const big = staySearchLinks({ place: "Tahoe", guests: 24 });
    expect(big.map((l) => l.label)).toEqual(["Airbnb search: Tahoe (for 16; search twice for 24)", "Vrbo search: Tahoe (for 16; search twice for 24)"]);
    expect(new URL(big[0].href).searchParams.get("adults")).toBe("16");
    expect(staySearchLinks({ place: "  " })).toEqual([]);
  });
});

describe("pasted listings", () => {
  it("keep only the site and listing id, dropping tracking parameters", () => {
    expect(parseListingUrl("https://www.airbnb.com/rooms/53884572811234567?adults=6&source_impression_id=p3_x")).toEqual({ site: "airbnb", ref: "53884572811234567" });
    expect(parseListingUrl("https://airbnb.co.uk/rooms/plus/998877")).toEqual({ site: "airbnb", ref: "998877" });
    expect(parseListingUrl("https://www.vrbo.com/4455667ha?arrival=2027-03-12")).toEqual({ site: "vrbo", ref: "4455667ha" });
    expect(parseListingUrl("https://www.booking.com/hotel/pt/casa-lisboa.en-gb.html?aid=1")).toEqual({ site: "booking", ref: "pt/casa-lisboa" });
    expect(listingUrl({ site: "booking", ref: "pt/casa-lisboa" })).toBe("https://www.booking.com/hotel/pt/casa-lisboa.html");
  });
  it("refuse anything that isn't a listing on a known site", () => {
    for (const bad of ["https://evil.example/rooms/1", "https://www.airbnb.com.evil.example/rooms/1", "https://www.airbnb.com/s/Lisbon/homes", "javascript:alert(1)", "not a url", "https://www.airbnb.com/rooms/1/../../users"]) {
      expect(parseListingUrl(bad)).toBeNull();
    }
    expect(readListingLinks(["https://www.airbnb.com/rooms/1", "https://www.airbnb.com/rooms/1?x=2", "https://x.example"])).toEqual({ listings: [{ site: "airbnb", ref: "1" }], unreadable: 1 });
  });
  it("show side by side in chat and as lines in a text", () => {
    const a = compareAttachment([{ site: "airbnb", ref: "1" }, { site: "vrbo", ref: "2ha" }], "https://app.example/l/tok");
    expect(a).toEqual({
      kind: "compare",
      title: "2 places to compare",
      items: [
        { label: "Option A", site: "Airbnb", href: "https://www.airbnb.com/rooms/1" },
        { label: "Option B", site: "Vrbo", href: "https://www.vrbo.com/2ha" },
      ],
      voteHref: "https://app.example/l/tok",
    });
    expect(toTexts("Here they are.", [a])).toEqual([
      "Here they are.\n\n2 places to compare\nOption A (Airbnb): https://www.airbnb.com/rooms/1\nOption B (Vrbo): https://www.vrbo.com/2ha\nVote: https://app.example/l/tok",
    ]);
  });
});

describe("booking honesty in code", () => {
  const searches = staySearchLinks({ place: "Lisbon" }).map((l) => ({ kind: "link" as const, ...l }));
  it("adds the can't-book line when a reply with stay searches doesn't say it", () => {
    expect(withBookingHonesty("Here are some searches.", searches)).toBe(`${CANT_BOOK_LINE} Here are some searches.`);
    expect(withBookingHonesty("I can't book, but here are searches.", searches)).toBe("I can't book, but here are searches.");
    expect(withBookingHonesty("Lisbon is lovely in March.", [])).toBe("Lisbon is lovely in March.");
  });
});
