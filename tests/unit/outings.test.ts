import { describe, expect, it } from "vitest";
import { clampParty, lyftTo, openTableSearch, outingLinks, resySearch, uberTo } from "@/lib/links/outings";

describe("ride and restaurant links", () => {
  const stay = { address: "123 Pine Rd, Tahoe City, CA", lat: 39.17, lon: -120.14, name: "Otter Lodge" };
  it("prefills Uber with the stay's address and coordinates, pickup where you are", () => {
    const u = new URL(uberTo(stay));
    expect(u.origin + u.pathname).toBe("https://m.uber.com/ul/");
    expect(u.searchParams.get("pickup")).toBe("my_location");
    expect(u.searchParams.get("dropoff[formatted_address]")).toBe("123 Pine Rd, Tahoe City, CA");
    expect(u.searchParams.get("dropoff[latitude]")).toBe("39.17");
    expect(uberTo({ address: "Tahoe" })).not.toContain("latitude");
  });
  it("gives Lyft only with coordinates", () => {
    expect(lyftTo(stay)).toBe("https://lyft.com/ride?id=lyft&destination%5Blatitude%5D=39.17&destination%5Blongitude%5D=-120.14");
    expect(lyftTo({ address: "Tahoe" })).toBeNull();
  });
  it("prefills OpenTable and Resy with date, party size and place, capped at 20", () => {
    expect(openTableSearch({ near: "Tahoe City, CA", date: "2027-01-30", partySize: 6 })).toBe("https://www.opentable.com/s?dateTime=2027-01-30T19%3A00&covers=6&term=Tahoe%20City%2C%20CA");
    expect(resySearch({ near: "Tahoe City", date: "2027-01-30", partySize: 24 })).toBe("https://resy.com/?date=2027-01-30&seats=20&query=Tahoe%20City");
    expect(clampParty(0)).toBe(1);
    expect(outingLinks({ stay: null, near: "Tahoe", date: "2027-01-30", partySize: 24 })).toMatchObject({ uber: null, lyft: null, bigGroup: true });
  });
});
