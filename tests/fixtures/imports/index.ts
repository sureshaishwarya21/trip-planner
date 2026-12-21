/**
 * Pasted bookings and what a correct extraction returns for each. Shared by
 * the unit tests (mocked Anthropic API) and the Playwright mock server.
 */
export const FIXTURES = {
  airbnb: {
    text: `Otter Lodge - Entire cabin in Lake Harmony, Pennsylvania
Hosted by Dana · 6 bedrooms · 11 beds · 4.5 baths · 16 guests maximum
Check-in: Fri, Jan 29, 2027 after 4:00 PM
Checkout: Sun, Jan 31, 2027 before 11:00 AM
Reservation code: HMXJ4Q9T2A
$1,850 x 2 nights   $3,700.00
Cleaning fee        $325.00
Airbnb service fee  $175.00
Total (USD)         $4,200.00
Paid with Visa •••• 4242
Free parking for 6 cars. Hot tub closed after 10pm.`,
    model: {
      kind: "lodging",
      trip_name: "Lake Harmony cabin weekend",
      name: "Otter Lodge",
      address: "Lake Harmony, Pennsylvania",
      start_date: "2027-01-29",
      end_date: "2027-01-31",
      total_amount: "4200.00",
      currency: "USD",
      bedrooms: 6,
      beds: 11,
      max_guests: 16,
      check_in_time: "16:00",
      check_out_time: "11:00",
      confirmation_code: "HMXJ4Q9T2A",
      notes: "Free parking for 6 cars. Hot tub closed after 10pm.",
    },
  },
  hotel: {
    text: `Subject: Your reservation is confirmed - Hotel Granvia Kyoto
Dear Guest, thank you for booking with us.
Confirmation number: 58213377
Arrival: 12 March 2027 (from 15:00)   Departure: 15 March 2027 (until 11:00)
Room: Superior Twin, 2 adults
Total charge: JPY 96,600 (tax included)
Address: JR Kyoto Station Central Exit, 901 Higashi-shiokoji-cho, Kyoto
Card on file: Mastercard 5555 4444 3333 1111`,
    model: {
      kind: "lodging",
      trip_name: null,
      name: "Hotel Granvia Kyoto",
      address: "JR Kyoto Station Central Exit, 901 Higashi-shiokoji-cho, Kyoto",
      start_date: "2027-03-12",
      end_date: "2027-03-15",
      total_amount: "96600",
      currency: "JPY",
      bedrooms: null,
      beds: 2,
      max_guests: 2,
      check_in_time: "15:00",
      check_out_time: "11:00",
      confirmation_code: "58213377",
      notes: "Card on file 5555444433331111",
    },
  },
  note: {
    text: "Poconos, Jan 29 to 31, Otter Lodge, $4,200 total",
    model: {
      kind: "lodging",
      trip_name: "Poconos",
      name: "Otter Lodge",
      address: "Poconos",
      start_date: "2027-01-29",
      end_date: "2027-01-31",
      total_amount: "4200",
      currency: "USD",
      bedrooms: null,
      beds: null,
      max_guests: null,
      check_in_time: null,
      check_out_time: null,
      confirmation_code: null,
      notes: null,
    },
  },
  car: {
    text: "Hertz car rental, pick up Jan 28 at ABE, return Feb 1. Confirmation K7781203. Total $389.40",
    model: {
      kind: "car",
      trip_name: null,
      name: "Hertz",
      address: "ABE",
      start_date: "2027-01-28",
      end_date: "2027-02-01",
      total_amount: "389.40",
      currency: "USD",
      bedrooms: null,
      beds: null,
      max_guests: null,
      check_in_time: null,
      check_out_time: null,
      confirmation_code: "K7781203",
      notes: null,
    },
  },
} as const;

/** A Messages API response body whose text is the given JSON. */
export function messageResponse(output: unknown, stopReason = "end_turn") {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [{ type: "text", text: JSON.stringify(output) }],
    stop_reason: stopReason,
    stop_sequence: null,
    stop_details: null,
    usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}

/** Picks the fixture whose text appears in a request body. */
export function fixtureFor(body: string) {
  return Object.values(FIXTURES).find((f) => body.includes(JSON.stringify(f.text).slice(1, 40)));
}
