import "server-only";
import type { Tailor } from "@/lib/core/questions";
import { tripForTailoring } from "@/lib/core/questions";
import type { SpendLog } from "@/lib/agent/spend";
import { tailorQuestions } from "@/lib/providers/anthropic";

/** The model-backed tailor, inside the same spend caps as chat. Over a cap, the templates are used as they are. */
export function modelTailor(userId: string, spend: SpendLog, channel: "webchat" | "imessage" = "webchat"): Tailor {
  return async (trip, base) => {
    if (await spend.capReached(trip.group_id, userId)) return null;
    const r = await tailorQuestions(tripForTailoring(trip), base);
    if (!r.ok) return null;
    await spend.record({ groupId: trip.group_id, userId, channel, model: r.model, kind: "questions", ...r.usage });
    return r.questions;
  };
}
