import "server-only";
import { buildContext } from "@/lib/agent/context";
import { handlePrivateMessage, type RunDeps } from "@/lib/agent/run";
import { issueLinkToken } from "@/lib/auth/link-tokens";
import { APP_NAME, groupMode } from "@/lib/config";
import type { Actor } from "@/lib/core/actor";
import { listMyGroups } from "@/lib/core/groups";
import { actorFor, userIdForPhone } from "@/lib/messaging/identity";
import { contactsFromVcard, describeContacts, isLinkRequest, isStart, isStop, mentionsApp, toTexts } from "@/lib/messaging/text";
import type { Channel, IncomingMessage } from "@/lib/providers/channels/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl } from "@/lib/url";

export const STALE_AFTER_MS = 15 * 60_000;
const E164 = /^\+[1-9][0-9]{6,14}$/;

export interface InboundDeps {
  channel: Channel;
  run: RunDeps;
  now?: Date;
}

export type InboundOutcome = "duplicate" | "stale" | "ignored" | "dropped" | "opted_out" | "opted_in" | "link" | "replied" | "group_later" | "not_listed" | "invite_pending";

/**
 * Handles one verified iMessage. Nothing the person wrote is stored or
 * logged: only the provider's message ID (to skip redeliveries), and, for
 * 1:1 threads, whatever the agent saves through its tools.
 */
export async function handleIncoming(msg: IncomingMessage, deps: InboundDeps): Promise<InboundOutcome> {
  const now = deps.now ?? new Date();
  if (!(await firstDelivery(msg.messageId, now))) return "duplicate";
  if (msg.sentAt && now.getTime() - msg.sentAt.getTime() > STALE_AFTER_MS) return "stale";
  // Apple ID email senders have no phone number to key an account on.
  if (!E164.test(msg.senderId)) return "ignored";
  const phone = msg.senderId;

  if (msg.isGroup) {
    if (groupMode() !== "group") return "dropped";
    if (isStop(msg.text)) {
      await optOut(phone);
      return "opted_out";
    }
    // Messages that don't name the app are dropped here, before any model call, unread and unrecorded.
    if (!mentionsApp(msg.text)) return "dropped";
    // Replies in the group come with the existing-chat path (spec section 7).
    return "group_later";
  }

  const admin = createAdminClient();
  const { data: optedOut } = await admin.from("messaging_opt_outs").select("phone").eq("phone", phone).maybeSingle();
  if (optedOut) {
    if (!isStart(msg.text)) return "ignored";
    await admin.from("messaging_opt_outs").delete().eq("phone", phone);
    await deps.channel.sendPrivate(phone, `Texts are back on. Pick up where you left off anytime, or text STOP to turn them off again.`);
    return "opted_in";
  }
  if (isStop(msg.text)) {
    // The one confirmation goes out before the number is on the list; nothing after.
    await deps.channel.sendPrivate(phone, `Done. ${APP_NAME} won't text you again. You're still on the trip, and you can keep using the web page. Text START to turn texts back on.`);
    await optOut(phone);
    return "opted_out";
  }

  const { userId } = await userIdForPhone(phone);
  const actor = await actorFor(userId);
  const join = await joinInvitedGroups(actor, phone, inviteCodes(msg.text));
  if (join === "not_listed") {
    await deps.channel.sendPrivate(phone, "This number isn't on that trip's list yet. Ask your organizer to add it, then tap the link again.");
    return "not_listed";
  }
  if (join === "pending") {
    await deps.channel.sendPrivate(phone, `You've been invited to a trip on ${APP_NAME}. To join, tap the link in your group chat and send the text it opens.`);
    return "invite_pending";
  }

  if (isLinkRequest(msg.text)) {
    const token = await issueLinkToken(userId, await linkDestination(actor));
    await deps.channel.sendPrivate(phone, `Here's your sign-in link. It works once, for 30 minutes:\n\n${appUrl()}/l/${token}`);
    return "link";
  }

  let text = withoutInviteCodes(msg.text);
  if (msg.mediaUrl) {
    const card = await deps.channel.fetchText(msg.mediaUrl).catch(() => null);
    const contacts = card ? contactsFromVcard(card) : [];
    if (contacts.length) text = [text, describeContacts(contacts)].filter(Boolean).join("\n");
  }
  if (!text.trim()) return "ignored";

  const reply = await handlePrivateMessage(actor, { channel: "imessage", text }, deps.run);
  for (const part of toTexts(reply.text, reply.attachments)) await deps.channel.sendPrivate(phone, part);
  return "replied";
}

