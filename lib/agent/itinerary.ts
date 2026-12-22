import "server-only";
import type { SpendLog } from "@/lib/agent/spend";
import type { Drafter } from "@/lib/core/itinerary";
import { draftItinerary } from "@/lib/providers/anthropic";

/** The model-backed itinerary drafter, inside the same spend caps as chat. */
export function modelDrafter(groupId: string, userId: string, spend: SpendLog): Drafter {
  return async (input) => {
    if (await spend.capReached(groupId, userId)) return null;
    const r = await draftItinerary(input);
    if (!r.ok) return null;
    await spend.record({ groupId, userId, channel: "webchat", model: r.model, kind: "itinerary", ...r.usage });
    return r.items;
  };
}
