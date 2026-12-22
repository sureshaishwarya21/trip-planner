"use client";

import { useState } from "react";
import { outingLinks, type Place } from "@/lib/links/outings";

const fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const linkClass = "rounded-full border border-line px-4 py-2 text-sm font-medium hover:bg-surface-2";

export function OutingsPicker({ days, near, stay, partySize, partyIsIn }: { days: string[]; near: string; stay: (Place & { name: string | null }) | null; partySize: number; partyIsIn: boolean }) {
  const [day, setDay] = useState(days[Math.min(1, days.length - 1)]);
  const [party, setParty] = useState(partySize);
  const links = outingLinks({ stay, near, date: day, partySize: party });
  return (
    <div className="flex flex-col gap-4">
      {stay ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Ride to {stay.name ?? "the stay"}</h3>
          <p className="text-xs text-muted">{stay.address}</p>
          <div className="flex flex-wrap gap-2">
            <a className={linkClass} href={links.uber!} target="_blank" rel="noreferrer">Uber to the stay</a>
            {links.lyft ? <a className={linkClass} href={links.lyft} target="_blank" rel="noreferrer">Lyft to the stay</a> : null}
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Find a table</h3>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">Day</span>
            <select value={day} onChange={(e) => setDay(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2">
              {days.map((d) => <option key={d} value={d}>{fmtDay.format(new Date(`${d}T00:00:00Z`))}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">Party size</span>
            <input type="number" min={1} max={100} value={party} onChange={(e) => setParty(Math.max(1, Number(e.target.value) || 1))} className="w-20 rounded-xl border border-line bg-surface px-3 py-2" />
          </label>
        </div>
        <p className="text-xs text-muted">{partyIsIn ? `${partySize} ${partySize === 1 ? "person is" : "people are"} in.` : "Nobody has said they're in yet, so this counts everyone."}{links.bigGroup ? " Most restaurants book 20 online at most; call ahead for more." : ""}</p>
        <div className="flex flex-wrap gap-2">
          <a className={linkClass} href={links.openTable} target="_blank" rel="noreferrer">Search OpenTable</a>
          <a className={linkClass} href={links.resy} target="_blank" rel="noreferrer">Search Resy</a>
        </div>
      </div>
    </div>
  );
}
