import { z } from "zod";
import { toMinor } from "@/lib/money";
import { containsIdNumber } from "@/lib/profile/fields";

export const BOOKING_KINDS = ["lodging", "car", "flight", "dining", "activity", "other"] as const;
export const BOOKING_SOURCES = ["airbnb", "vrbo", "booking", "hotel", "airline", "resy", "opentable", "other"] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];
export type BookingKind = (typeof BOOKING_KINDS)[number];

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * What the model returns. Every field is nullable: the prompt asks for null
 * instead of a guess. The amount comes back as a decimal string with its
 * currency; tested code converts it to minor units.
 */
export const ExtractionSchema = z.object({
  kind: z.enum(BOOKING_KINDS),
  trip_name: z.string().nullable(),
  name: z.string().nullable(),
  address: z.string().nullable(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  total_amount: z.string().nullable(),
  currency: z.string().nullable(),
  bedrooms: z.number().int().nullable(),
  beds: z.number().int().nullable(),
  max_guests: z.number().int().nullable(),
  check_in_time: z.string().nullable(),
  check_out_time: z.string().nullable(),
  confirmation_code: z.string().nullable(),
  notes: z.string().nullable(),
  source: z.enum(BOOKING_SOURCES).nullable(),
  party_size: z.number().int().nullable(),
  start_time: z.string().nullable(),
  end_time: z.string().nullable(),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

/** The review form's fields, as the organizer confirms them. */
export interface ImportFields {
  kind: BookingKind;
  tripName: string | null;
  name: string | null;
  address: string | null;
  startDate: string | null;
  endDate: string | null;
  totalCostMinor: number | null;
  currency: string | null;
  bedrooms: number | null;
  beds: number | null;
  maxGuests: number | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  confirmationCode: string | null;
  notes: string | null;
  source: BookingSource | null;
  /** Guests at a restaurant reservation. */
  partySize: number | null;
  /** Reservation time (dining) or departure time (flights), local HH:MM. */
  startTime: string | null;
  /** Arrival time (flights), local HH:MM. */
  endTime: string | null;
}

export const EMPTY_FIELDS: ImportFields = {
  kind: "lodging",
  tripName: null,
  name: null,
  address: null,
  startDate: null,
  endDate: null,
  totalCostMinor: null,
  currency: null,
  bedrooms: null,
  beds: null,
  maxGuests: null,
  checkInTime: null,
  checkOutTime: null,
  confirmationCode: null,
  notes: null,
  source: null,
  partySize: null,
  startTime: null,
  endTime: null,
};

const clean = (v: string | null | undefined, max: number): string | null => {
  const t = (v ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};
const validDate = (v: string | null): string | null => {
  if (!v || !isoDate.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
};
const count = (v: number | null, max: number): number | null => (v !== null && v >= 0 && v <= max ? v : null);

/**
 * Turns the model's answer into form fields, dropping anything malformed
 * rather than passing it on. Notes never keep ID or card numbers.
 */
export function normalizeExtraction(x: Extraction): ImportFields {
  const currency = x.currency && /^[A-Za-z]{3}$/.test(x.currency.trim()) ? x.currency.trim().toUpperCase() : null;
  let totalCostMinor: number | null = null;
  if (x.total_amount && currency) {
    try {
      totalCostMinor = toMinor(x.total_amount.replace(/[^\d.,-]/g, ""), currency);
      if (totalCostMinor < 0) totalCostMinor = null;
    } catch {
      totalCostMinor = null;
    }
  }
  let startDate = validDate(x.start_date);
  let endDate = validDate(x.end_date);
  if (startDate && endDate && endDate < startDate) [startDate, endDate] = [null, null];

  const code = clean(x.confirmation_code, 64);
  const notes = clean(x.notes, 1000);
  return {
    kind: x.kind,
    tripName: clean(x.trip_name, 120),
    name: clean(x.name, 200),
    address: clean(x.address, 300),
    startDate,
    endDate,
    totalCostMinor,
    currency: totalCostMinor === null ? null : currency,
    bedrooms: count(x.bedrooms, 100),
    beds: count(x.beds, 200),
    maxGuests: count(x.max_guests, 500),
    checkInTime: x.check_in_time && hhmm.test(x.check_in_time) ? x.check_in_time : null,
    checkOutTime: x.check_out_time && hhmm.test(x.check_out_time) ? x.check_out_time : null,
    // A code with a long digit run is more likely a card or account number.
    confirmationCode: code && !/\d{12,}/.test(code.replace(/[\s-]/g, "")) ? code : null,
    notes: notes && !containsIdNumber(notes) ? notes : null,
    source: x.source ?? null,
    partySize: count(x.party_size, 100) || null,
    startTime: x.start_time && hhmm.test(x.start_time) ? x.start_time : null,
    endTime: x.end_time && hhmm.test(x.end_time) ? x.end_time : null,
  };
}

/** What the organizer submits from the review form. */
export const ConfirmSchema = z
  .object({
    kind: z.enum(BOOKING_KINDS),
    tripName: z.string().trim().max(120).nullable(),
    name: z.string().trim().max(200).nullable(),
    address: z.string().trim().max(300).nullable(),
    startDate: z.string().regex(isoDate, "Use a full date.").nullable(),
    endDate: z.string().regex(isoDate, "Use a full date.").nullable(),
    totalCostMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
    bedrooms: z.number().int().min(0).max(100).nullable(),
    beds: z.number().int().min(0).max(200).nullable(),
    maxGuests: z.number().int().min(0).max(500).nullable(),
    checkInTime: z.string().regex(hhmm).nullable(),
    checkOutTime: z.string().regex(hhmm).nullable(),
    confirmationCode: z.string().trim().max(64).nullable(),
    notes: z
      .string()
      .trim()
      .max(1000)
      .refine((n) => !containsIdNumber(n), "Leave out ID, card, and account numbers.")
      .nullable(),
    source: z.enum(BOOKING_SOURCES).nullable().default(null),
    partySize: z.number().int().min(1).max(100).nullable().default(null),
    startTime: z.string().regex(hhmm).nullable().default(null),
    endTime: z.string().regex(hhmm).nullable().default(null),
  })
  .refine((f) => !f.startDate || !f.endDate || f.endDate >= f.startDate, {
    message: "The end date is before the start date.",
    path: ["endDate"],
  })
  .refine((f) => f.totalCostMinor === null || f.currency !== null, {
    message: "Pick a currency for the cost.",
    path: ["currency"],
  });

/** True when a booking's dates fall outside the trip's (the form warns but still saves). */
export function isOutsideTrip(
  booking: { startDate: string | null; endDate: string | null },
  trip: { start_date: string | null; end_date: string | null } | null,
): boolean {
  if (!trip?.start_date || !trip.end_date) return false;
  return (
    (booking.startDate !== null && (booking.startDate < trip.start_date || booking.startDate > trip.end_date)) ||
    (booking.endDate !== null && (booking.endDate > trip.end_date || booking.endDate < trip.start_date))
  );
}

export const MAX_PASTE_CHARS = 20_000;