/**
 * Where LINK takes someone: their setup page while it's unfinished, the
 * dashboard for an organizer, otherwise their trip (QA finding 6).
 */
export async function linkDestination(actor: Actor): Promise<string> {
  const ctx = await buildContext(actor, { channel: "imessage", focusGroupId: null, lastAgentMessage: null });
  if (!ctx.group) return ctx.groups.length ? "/" : "/chat";
  if (ctx.group.role === "organizer") return ctx.trip && ctx.setupDone ? `/dashboard/${ctx.group.id}` : `/setup/${ctx.group.id}`;
  return ctx.setupDone ? `/groups/${ctx.group.id}` : `/setup/${ctx.group.id}`;
}

/** Records the provider's message ID; false if it was already handled. */
async function firstDelivery(messageId: string, now: Date): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("channel_messages_seen")
    .upsert({ channel: "imessage", message_id: messageId }, { onConflict: "channel,message_id", ignoreDuplicates: true })
    .select("message_id");
  if (error) throw new Error(error.message);
  // Keep the table small: IDs older than three days can't be redelivered.
  await admin.from("channel_messages_seen").delete().lt("seen_at", new Date(now.getTime() - 3 * 86_400_000).toISOString());
  return (data ?? []).length > 0;
}

// A group's invite token, which the /text page puts in the first text it opens.
const INVITE_CODE = /\b[0-9a-f]{36}\b/gi;

function inviteCodes(text: string): string[] {
  return [...new Set((text.match(INVITE_CODE) ?? []).map((c) => c.toLowerCase()))].slice(0, 3);
}

/** The code is for routing only; the model never sees it. */
function withoutInviteCodes(text: string): string {
  return text.replace(/[\s(]*\bcode:?\s*[0-9a-f]{36}\b\)?/gi, "").replace(INVITE_CODE, "").trim();
}

/**
 * Joins a group only when both hold: the person's own text carries that
 * group's code (they tapped its link and sent the text it opened), and the
 * organizer put this number on the group's confirmed invite list. Being on a
 * list alone never adds anyone, so nobody can pull a number into a group they
 * didn't choose (QA finding C1); a forwarded link alone never adds anyone either.
 *
 * "pending": no code, the person is in no group yet, but a list includes them.
 */
async function joinInvitedGroups(actor: Actor, phone: string, codes: string[]): Promise<"joined" | "not_listed" | "pending" | "none"> {
  const admin = createAdminClient();
  const mine = new Set((await listMyGroups(actor)).map((g) => g.id));
  if (!codes.length) {
    if (mine.size) return "none";
    const { data: invites } = await admin.from("invitees").select("id").eq("phone", phone).not("confirmed_at", "is", null).is("joined_user_id", null).limit(1);
    return invites?.length ? "pending" : "none";
  }
  let joined = false;
  let unlisted = false;
  for (const code of codes) {
    const { data: invite } = await admin.from("group_invites").select("group_id, token").eq("token", code).maybeSingle();
    if (!invite) continue;
    const { data: listed } = await admin
      .from("invitees")
      .select("id")
      .eq("group_id", invite.group_id)
      .eq("phone", phone)
      .not("confirmed_at", "is", null)
      .maybeSingle();
    if (!listed) {
      if (!mine.has(invite.group_id)) unlisted = true;
      continue;
    }
    if (!mine.has(invite.group_id)) {
      // On the checked list and texting from that number: in directly. The web
      // link only creates a request an organizer approves (PM decision D2).
      const { data: removed } = await admin.from("group_removals").select("user_id").eq("group_id", invite.group_id).eq("user_id", actor.userId).maybeSingle();
      if (removed) continue;
      const { error } = await admin.from("group_members").upsert({ group_id: invite.group_id, user_id: actor.userId, role: "member" }, { onConflict: "group_id,user_id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      await admin.from("group_join_requests").delete().eq("group_id", invite.group_id).eq("user_id", actor.userId);
    }
    await admin.from("invitees").update({ joined_user_id: actor.userId }).eq("id", listed.id);
    joined = true;
  }
  if (joined) return "joined";
  return unlisted ? "not_listed" : "none";
}

/**
 * STOP: the number goes on the opt-out list and nothing else changes. The
 * person stays on their trips and can still use the web; leaving a trip is a
 * separate action on the trip page (PM decision D4).
 */
async function optOut(phone: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("messaging_opt_outs").upsert({ phone }, { onConflict: "phone", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}
