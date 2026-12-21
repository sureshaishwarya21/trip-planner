"use server";

import { getActor } from "@/lib/auth/session";
import { APP_NAME } from "@/lib/config";
import { handlePrivateMessage, type AgentReply } from "@/lib/agent/run";
import { dbSpendLog } from "@/lib/agent/spend";
import { agentModel } from "@/lib/providers/anthropic";

export type ChatResult = { ok: true; reply: AgentReply } | { ok: false; error: string };

/** One web chat turn. The person's text goes to the model and is not stored. */
export async function sendChatMessage(text: string, groupId: string | null): Promise<ChatResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again to keep chatting." };
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "Type a message first." };
  try {
    const reply = await handlePrivateMessage(
      actor,
      { channel: "webchat", threadId: actor.userId, text, groupId: typeof groupId === "string" ? groupId : null },
      { model: agentModel(), spend: dbSpendLog },
    );
    return { ok: true, reply };
  } catch (e) {
    console.error("Chat turn failed", { name: (e as Error)?.name });
    return { ok: false, error: `${APP_NAME} couldn't answer just now. Try again in a minute.` };
  }
}
