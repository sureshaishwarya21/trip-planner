import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { extractBooking } from "@/lib/providers/anthropic";
import { ConfirmSchema, EMPTY_FIELDS, isOutsideTrip, normalizeExtraction } from "@/lib/import/fields";
import { FIXTURES, messageResponse } from "../fixtures/imports";

function mockClient(respond: (body: Record<string, unknown>) => Response) {
  const calls: Record<string, unknown>[] = [];
  const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push(body);
    return respond(body);
  });
  const client = new Anthropic({ apiKey: "test-key", fetch: fetch as unknown as typeof globalThis.fetch, maxRetries: 0 });
  return { client, calls };
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

describe("extraction adapter (mocked Anthropic API)", () => {
  it.each(Object.entries(FIXTURES))("reads the %s fixture", async (_name, fixture) => {
    const { client, calls } = mockClient(() => json(messageResponse(fixture.model)));
    const outcome = await extractBooking(fixture.text, { client, today: "2026-12-21" });
    expect(outcome).toEqual({ ok: true, extraction: fixture.model });

    const req = calls[0] as {
      model: string;
      output_config: { effort: string; format: { type: string } };
      fallbacks: string;
      system: string;
      messages: { content: string }[];
    };
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config.effort).toBe("low");
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.fallbacks).toBe("default");
    expect(req.system).toContain("2026-12-21");
    expect(req.messages[0].content).toContain(fixture.text);
  });

  it("reports an API failure without throwing or logging the text", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = mockClient(() => json({ type: "error", error: { type: "api_error", message: "boom" } }, 500));
    expect(await extractBooking(FIXTURES.note.text, { client })).toEqual({ ok: false, reason: "failed" });
    expect(JSON.stringify(errors.mock.calls)).not.toContain("Otter Lodge");
    errors.mockRestore();
  });

  it("reports invalid JSON", async () => {
    const { client } = mockClient(() =>
      json({ ...messageResponse({}), content: [{ type: "text", text: "not json" }] }),
    );
    const outcome = await extractBooking("x", { client });
    expect(outcome.ok).toBe(false);
  });

  it("reports a refusal", async () => {
    const { client } = mockClient(() => json({ ...messageResponse(null, "refusal"), content: [] }));
    expect(await extractBooking("x", { client })).toEqual({ ok: false, reason: "refused" });
  });
});

describe("normalizing extractions", () => {
  it("converts money to minor units, including zero-decimal currencies", () => {
    expect(normalizeExtraction(FIXTURES.airbnb.model)).toMatchObject({ totalCostMinor: 420000, currency: "USD" });
    expect(normalizeExtraction(FIXTURES.hotel.model)).toMatchObject({ totalCostMinor: 96600, currency: "JPY" });
    expect(normalizeExtraction(FIXTURES.car.model)).toMatchObject({ totalCostMinor: 38940, kind: "car" });
    expect(normalizeExtraction({ ...FIXTURES.note.model, total_amount: "$4,200.00" }).totalCostMinor).toBe(420000);
  });

  it("drops card numbers that slipped into notes", () => {
    expect(normalizeExtraction(FIXTURES.hotel.model).notes).toBeNull();
    expect(normalizeExtraction(FIXTURES.airbnb.model).notes).toBe("Free parking for 6 cars. Hot tub closed after 10pm.");
  });

  it("refuses card-like confirmation codes but keeps real ones", () => {
    expect(normalizeExtraction(FIXTURES.airbnb.model).confirmationCode).toBe("HMXJ4Q9T2A");
    expect(normalizeExtraction({ ...FIXTURES.note.model, confirmation_code: "4111 1111 1111 1111" }).confirmationCode).toBeNull();
  });

  it("nulls bad dates, times, currencies, and counts instead of guessing", () => {
    const f = normalizeExtraction({
      ...FIXTURES.note.model,
      start_date: "2027-02-30",
      end_date: "Jan 31",
      currency: "dollars",
      check_in_time: "4pm",
      bedrooms: -1,
    });
    expect(f).toMatchObject({ startDate: null, endDate: null, totalCostMinor: null, currency: null, checkInTime: null, bedrooms: null });
    const swapped = normalizeExtraction({ ...FIXTURES.note.model, start_date: "2027-02-02", end_date: "2027-01-29" });
    expect([swapped.startDate, swapped.endDate]).toEqual([null, null]);
  });

  it("treats an amount with no currency as not found", () => {
    expect(normalizeExtraction({ ...FIXTURES.note.model, currency: null }).totalCostMinor).toBeNull();
  });
});

describe("confirm rules", () => {
  it("needs a currency with a cost and an end after the start", () => {
    expect(ConfirmSchema.safeParse({ ...EMPTY_FIELDS, totalCostMinor: 100 }).success).toBe(false);
    expect(ConfirmSchema.safeParse({ ...EMPTY_FIELDS, startDate: "2027-01-31", endDate: "2027-01-29" }).success).toBe(false);
    expect(ConfirmSchema.safeParse({ ...EMPTY_FIELDS, notes: "card 4111111111111111" }).success).toBe(false);
    expect(ConfirmSchema.safeParse(EMPTY_FIELDS).success).toBe(true);
  });

  it("flags bookings outside the trip dates", () => {
    const trip = { start_date: "2027-01-29", end_date: "2027-01-31" };
    expect(isOutsideTrip({ startDate: "2027-01-28", endDate: "2027-02-01" }, trip)).toBe(true);
    expect(isOutsideTrip({ startDate: "2027-01-29", endDate: "2027-01-31" }, trip)).toBe(false);
    expect(isOutsideTrip({ startDate: null, endDate: null }, trip)).toBe(false);
    expect(isOutsideTrip({ startDate: "2027-01-28", endDate: null }, null)).toBe(false);
  });
});
