/**
 * App-wide constants. Change the product name or the Claude model here and
 * nowhere else.
 */

/** Product name shown in the UI, page titles, and emails. */
export const APP_NAME = "Quorum";

/** Claude model used for trip import extraction. */
export const CLAUDE_MODEL = "claude-opus-5-5";

/** Effort level for trip import extraction. */
export const CLAUDE_EFFORT = "low" as const;
