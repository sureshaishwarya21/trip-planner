import { PACE_OPTIONS, roomingLabel } from "@/lib/profile/options";
import type { SetupDraft } from "@/lib/setup/fields";
import type { TripQuestion } from "@/lib/trip/questions";

/**
 * The "Saved: ..." line under a reply, built by code from what was just
 * saved, so the person sees exactly what went on their profile (PM design
 * boards, Dec 22). Never includes private fields: the chat can't save them.
 */
export function savedSummary(saved: SetupDraft, questions: Pick<TripQuestion, "key">[] = []): string | null {
  const parts: string[] = [];
  if (saved.display_name) parts.push(`name ${saved.display_name}`);
  if (saved.home_airports?.length) parts.push(`flying from ${saved.home_airports.join(", ")}`);
  if (saved.dietary) parts.push(saved.dietary.length ? saved.dietary.join(", ").toLowerCase() : "no dietary needs");
  if (saved.dietary_note) parts.push(saved.dietary_note);
  if (saved.pace) parts.push(`${PACE_OPTIONS.find((p) => p.value === saved.pace)?.label.toLowerCase() ?? saved.pace} pace`);
  // Said once: a rooming trip answer already shows below.
  if (saved.rooming && !saved.trip_answers?.rooming) parts.push(roomingLabel(saved.rooming)!.toLowerCase());
  if (saved.paying_for === "self") parts.push("paying for yourself");
  if (saved.paying_for === "self_plus") parts.push(`paying for you${saved.paying_for_names?.length ? ` + ${saved.paying_for_names.join(", ")}` : " + others"}`);
  if (saved.paying_for === "covered") parts.push(saved.covered_by ? `covered by ${saved.covered_by}` : "someone's covering you");
  if (!saved.paying_for && saved.paying_for_names?.length) parts.push(`paying for ${saved.paying_for_names.join(", ")}`);
  const order = new Map(questions.map((q, i) => [q.key, i]));
  const answers = Object.entries(saved.trip_answers ?? {}).sort(([a], [b]) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
  for (const [, a] of answers) parts.push(...a.choices.map((c) => c.toLowerCase()), ...(a.other ? [a.other] : []));
  return parts.length ? `Saved: ${parts.join(" · ")}` : null;
}
