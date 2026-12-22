/**
 * Privacy guard (CLAUDE.md rule 8; PM, Dec 22): citizenship, nationality,
 * passport country and visa status are asked on the web only, never in chat.
 * Any question in a reply that asks for them is replaced with a pointer to the
 * destination's official site, and the turn reports that the guard fired.
 */

export const VISA_POINTER = "Visa rules depend on each person's passport, and the destination's official government site has them.";

// Strict on purpose: any question naming these goes, even an offer like "what US citizens need?".
// "Where are you flying from?" is a planning question and stays.
const ASKS_PRIVATE = /\b(passports?|citizens?|citizenships?|nationalit(y|ies)|visa (status|situation)s?|immigration status)\b/i;

export function guardPrivateQuestions(reply: string): { text: string; fired: boolean } {
  let fired = false;
  const parts = reply.split(/(?<=[.?!])(\s+)/);
  const out: string[] = [];
  for (const p of parts) {
    if (p.trim().endsWith("?") && ASKS_PRIVATE.test(p)) {
      fired = true;
      if (!out.join("").includes(VISA_POINTER)) out.push(VISA_POINTER);
      continue;
    }
    out.push(p);
  }
  const text = out.join("").replace(/[ \t]{2,}/g, " ").replace(/\s+$/, "");
  return { text: fired ? text : reply, fired };
}
