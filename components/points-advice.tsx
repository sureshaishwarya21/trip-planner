import { adviceLines, type Advice } from "@/lib/points/coach";
import { awardLinks } from "@/lib/links/awards";
import { formatMinor } from "@/lib/money";

/** One person's own points-or-cash advice. Shown only to that person; never a balance. */
export function PointsAdvice({ advice, profileHref }: { advice: Advice | null; profileHref: string }) {
  if (!advice || advice.choice === "none") {
    return (
      <p className="text-sm text-muted">
        Have airline, hotel or card points? <a href={profileHref} className="font-medium text-primary underline underline-offset-4">Add your cards and programs</a> (only you see them) and we&apos;ll say whether points or cash is better.
      </p>
    );
  }
  const lines = adviceLines(advice, { money: (m) => formatMinor(m, "USD") });
  const programs = advice.best ? [advice.best.program] : [];
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm" aria-label="Points or cash">
      <p className="font-medium">Points or cash</p>
      {lines.map((l) => <p key={l}>{l}</p>)}
      {advice.sweetSpots.length ? (
        <p className="text-muted">Worth a look: {advice.sweetSpots.map((s) => (s.estimate ? `${s.text}, ${s.estimate}` : s.text)).join("; ")}.</p>
      ) : null}
      {advice.notes.map((n) => <p key={n} className="text-muted">{n}</p>)}
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {awardLinks(programs).map((l) => (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">{l.label}</a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">All points prices and values are estimates. Check the award price on the airline&apos;s site before you move points; transfers usually can&apos;t be undone.</p>
    </div>
  );
}
