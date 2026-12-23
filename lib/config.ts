/**
 * App-wide constants. Change the product name or a Claude model here and
 * nowhere else.
 */

/** Product name shown in the UI, page titles, and bot messages. */
export const APP_NAME = "Quorum";

/** Booking extraction from pasted confirmations. */
export const IMPORT_MODEL = "claude-opus-5-5";
export const IMPORT_EFFORT = "low" as const;

/** Reads each incoming chat message and decides whether the agent acts. */
export const SCREEN_MODEL = "claude-haiku-5-5";

/** Writes chat replies and calls core actions as tools. */
export const AGENT_MODEL = "claude-sonnet-5-5";
export const AGENT_EFFORT = "low" as const;

/**
 * Guest mode: the real chat at /try, no account (docs/specs/guest-planner.md).
 * Guests use the cheapest model that does the job; signed-in chat is unchanged.
 */
export const GUEST_MODEL = "claude-haiku-5-5";
export const GUEST_EFFORT = "low" as const;
/** Guests are off in production until this date (PM, Dec 22); Preview and local always have them. */
export const GUEST_LAUNCH_DATE = "2027-02-01";
/** All guests together, per calendar month (UTC), inside the app pause. */
export const GUEST_MONTHLY_BUDGET_MICROUSD = 2_000_000;
export const GUEST_REPLIES_PER_SESSION = 20;
export const GUEST_SESSIONS_PER_IP_PER_DAY = 3;
/** A first message sooner than this after the page opened is treated as a bot. */
export const GUEST_MIN_MS = 3000;
/** Maps lookups guests may use per day, out of the app's shared daily limit. */
export const GUEST_MAPS_DAILY_LIMIT = 300;

/**
 * Whether guest mode is open. GUEST_MODE=off turns it off anywhere (a kill
 * switch); otherwise production waits for the launch date and everything
 * else has it.
 */
export function guestModeOn(env: Record<string, string | undefined> = process.env, now: Date = new Date()): boolean {
  if (env.GUEST_MODE === "off") return false;
  if (env.VERCEL_ENV !== "production") return true;
  return now.toISOString().slice(0, 10) >= GUEST_LAUNCH_DATE;
}

/** Spend guardrails for the chat agent (PM decision D1). */
export const AGENT_MAX_TOOL_ROUNDS = 5;
/**
 * Chat replies per signed-in person per UTC day (PM, Dec 22: the only daily
 * cap; there is no group cap). Generous on purpose: it only stops runaway use.
 */
export const AGENT_DAILY_REPLIES_PER_PERSON = 200;

/**
 * The app pause: all model spend this calendar month (UTC), held under the
 * Anthropic account's $10 limit. $8 through January 2027; from Feb 1, when
 * evals start running in CI with their own $1 cap, the app pauses at $7.
 * The pause message is the same either way. Read it through limitsFor() in
 * lib/agent/limits.ts, not directly.
 */
export const EVALS_AUTO_DATE = "2027-02-01";
export const APP_PAUSE_JANUARY_MICROUSD = 8_000_000;
export const APP_PAUSE_MICROUSD = 7_000_000;
/** Eval runs in CI, on their own Anthropic key, from Feb 1 (docs/specs/guest-planner.md, decision 2). */
export const EVAL_MONTHLY_CAP_MICROUSD = 1_000_000;

export function appPauseMicroUsd(now = new Date()): number {
  return now.toISOString().slice(0, 10) >= EVALS_AUTO_DATE ? APP_PAUSE_MICROUSD : APP_PAUSE_JANUARY_MICROUSD;
}

/** Whether evals run on their own in CI (from Feb 1) or only when the PM starts them (January). */
export function evalsAutomatic(now = new Date()): boolean {
  return now.toISOString().slice(0, 10) >= EVALS_AUTO_DATE;
}

/**
 * List prices in US dollars per million tokens, which is also microdollars
 * per token. Uncached input is charged at the cache-write rate (1.25x), so
 * the recorded cost is an upper bound. An unknown model is priced as the
 * most expensive one.
 */
/** Maps requests allowed per day across the app (Geoapify free plan is 3,000; stay under it). */
export const MAPS_DAILY_LIMIT = 2_900;

export const MODEL_PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, cachedInput: 0.01, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, cachedInput: 0.1, output: 10 },
  "claude-sonnet-5": { input: 2, cachedInput: 0.2, output: 10 },
  "claude-opus-5-5": { input: 4, cachedInput: 0.2, output: 20 },
  "claude-opus-4-8": { input: 5, cachedInput: 0.5, output: 25 },
};

/**
 * Whether Quorum reads and posts in the group chat ("group") or only talks
 * 1:1 ("direct"). Set per deployment with the MESSAGING_GROUP_MODE
 * environment variable; anything other than "group" means direct, so the
 * safe mode is the default.
 */
export type GroupMode = "group" | "direct";
export function groupMode(env: Record<string, string | undefined> = process.env): GroupMode {
  return env.MESSAGING_GROUP_MODE === "group" ? "group" : "direct";
}

/** Always included where people might be tempted to text private details. */
export const PRIVATE_DETAILS_LINE =
  "Private details like your budget never go in texts; text LINK anytime for an optional private page.";

/**
 * The fake door (docs/specs/guest-planner.md, section 8): off unless
 * FAKE_DOOR=on. No price is shown until the PM approves one and sets
 * FAKE_DOOR_PRICE (whole dollars). Clicking changes nothing but a count.
 */
export function fakeDoor(env: Record<string, string | undefined> = process.env): { on: boolean; price: string | null } {
  const price = /^\d{1,4}$/.test(env.FAKE_DOOR_PRICE ?? "") ? `$${env.FAKE_DOOR_PRICE}` : null;
  return { on: env.FAKE_DOOR === "on", price };
}
export const FAKE_DOOR_MIN_PEOPLE = 6;
