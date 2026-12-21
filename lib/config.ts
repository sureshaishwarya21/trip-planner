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

/** Spend guardrails for the chat agent. */
export const AGENT_MAX_TOOL_ROUNDS = 5;
export const AGENT_DAILY_RUNS_PER_GROUP = 200;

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
  "Private details like your budget or visa situation go on your secure setup page, never in texts.";
