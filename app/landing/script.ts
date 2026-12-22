import { APP_NAME } from "@/lib/config";

/**
 * The landing preview's script (PM copy, Dec 22). Every reply is fixed text
 * built here in the browser: no model, no server, nothing stored.
 */

export type Step = "trip" | "who" | "yes" | "done";

export const OPENING = `${APP_NAME}, help me plan a trip`;
export const FIRST_REPLY = "Love it. What's the trip, roughly when, and a ballpark budget per person?";
export const ASK_NAMES = "Who's coming? Type their names.";
export const NOT_YES = "No problem, nothing's been sent. Type the names again.";
export const INVITES_OUT = [
  "Invites are going out. I'll ask everyone privately about dates, budget and what sounds fun.",
  "Once enough people are in, I'll send you the dates that work. You won't have to chase anyone.",
];
export const SIGNUP_PROMPT = `Want a text when ${APP_NAME} is ready for your trip? Add your number below.`;

export const SUGGESTIONS: Record<Step, string[]> = {
  trip: ["Cabin weekend in January, $200 each", "Kauai in March, around $1,500"],
  who: ["Maya, Dev, Priya, Jonah"],
  yes: ["YES"],
  done: [],
};

export const PLACEHOLDER: Record<Step, string> = {
  trip: "Text message",
  who: "Names, separated by commas",
  yes: "Text message",
  done: "Text message",
};

export const MAX_INPUT = 160;

/** "Got it: {answer}." with trailing periods, exclamation marks and spaces trimmed. */
export function tripReply(answer: string): string[] {
  return [`Got it: ${answer.trim().replace(/[.!\s]+$/, "")}.`, ASK_NAMES];
}

/** Split on commas, new lines, "&" and the whole word "and"; trim; drop blanks. */
export function splitNames(text: string): string[] {
  return text
    .split(/,|\n|&|\band\b/i)
    .map((n) => n.trim())
    .filter(Boolean);
}

export function listReply(names: string[]): string {
  const count = names.length === 1 ? "1 person" : `${names.length} people`;
  return `Here's your list, ${count}:\n${names.join("\n")}\n\nReply YES and I'll text each one an invite from you.`;
}

export function isYes(text: string): boolean {
  return /^(yes|yep|yeah|y|sure|okay|ok)\b/i.test(text.trim());
}

/** What the script does with one visitor message at a given step. */
export function respond(step: Exclude<Step, "done">, text: string): { replies: string[]; next: Step } {
  if (step === "trip") return { replies: tripReply(text), next: "who" };
  if (step === "who") {
    const names = splitNames(text);
    // Only separators and no names: ask again rather than list nobody.
    if (!names.length) return { replies: [ASK_NAMES], next: "who" };
    return { replies: [listReply(names)], next: "yes" };
  }
  return isYes(text) ? { replies: [...INVITES_OUT, SIGNUP_PROMPT], next: "done" } : { replies: [NOT_YES], next: "who" };
}
