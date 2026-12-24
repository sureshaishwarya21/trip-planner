import { POINTS, type PointsData } from "@/lib/points/data";

/**
 * Award search links (docs/specs/points-coach.md). Quorum only links out:
 * to the airline's or hotel's own award search, and to award search tools
 * people use themselves. Nothing is fetched or scraped. Links open each
 * site's search page; prefilling a route and dates waits until each site's
 * link format is checked (none is yet).
 */
export interface AwardLink {
  label: string;
  url: string;
}

export function awardLinks(programs: string[], data: PointsData = POINTS): AwardLink[] {
  const own = [...new Set(programs)]
    .map((name) => data.programs.find((p) => p.name === name))
    .filter((p): p is PointsData["programs"][number] => !!p)
    .map((p) => ({ label: `${p.name} award search`, url: p.award_search }));
  const tools = data.award_tools.map((t) => ({ label: `Search awards on ${t.name}`, url: t.url }));
  return [...own, ...tools];
}
