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
