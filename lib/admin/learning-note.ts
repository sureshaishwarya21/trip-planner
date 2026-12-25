import type { StaleEntry } from "@/lib/points/data";
/**
 * The monthly learning note (docs/specs/guest-planner.md, section 4), built
 * from anonymous totals only. The PM reads it on /admin or downloads it to
 * commit under docs/learned/. No prompt change it proposes ships before the
 * PM approves it.
 */

export interface SignalRow {
  tripType: string;
  signal: string;
  count: number;
}

export interface NoteInput {
  month: string; // YYYY-MM
  signals: SignalRow[];
  abandonedGuestChats: number;
  outcomes: number;
  wentAgain: { yes: number; no: number };
  fakeDoorClicks: number;
  /** Points data entries never checked or last checked over 90 days ago (lib/points/data.ts). */
  staleData?: StaleEntry[];
}

function top(rows: SignalRow[], kind: string, n = 5) {
  const totals = new Map<string, number>();
  for (const r of rows) {
    const [k, ...rest] = r.signal.split(":");
    if (k !== kind) continue;
    const label = rest.join(": ") || "(no detail)";
    totals.set(label, (totals.get(label) ?? 0) + r.count);
  }
  return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

const list = (xs: [string, number][], none: string) => (xs.length ? xs.map(([l, c]) => `- ${l}: ${c}`).join("\n") : `- ${none}`);

export function learningNote(i: NoteInput): string {
  const byType = new Map<string, number>();
  for (const r of i.signals.filter((s) => s.signal === "dates_locked")) byType.set(r.tripType, (byType.get(r.tripType) ?? 0) + r.count);
  return [
    `# Learning note, ${i.month}`,
    "",
    "Anonymous totals only: no group, person or trip IDs, and nothing anyone typed.",
    "",
    "## Top dismissed suggestions",
    list(top(i.signals, "suggestion_dismissed"), "None this month."),
    "",
    "## Top accepted suggestions",
    list(top(i.signals, "suggestion_accepted"), "None this month."),
    "",
    "## Questions organizers took out most",
    list(top(i.signals, "question_removed"), "None this month."),
    "",
    "## Trips that locked dates, by trip type",
    list([...byType].sort((a, b) => b[1] - a[1]), "None this month."),
    "",
    "## Other totals",
    `- Abandoned guest chats: ${i.abandonedGuestChats}`,
    `- New anonymous trip outcomes: ${i.outcomes}`,
    `- "Would you go again?": ${i.wentAgain.yes} yes, ${i.wentAgain.no} no`,
    `- Fake door clicks: ${i.fakeDoorClicks}`,
    "",
    "## Points data to check",
    ...(i.staleData?.length
      ? [
          `${i.staleData.length} ${i.staleData.length === 1 ? "entry" : "entries"} in lib/points/data/points.json never checked or last checked over 90 days ago. Check each against its source, then set last_checked.`,
          ...i.staleData.map((e) => `- ${e.what} (${e.lastChecked ? `last checked ${e.lastChecked}` : "never checked"}): ${e.source}${e.note ? `. ${e.note}` : ""}`),
        ]
      : ["- Every entry was checked in the last 90 days."]),
    "",
    "## Proposed prompt changes",
    "- (The engineer fills this in from the totals above. None ships before the PM approves it.)",
    "",
    "## Proposed eval cases",
    "- Real questions aren't stored (the agent never keeps what people type), so proposals come from eval misses and the totals above, written as new anonymous cases.",
    "",
  ].join("\n");
}
