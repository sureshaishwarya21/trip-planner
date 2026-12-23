/**
 * Coarse origin regions for the trip knowledge base: a home airport maps to
 * a broad region, never anything finer. Unknown airports are "Elsewhere".
 */
const REGIONS: Record<string, string[]> = {
  "US West": ["SFO", "OAK", "SJC", "LAX", "BUR", "LGB", "SNA", "ONT", "SAN", "SMF", "SEA", "PDX", "LAS", "PHX", "HNL", "OGG", "KOA", "LIH", "ANC", "RNO", "SBA", "FAT"],
  "US Mountain": ["DEN", "SLC", "BOI", "ABQ", "TUS", "BZN", "JAC", "COS", "EGE", "ASE", "HDN"],
  "US Midwest": ["ORD", "MDW", "DTW", "MSP", "STL", "MCI", "CLE", "CMH", "CVG", "IND", "MKE", "OMA", "DSM"],
  "US South": ["DFW", "DAL", "IAH", "HOU", "AUS", "SAT", "ATL", "MIA", "FLL", "MCO", "TPA", "CLT", "RDU", "BNA", "MSY", "MEM", "JAX", "RSW", "SAV", "CHS", "PBI"],
  "US Northeast": ["JFK", "EWR", "LGA", "BOS", "PHL", "DCA", "IAD", "BWI", "PIT", "BDL", "PVD", "ALB", "BUF", "SYR", "MHT", "PWM", "BTV"],
  Canada: ["YYZ", "YVR", "YUL", "YYC", "YOW", "YEG"],
  Mexico: ["MEX", "CUN", "GDL", "SJD", "PVR"],
  Europe: ["LHR", "LGW", "CDG", "ORY", "AMS", "FRA", "MUC", "MAD", "BCN", "LIS", "FCO", "DUB", "ZRH", "CPH", "ARN", "BER", "VIE"],
  Asia: ["NRT", "HND", "ICN", "SIN", "HKG", "BKK", "DEL", "BOM", "BLR", "TPE", "PVG", "PEK"],
};
const BY_CODE = new Map(Object.entries(REGIONS).flatMap(([region, codes]) => codes.map((c) => [c, region] as const)));

export function regionOf(airport: string): string {
  return BY_CODE.get(airport.trim().toUpperCase()) ?? "Elsewhere";
}

export function regionsOf(airports: string[]): string[] {
  return [...new Set(airports.map(regionOf))].sort();
}

export const LODGING_TYPES = ["cabin", "house", "hotel", "resort", "condo", "hostel", "camping", "other"] as const;

/** A trip's lodging, as one coarse type: never the words someone typed. */
export function lodgingTypeOf(text: string | null | undefined): (typeof LODGING_TYPES)[number] | null {
  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return null;
  if (/cabin|chalet|lodge/.test(t)) return "cabin";
  if (/resort|all.inclusive/.test(t)) return "resort";
  if (/hotel|inn\b|motel/.test(t)) return "hotel";
  if (/condo|apartment|flat/.test(t)) return "condo";
  if (/hostel/.test(t)) return "hostel";
  if (/camp|tent|glamp|rv\b/.test(t)) return "camping";
  if (/house|home|villa|airbnb|vrbo|rental/.test(t)) return "house";
  return "other";
}
