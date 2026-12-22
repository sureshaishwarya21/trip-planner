import { AGENT_DAILY_REPLIES_PER_PERSON, appPauseMicroUsd } from "@/lib/config";

/**
 * What an organizer's trips may use. The one place limits are decided, so
 * paid plans can be added here later without touching the agent (PM, Dec 22:
 * no paywall for now; limits are cost protection only). Everyone gets the
 * same today.
 */
export interface Limits {
  /** Chat replies per person per UTC day. */
  repliesPerPersonPerDay: number;
  /** The whole app's monthly model spend at which chat pauses, in microdollars. */
  appPauseMicroUsd: number;
}

// The organizer is unused until there are plans; it's in the signature so callers already pass it.
export function limitsFor(_organizerId: string | null, now = new Date()): Limits {
  return { repliesPerPersonPerDay: AGENT_DAILY_REPLIES_PER_PERSON, appPauseMicroUsd: appPauseMicroUsd(now) };
}
