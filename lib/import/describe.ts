import { formatDateRange } from "@/lib/dates";
import type { ImportFields } from "@/lib/import/fields";
import { formatMinor } from "@/lib/money";

const SOURCE: Record<string, string> = { airbnb: "Airbnb", vrbo: "Vrbo", booking: "Booking.com", resy: "Resy", opentable: "OpenTable" };
const KIND: Record<string, string> = { lodging: "Stay", car: "Car", flight: "Flight", dining: "Restaurant", activity: "Activity", other: "Booking" };
const fmtDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
export const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** One line read back to the organizer before they confirm: what, when, how many, how much. No codes. */
export function describeBooking(f: Pick<ImportFields, "kind" | "name" | "startDate" | "endDate" | "startTime" | "endTime" | "partySize" | "totalCostMinor" | "currency" | "source" | "address">): string {
  const parts = [`${KIND[f.kind] ?? "Booking"}: ${f.name ?? "unnamed"}`];
  if (f.kind === "dining" && f.startDate) parts.push(`${fmtDay.format(new Date(`${f.startDate}T00:00:00Z`))}${f.startTime ? ` at ${time12(f.startTime)}` : ""}`);
  else if (f.kind === "flight" && f.startDate) parts.push(`${fmtDay.format(new Date(`${f.startDate}T00:00:00Z`))}${f.startTime ? `, departs ${time12(f.startTime)}` : ""}${f.endTime ? `, arrives ${time12(f.endTime)}` : ""}`);
  else if (f.startDate && f.endDate) parts.push(formatDateRange(f.startDate, f.endDate));
  else if (f.startDate) parts.push(fmtDay.format(new Date(`${f.startDate}T00:00:00Z`)));
  if (f.partySize) parts.push(`party of ${f.partySize}`);
  if (f.totalCostMinor !== null && f.currency) parts.push(formatMinor(f.totalCostMinor, f.currency));
  if (f.source && SOURCE[f.source] && !(f.name ?? "").toLowerCase().includes(SOURCE[f.source].toLowerCase())) parts.push(`via ${SOURCE[f.source]}`);
  return parts.join(", ");
}
