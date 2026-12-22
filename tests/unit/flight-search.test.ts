import { describe, expect, it } from "vitest";
import { flightSearch, flightSearchMode } from "@/lib/providers/flights";
import { fakeFlights } from "@/lib/providers/flights/fake";
import { googleFlightsLink } from "@/lib/flights/links";

describe("flight search switch", () => {
  it("is off by default, fake only outside production, Duffel only with both settings", () => {
    expect(flightSearchMode({})).toBe("off");
    expect(flightSearchMode({ FLIGHTS_FAKE: "1" })).toBe("fake");
    expect(flightSearchMode({ FLIGHTS_FAKE: "1", VERCEL_ENV: "production" })).toBe("off");
    expect(flightSearchMode({ FLIGHTS_PROVIDER: "duffel" })).toBe("off");
    expect(flightSearchMode({ FLIGHTS_PROVIDER: "duffel", DUFFEL_ACCESS_TOKEN: "t" })).toBe("duffel");
  });

  it("the Duffel stub refuses to search", async () => {
    const s = flightSearch({ FLIGHTS_PROVIDER: "duffel", DUFFEL_ACCESS_TOKEN: "t" })!;
    await expect(s.search({ origin: "SFO", destination: "LIH", departDate: "2027-03-12", returnDate: null, currency: "USD" }, 10)).rejects.toThrow(/isn't approved yet/);
  });

  it("the fake is deterministic, cheapest first, and links to a public search", async () => {
    const q = { origin: "SFO", destination: "LIH", departDate: "2027-03-12", returnDate: "2027-03-19", currency: "USD" };
    const a = await fakeFlights().search(q, 10);
    expect(a).toEqual(await fakeFlights().search(q, 10));
    expect(a.map((o) => o.priceMinor)).toEqual([...a.map((o) => o.priceMinor)].sort((x, y) => x - y));
    expect(a[0].bookingUrl).toBe(googleFlightsLink("SFO", "LIH", "2027-03-12", "2027-03-19"));
    expect(googleFlightsLink("SFO", "LIH", "2027-03-12", null)).toBe("https://www.google.com/travel/flights?q=Flights%20from%20SFO%20to%20LIH%20on%202027-03-12");
  });
});
