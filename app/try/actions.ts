"use server";

import { headers } from "next/headers";
import { GUEST_LIMIT_TEXT, type GuestReply, handleGuestMessage, SIGN_IN_ATTACHMENT } from "@/lib/agent/guest";
import type { Attachment } from "@/lib/agent/tools";
import { APP_NAME, GUEST_MIN_MS, GUEST_REPLIES_PER_SESSION, GUEST_SESSIONS_PER_IP_PER_DAY, guestModeOn } from "@/lib/config";
import { draftHasContent } from "@/lib/guest/draft";
import { currentGuestSession, guestSecret, readGuestContacts, saveGuestSession, startGuestSession, takeGuestReply, writeGuestContacts } from "@/lib/guest/session";
import { dbGuestSpendLog } from "@/lib/guest/spend";
import { clientIp, hashIp } from "@/lib/net/ip";
import { guestModel } from "@/lib/providers/anthropic";

export type GuestChatResult =
  | { ok: true; reply: { text: string; attachments: Attachment[] }; canSave: boolean }
  | { ok: false; error: string };

const limited = (canSave: boolean): GuestChatResult => ({ ok: true, reply: { text: GUEST_LIMIT_TEXT, attachments: [SIGN_IN_ATTACHMENT] }, canSave });

const MAX_GUEST_CHARS = 4_000;

/**
 * One guest chat turn at /try. The guest's text goes to the model and is not
 * stored. The hidden website field and the time since the page opened catch
 * simple bots, which get a polite reply and no model call.
 */
export async function sendGuestMessage(text: string, bot: { website: string; elapsedMs: number }): Promise<GuestChatResult> {
  if (!guestModeOn()) return { ok: false, error: `Trying ${APP_NAME} without an account opens soon. Sign in to plan now.` };
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "Type a message first." };
  const message = text.trim().slice(0, MAX_GUEST_CHARS);
  if (typeof bot?.website !== "string" || bot.website !== "" || typeof bot.elapsedMs !== "number" || bot.elapsedMs < GUEST_MIN_MS) {
    return { ok: true, reply: { text: "Give me a second, then send that again.", attachments: [] }, canSave: false };
  }
  try {
    let session = await currentGuestSession();
    if (!session) {
      const ipHash = hashIp(clientIp(await headers()), guestSecret());
      session = await startGuestSession(ipHash, GUEST_SESSIONS_PER_IP_PER_DAY);
      if (!session) return limited(false);
    }
    const canSave = draftHasContent(session.draft);
    if (await dbGuestSpendLog.budgetUsed()) return limited(canSave);
    if (!(await takeGuestReply(session.id, GUEST_REPLIES_PER_SESSION))) return limited(canSave);

    const contacts = await readGuestContacts(session.id);
    const reply: GuestReply = await handleGuestMessage(
      { sessionId: session.id, draft: session.draft, contacts, lastAgentMessage: session.lastAgentMessage, repliesLeft: GUEST_REPLIES_PER_SESSION - session.replies - 1 },
      message,
      { model: guestModel(), spend: dbGuestSpendLog },
    );
    await saveGuestSession(session.id, reply.draft, reply.text);
    await writeGuestContacts(reply.contacts);
    return { ok: true, reply: { text: reply.text, attachments: reply.attachments }, canSave: draftHasContent(reply.draft) };
  } catch (e) {
    console.error("Guest chat turn failed", { name: (e as Error)?.name });
    return { ok: false, error: `${APP_NAME} couldn't answer just now. Try again in a minute.` };
  }
}
