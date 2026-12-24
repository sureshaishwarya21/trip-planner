/**
 * Award regions for the points coach. Coarse on purpose: estimates are
 * ranges by region pair, never by exact route.
 */
export type AwardRegion = "hawaii" | "us_west" | "us" | "canada" | "mexico_caribbean" | "europe" | "asia" | "other";

const SETS: Record<Exclude<AwardRegion, "other">, string[]> = {
  hawaii: ["HNL", "OGG", "KOA", "LIH", "ITO", "MKK", "LNY"],
  us_west: ["SFO", "OAK", "SJC", "LAX", "BUR", "LGB", "SNA", "ONT", "SAN", "SMF", "SEA", "PDX", "LAS", "PHX", "RNO", "SBA", "FAT", "PSP", "BOI", "GEG"],
  us: ["DEN", "SLC", "ABQ", "TUS", "BZN", "JAC", "EGE", "ASE", "ORD", "MDW", "DTW", "MSP", "STL", "MCI", "CLE", "CMH", "CVG", "IND", "MKE", "OMA", "DFW", "DAL", "IAH", "HOU", "AUS", "SAT", "ATL", "MIA", "FLL", "MCO", "TPA", "CLT", "RDU", "BNA", "MSY", "MEM", "JAX", "RSW", "SAV", "CHS", "PBI", "JFK", "EWR", "LGA", "BOS", "PHL", "DCA", "IAD", "BWI", "PIT", "BDL", "PVD", "ALB", "BUF", "SYR", "MHT", "PWM", "BTV", "ANC"],
  canada: ["YYZ", "YVR", "YUL", "YYC", "YOW", "YEG"],
  mexico_caribbean: ["MEX", "CUN", "GDL", "SJD", "PVR", "SJU", "MBJ", "NAS", "PUJ", "AUA", "STT", "BGI"],
  europe: ["LHR", "LGW", "CDG", "ORY", "AMS", "FRA", "MUC", "MAD", "BCN", "LIS", "FCO", "DUB", "ZRH", "CPH", "ARN", "BER", "VIE", "ATH", "MXP", "EDI"],
  asia: ["NRT", "HND", "ICN", "SIN", "HKG", "BKK", "DEL", "BOM", "BLR", "TPE", "KIX"],
};
const BY_CODE = new Map(Object.entries(SETS).flatMap(([r, codes]) => codes.map((c) => [c, r as AwardRegion] as const)));

export function awardRegion(airport: string): AwardRegion {
  return BY_CODE.get(airport.trim().toUpperCase()) ?? "other";
}

/** The data-file route keys that cover a trip between two airports, most specific first. */
export function routeKeys(from: string, to: string): string[] {
  const pair = (a: AwardRegion, b: AwardRegion): string[] => {
    const usLike = (r: AwardRegion) => r === "us" || r === "us_west";
    const keys: string[] = [];
    if (a === "us_west" && b === "hawaii") keys.push("us_west-hawaii");
    if (usLike(a) && b === "hawaii") keys.push("us-hawaii");
    if (usLike(a) && usLike(b)) keys.push("us-us");
    if (usLike(a) && ["canada", "mexico_caribbean", "europe", "asia"].includes(b)) keys.push(`us-${b}`);
    return keys;
  };
  const a = awardRegion(from);
  const b = awardRegion(to);
  const keys = [...pair(a, b), ...pair(b, a)];
  return [...new Set(keys)];
}
