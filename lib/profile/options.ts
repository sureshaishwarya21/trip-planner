import { COUNTRY_NAMES } from "@/lib/profile/countries";
/** Choice lists for the profile form. Edit here; the database stores the labels. */

export const ACTIVITIES = [
  "Hiking",
  "Beach",
  "Water sports",
  "Snow tubing and sledding",
  "Breweries and wineries",
  "Food and restaurants",
  "Nightlife",
  "Live music",
  "Museums and culture",
  "Sightseeing tours",
  "Shopping",
  "Spa and wellness",
  "Biking",
  "Fishing",
  "Golf",
  "Theme parks",
  "Photography",
  "Board and card games",
] as const;

export const DIETARY = [
  "Vegetarian",
  "Vegan",
  "Pescatarian",
  "Gluten-free",
  "Dairy-free",
  "Nut allergy",
  "Shellfish allergy",
  "Halal",
  "Kosher",
  "No pork",
  "No beef",
  "No alcohol",
] as const;

export const CARDS = [
  "Amex Platinum",
  "Amex Gold",
  "Amex Green",
  "Chase Sapphire Reserve",
  "Chase Sapphire Preferred",
  "Chase Freedom Unlimited",
  "Chase Freedom Flex",
  "Chase Ink Business Preferred",
  "Capital One Venture X",
  "Capital One Venture",
  "Capital One Savor",
  "Citi Strata Premier",
  "Citi Double Cash",
  "Bilt Mastercard",
  "Wells Fargo Autograph",
  "Bank of America Premium Rewards",
  "Apple Card",
  "Delta SkyMiles Gold",
  "Delta SkyMiles Platinum",
  "Delta SkyMiles Reserve",
  "United Explorer",
  "United Quest",
  "Southwest Rapid Rewards Plus",
  "Southwest Rapid Rewards Priority",
  "Alaska Airlines Visa",
  "JetBlue Plus",
  "Marriott Bonvoy Boundless",
  "Marriott Bonvoy Brilliant",
  "Hilton Honors Surpass",
  "Hilton Honors Aspire",
  "World of Hyatt",
  "IHG One Rewards Premier",
] as const;

export const LOYALTY_PROGRAMS = [
  "Alaska Mileage Plan",
  "American AAdvantage",
  "Delta SkyMiles",
  "JetBlue TrueBlue",
  "Southwest Rapid Rewards",
  "United MileagePlus",
  "Air Canada Aeroplan",
  "British Airways Executive Club",
  "Flying Blue",
  "Marriott Bonvoy",
  "Hilton Honors",
  "World of Hyatt",
  "IHG One Rewards",
  "Wyndham Rewards",
  "Choice Privileges",
  "Amex Membership Rewards",
  "Chase Ultimate Rewards",
  "Capital One Miles",
  "Citi ThankYou",
  "Bilt Rewards",
] as const;

export const SKI_OPTIONS = [
  { value: "none", label: "Neither" },
  { value: "ski", label: "Ski" },
  { value: "snowboard", label: "Snowboard" },
  { value: "both", label: "Both" },
] as const;

/** How someone likes to sleep; labels match the trip question template "rooming" (lib/trip/questions.ts). */
export const ROOMING_OPTIONS = [
  { value: "share", label: "Happy to share a room" },
  { value: "own", label: "Own room if possible" },
  { value: "partner", label: "Room with my partner" },
  { value: "couch", label: "Couch or bunk is fine" },
] as const;
export type RoomingPref = (typeof ROOMING_OPTIONS)[number]["value"];

export function roomingKey(label: string | undefined | null): RoomingPref | null {
  const l = (label ?? "").trim().toLowerCase();
  return ROOMING_OPTIONS.find((o) => o.label.toLowerCase() === l)?.value ?? null;
}
export function roomingLabel(key: string | null | undefined): string | null {
  return ROOMING_OPTIONS.find((o) => o.value === key)?.label ?? null;
}

export const PACE_OPTIONS = [
  { value: "chill", label: "Chill" },
  { value: "balanced", label: "Balanced" },
  { value: "packed", label: "Packed" },
] as const;

export const BUDGET_OPTIONS = [
  { value: "low", label: "Keep it cheap" },
  { value: "medium", label: "Middle of the road" },
  { value: "high", label: "Happy to splurge" },
] as const;

