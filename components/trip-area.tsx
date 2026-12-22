import { Card, Muted } from "@/components/ui";
import type { Actor } from "@/lib/core/actor";
import { listSuggestions } from "@/lib/core/suggestions";
import { getTripArea } from "@/lib/maps/trip-area";
import { weatherLabel } from "@/lib/weather/packing";

const fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const KIND_LABEL: Record<string, string> = { sights: "See", outdoors: "Outside", food: "Eat" };

/** Weather and places around the trip. Renders nothing until the trip has a destination. */
export async function TripAreaCard({ actor, tripId, groupId, organizer }: { actor: Actor; tripId: string; groupId: string; organizer: boolean }) {
  const area = await getTripArea(actor, tripId).catch(() => null);
  if (!area || (!area.where && area.mode !== "none")) return null;
  const ideas = area.mode === "none" ? (await listSuggestions(actor, tripId)).filter((s) => s.kind === "activity" && s.status === "accepted") : [];
  return (
    <Card label="Around the trip" className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">Around the trip</h2>
        {area.where ? <Muted>{area.where.label}</Muted> : null}
      </div>

      {area.weather ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{area.weather.kind === "forecast" ? "Forecast" : "Weather on these dates last year"}</h3>
          <ul className="grid grid-cols-3 gap-2 text-sm sm:grid-cols-4 md:grid-cols-7" aria-label="Weather by day">
            {area.weather.days.map((d) => (
              <li key={d.day} className="rounded-xl bg-surface-2 p-2 text-center" aria-label={`${fmtDay.format(new Date(`${d.day}T00:00:00Z`))}: ${weatherLabel(d.code)}, high ${d.high}°, low ${d.low}°`}>
                <p className="text-xs text-muted">{fmtDay.format(new Date(`${d.day}T00:00:00Z`)).split(",")[0]}</p>
                <p className="font-semibold">
                  {d.high}° / {d.low}°{area.weather!.unit}
                </p>
                <p className="text-xs">{weatherLabel(d.code)}</p>
              </li>
            ))}
          </ul>
          {area.packing.length ? (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
              {area.packing.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted">
            Weather by <a className="underline underline-offset-2" href="https://open-meteo.com/">Open-Meteo</a>
          </p>
        </div>
      ) : null}

      {area.places.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Nearby</h3>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {area.places.map((p) => (
              <li key={`${p.category}-${p.name}-${p.lat}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="mr-2 text-xs font-semibold uppercase tracking-wide text-accent-text">{KIND_LABEL[p.category] ?? p.category}</span>
                  <span className="font-medium">{p.name}</span>
                  {p.drive ? <span className="text-muted"> · {p.drive.minutes} min drive</span> : null}
                </span>
                <span className="flex gap-3 text-xs">
                  <a className="text-primary underline underline-offset-4" href={p.appleUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.name} in Apple Maps`}>
                    Apple Maps
                  </a>
                  <a className="text-primary underline underline-offset-4" href={p.googleUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.name} in Google Maps`}>
                    Google Maps
                  </a>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">
            {area.credit.map((c, i) => (
              <span key={c.href}>
                {i ? " · " : ""}
                <a className="underline underline-offset-2" href={c.href}>
                  {c.text}
                </a>
              </span>
            ))}
          </p>
        </div>
      ) : null}

      {area.mode === "none" ? (
        ideas.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {ideas.map((s) => (
              <li key={s.id}>
                <span className="font-medium">{s.title}</span> <span className="text-muted">{s.reason}</span>
              </li>
            ))}
          </ul>
        ) : organizer ? (
          <Muted>
            Map lookups are off. Get activity ideas from <a className="text-primary underline underline-offset-4" href={`/dashboard/${groupId}/dates`}>Suggestions</a> instead.
          </Muted>
        ) : null
      ) : null}
      {area.limited ? <Muted>Map lookups are paused for today. They come back tomorrow.</Muted> : null}
    </Card>
  );
}
