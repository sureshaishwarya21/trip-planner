import "server-only";
import { fakeGoogleCalendar, googleCalendar, type GoogleCalendar } from "@/lib/providers/calendar/google";

export type CalendarMode = "google" | "fake" | "off";

/**
 * Google when its client ID and secret are set; the recording fake when
 * CALENDAR_FAKE=1 outside production (tests, and previews before the Google
 * project exists); otherwise off, and the page offers the iCal link and
 * manual days instead.
 */
export function calendarMode(env: Record<string, string | undefined> = process.env): CalendarMode {
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) return "google";
  if (env.CALENDAR_FAKE === "1" && env.VERCEL_ENV !== "production") return "fake";
  return "off";
}

export function google(env: Record<string, string | undefined> = process.env): GoogleCalendar | null {
  const mode = calendarMode(env);
  return mode === "google" ? googleCalendar(env) : mode === "fake" ? fakeGoogleCalendar() : null;
}