/** Major airports for autocomplete. Any valid 3-letter code is accepted. */
export const AIRPORTS: ReadonlyArray<readonly [string, string]> = [
  ["ATL", "Atlanta"], ["AUS", "Austin"], ["BNA", "Nashville"], ["BOS", "Boston"], ["BUF", "Buffalo"],
  ["BUR", "Burbank"], ["BWI", "Baltimore"], ["CLE", "Cleveland"], ["CLT", "Charlotte"], ["CMH", "Columbus"],
  ["CVG", "Cincinnati"], ["DAL", "Dallas Love Field"], ["DCA", "Washington Reagan"], ["DEN", "Denver"],
  ["DFW", "Dallas/Fort Worth"], ["DTW", "Detroit"], ["EWR", "Newark"], ["FLL", "Fort Lauderdale"],
  ["HNL", "Honolulu"], ["HOU", "Houston Hobby"], ["IAD", "Washington Dulles"], ["IAH", "Houston"],
  ["IND", "Indianapolis"], ["JAX", "Jacksonville"], ["JFK", "New York JFK"], ["LAS", "Las Vegas"],
  ["LAX", "Los Angeles"], ["LGA", "New York LaGuardia"], ["LGB", "Long Beach"], ["MCI", "Kansas City"],
  ["MCO", "Orlando"], ["MDW", "Chicago Midway"], ["MIA", "Miami"], ["MKE", "Milwaukee"],
  ["MSP", "Minneapolis"], ["MSY", "New Orleans"], ["OAK", "Oakland"], ["OGG", "Maui"], ["ONT", "Ontario CA"],
  ["ORD", "Chicago O'Hare"], ["PBI", "West Palm Beach"], ["PDX", "Portland OR"], ["PHL", "Philadelphia"],
  ["PHX", "Phoenix"], ["PIT", "Pittsburgh"], ["RDU", "Raleigh-Durham"], ["RNO", "Reno"], ["RSW", "Fort Myers"],
  ["SAN", "San Diego"], ["SAT", "San Antonio"], ["SEA", "Seattle"], ["SFO", "San Francisco"],
  ["SJC", "San Jose"], ["SLC", "Salt Lake City"], ["SMF", "Sacramento"], ["SNA", "Orange County"],
  ["STL", "St. Louis"], ["TPA", "Tampa"], ["ANC", "Anchorage"], ["ABQ", "Albuquerque"], ["BOI", "Boise"],
  ["BZN", "Bozeman"], ["EGE", "Vail/Eagle"], ["ASE", "Aspen"], ["JAC", "Jackson Hole"], ["HDN", "Steamboat"],
  ["MTJ", "Montrose/Telluride"], ["GEG", "Spokane"], ["YVR", "Vancouver"], ["YYZ", "Toronto"],
  ["YUL", "Montreal"], ["YYC", "Calgary"], ["MEX", "Mexico City"], ["CUN", "Cancun"], ["SJD", "Los Cabos"],
  ["LHR", "London Heathrow"], ["LGW", "London Gatwick"], ["CDG", "Paris"], ["AMS", "Amsterdam"],
  ["FRA", "Frankfurt"], ["MUC", "Munich"], ["ZRH", "Zurich"], ["MAD", "Madrid"], ["BCN", "Barcelona"],
  ["FCO", "Rome"], ["DUB", "Dublin"], ["LIS", "Lisbon"], ["IST", "Istanbul"], ["DXB", "Dubai"],
  ["DOH", "Doha"], ["DEL", "Delhi"], ["BOM", "Mumbai"], ["BLR", "Bengaluru"], ["MAA", "Chennai"],
  ["HYD", "Hyderabad"], ["SIN", "Singapore"], ["HKG", "Hong Kong"], ["NRT", "Tokyo Narita"],
  ["HND", "Tokyo Haneda"], ["ICN", "Seoul"], ["TPE", "Taipei"], ["PVG", "Shanghai"], ["PEK", "Beijing"],
  ["BKK", "Bangkok"], ["MNL", "Manila"], ["SYD", "Sydney"], ["MEL", "Melbourne"], ["AKL", "Auckland"],
  ["GRU", "Sao Paulo"], ["EZE", "Buenos Aires"], ["BOG", "Bogota"], ["LIM", "Lima"], ["SCL", "Santiago"],
  ["JNB", "Johannesburg"], ["CPT", "Cape Town"], ["NBO", "Nairobi"], ["CAI", "Cairo"], ["TLV", "Tel Aviv"],
];

/** ISO 3166-1 alpha-2 codes; names are in countries.ts. */
export const COUNTRY_CODES = (
  "AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK " +
  "FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS " +
  "IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK " +
  "ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL " +
  "PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD " +
  "TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
).split(" ");

export function countryName(code: string): string {
  return COUNTRY_NAMES.find(([c]) => c === code)?.[1] ?? code;
}

export const COUNTRIES = COUNTRY_NAMES.map(([code, name]) => ({ code, name }));
