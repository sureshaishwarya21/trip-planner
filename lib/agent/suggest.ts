import "server-only";
import type { SpendLog } from "@/lib/agent/spend";
import type { Suggester } from "@/lib/core/suggestions";
import { suggestForTrip } from "@/lib/providers/anthropic";

/** The model-backed suggester, inside the same spend caps as chat. */
export function modelSuggester(groupId: string, userId: string, spend: SpendLog): Suggester {
  return async (input) => {
    if (await spend.capReached(groupId, userId)) return null;
    const r = await suggestForTrip(input);
    if (!r.ok) return null;
    await spend.record({ groupId, userId, channel: "webchat", model: r.model, kind: "suggestions", ...r.usage });
    return r.suggestions;
  };
}
