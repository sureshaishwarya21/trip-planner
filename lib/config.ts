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

/** Spend guardrails for the chat agent (PM decision D1). */
export const AGENT_MAX_TOOL_ROUNDS = 5;
/** Model calls per group in 24 hours: enough for 24 friends to set up in one day (about 15 calls each). */
export const AGENT_DAILY_RUNS_PER_GROUP = 600;
/** Model calls per person in 24 hours, so one chatty person can't use up the group's day. */
export const AGENT_DAILY_RUNS_PER_PERSON = 60;
/** All model spend this calendar month (UTC), held under the Anthropic account's $10 limit. */
export const MONTHLY_SPEND_CEILING_MICROUSD = 8_000_000;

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
