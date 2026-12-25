import { z } from "zod";
import raw from "@/lib/points/data/points.json";

/**
 * The points data file (lib/points/data/points.json): transfer partners,
 * ratios, card-to-program mappings, award estimates and sweet spots. Every
 * entry names its public source and when it was last checked there.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const checked = { source: z.string().url(), last_checked: day.nullable(), check_note: z.string().optional() };
const range = z.tuple([z.number().int().positive(), z.number().int().positive()]).refine(([a, b]) => a <= b);

const schema = z.object({
  version: z.number().int(),
  updated: day,
  currencies: z.array(z.object({
    id: z.string(),
    name: z.string(),
    cards: z.array(z.string()),
    transfer_cards: z.array(z.string()),
    card_note: z.string().optional(),
    partners: z.array(z.object({ program: z.string(), ratio: z.tuple([z.number().positive(), z.number().positive()]) })),
    value_cents: z.number().positive(),
    ...checked,
  })),
  cobrand_cards: z.array(z.object({ card: z.string(), program: z.string() })),
  programs: z.array(z.object({
    name: z.string(),
    kind: z.enum(["airline", "hotel"]),
    chain: z.string().optional(),
    value_cents: z.number().positive(),
    fare_based: z.boolean().optional(),
    award_search: z.string().url(),
    note: z.string().optional(),
    ...checked,
  })),
  values_source: z.string(),
  flight_awards: z.array(z.object({ program: z.string(), route: z.string(), one_way: range, taxes_usd: z.number().optional(), ...checked })),
  award_taxes_usd: z.record(z.string(), z.number()),
  sweet_spots: z.array(z.object({
    id: z.string(),
    program: z.string(),
    routes: z.array(z.string()).optional(),
    chains: z.array(z.string()).optional(),
    text: z.string(),
    one_way: range.optional(),
    per_night: range.optional(),
    ...checked,
  })),
  award_tools: z.array(z.object({ name: z.string(), url: z.string().url(), note: z.string() })),
});

export type PointsData = z.infer<typeof schema>;
export const POINTS: PointsData = schema.parse(raw);

/** Entries never checked, or last checked more than 90 days before `today`, for the monthly note. */
export type StaleEntry = { what: string; source: string; lastChecked: string | null; note?: string };
export function staleEntries(today: string, data: PointsData = POINTS, maxDays = 90): StaleEntry[] {
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - maxDays * 86_400_000).toISOString().slice(0, 10);
  const all = [
    ...data.currencies.map((c) => ({ what: `${c.name}: transfer partners and ratios`, source: c.source, lastChecked: c.last_checked, note: c.check_note })),
    ...data.programs.map((p) => ({ what: `${p.name}: program and award search`, source: p.source, lastChecked: p.last_checked, note: p.check_note })),
    ...data.flight_awards.map((f) => ({ what: `${f.program}: ${f.route.replace("-", " to ")} award estimate`, source: f.source, lastChecked: f.last_checked, note: f.check_note })),
    ...data.sweet_spots.map((s) => ({ what: `Sweet spot: ${s.text}`, source: s.source, lastChecked: s.last_checked, note: s.check_note })),
  ];
  return all.filter((e) => e.lastChecked === null || e.lastChecked < cutoff);
}
