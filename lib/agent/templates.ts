import { APP_NAME, type GroupMode, PRIVATE_DETAILS_LINE } from "@/lib/config";
import { formatDateRange } from "@/lib/dates";

/**
 * Fixed messages the model never writes: the group intro and the opening of
 * a friend's private setup. Setup happens by text (PM design boards, Dec 22);
 * both carry the private-details line.
 */
/** Thrown when a message would need the organizer's name and their profile has none. Never send "Someone" or "Your organizer" instead. */
export class MissingOrganizerName extends Error {
  constructor() {
    super("The organizer's name isn't set");
  }
}

export function introMessage(o: { organizerName: string; tripName: string; link: string; mode: GroupMode }): string {
  if (o.mode === "group") {
    if (!o.organizerName.trim()) throw new MissingOrganizerName();
    return `Hi all, I'm ${APP_NAME}. ${o.organizerName} asked me to help plan ${o.tripName}. Text me privately to set yourself up, about 2 minutes, all by text:\n${o.link}\n${PRIVATE_DETAILS_LINE} Reply STOP and I'll stop texting you.`;
  }
  // Posted by the organizer, so it's in their voice (QA ux 8).
  return `I'm using ${APP_NAME} to organize ${o.tripName}. Text it to set yourself up, about 2 minutes, all by text:\n${o.link}\n${PRIVATE_DETAILS_LINE} Text STOP to ${APP_NAME} anytime to stop its texts.`;
}

export function setupOpening(o: { firstName: string | null; tripName: string }): string {
  const hi = o.firstName ? `Hi ${o.firstName}!` : "Hi!";
  return `${hi} I'm ${APP_NAME}, helping with ${o.tripName}. I'll ask a few quick questions right here, about 2 minutes, and save each answer as you go. ${PRIVATE_DETAILS_LINE}`;
}

/**
 * The two consent texts (docs/specs/consent-model.md), approved word for word
 * by the PM. Wave 5 sends them, behind its flag; nothing calls them yet.
 */
export type ConsentVars = {
  firstName: string | null;
  organizer: string;
  tripName: string;
  startDate: string | null;
  endDate: string | null;
  /** When the text is sent; the year is left off dates in the same year. */
  now: Date;
};

const firstWord = (s: string | null) => (s ?? "").trim().split(/\s+/)[0] || null;
/** "the {trip_name}" in the intro: a name that already starts with "the" isn't doubled. */
const bareTripName = (name: string) => name.trim().replace(/^the\s+/i, "");

export function consentDates(start: string | null, end: string | null, now: Date): string | null {
  if (!start || !end) return null;
  const range = formatDateRange(start, end);
  return start.slice(0, 4) === end.slice(0, 4) && Number(start.slice(0, 4)) === now.getUTCFullYear() ? range.replace(/, \d{4}$/, "") : range;
}

/** The organizer's first name for a consent text; there's no fallback wording. */
function organizerFirst(v: ConsentVars): string {
  const o = firstWord(v.organizer);
  if (!o) throw new MissingOrganizerName();
  return o;
}

export function consentIntro(v: ConsentVars): string {
  const organizer = organizerFirst(v);
  const first = firstWord(v.firstName);
  const dates = consentDates(v.startDate, v.endDate, v.now);
  return `Hi${first ? ` ${first}` : ""}, it's ${APP_NAME}. ${organizer} added you to the ${bareTripName(v.tripName)}${dates ? ` (${dates})` : ""} and asked me to help plan it. Reply YES if you're in and I'll ask a few quick questions right here. Reply STOP and I won't text you again.`;
}

export function consentNudge(v: ConsentVars): string {
  const organizer = organizerFirst(v);
  const first = firstWord(v.firstName);
  const dates = consentDates(v.startDate, v.endDate, v.now);
  return `Hi${first ? ` ${first}` : ""}, ${organizer}'s ${bareTripName(v.tripName)} is ${dates ?? "coming up"}. Reply YES if you're in, MAYBE, or NO if you can't make it. Reply STOP and I won't text you again.`;
}
