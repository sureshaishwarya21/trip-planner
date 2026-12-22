import "server-only";
import { groupMode } from "@/lib/config";
import { getChannel } from "@/lib/providers/channels";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Actor } from "@/lib/core/actor";
import { getDateVote } from "@/lib/core/availability";
import { formatDateRange } from "@/lib/dates";

/**
 * Posts "<first name> is all set. 15 of 23 done." in the group's chat, and
 * nothing else: no answers ever go to the group. Only in group mode, and only
 * when the group is bound to a chat; in direct mode Quorum never posts in the
 * group. Returns the line it posted, or null.
 */
export async function announceSetupComplete(groupId: string, displayName: string): Promise<string | null> {
  if (groupMode() !== "group") return null;
  const channel = getChannel("imessage");
  if (!channel) return null;
  const admin = createAdminClient();
  const { data } = await admin.from("group_channels").select("external_chat_id").eq("group_id", groupId).eq("channel", "imessage").maybeSingle();
  if (!data) return null;
  // Never "Someone": without a name there's no post (setup asks everyone's name first).
  const firstName = displayName.trim().split(/\s+/)[0];
  if (!firstName) return null;
  const p = await setupProgress(groupId);
  const line = p ? `${firstName} is all set. ${p.done} of ${p.total} done.` : `${firstName} is all set.`;
  await channel.sendToChat(data.external_chat_id, line);
  return line;
}

/** Done and total for the group's active trip: members plus listed invitees who haven't joined yet. */
export async function setupProgress(groupId: string): Promise<{ done: number; total: number } | null> {
  const admin = createAdminClient();
  const { data: trip } = await admin.from("trips").select("id").eq("group_id", groupId).neq("status", "done").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!trip) return null;
  const [members, waiting, done] = await Promise.all([
    admin.from("group_members").select("user_id", { count: "exact", head: true }).eq("group_id", groupId),
    admin.from("invitees").select("id", { count: "exact", head: true }).eq("group_id", groupId).is("joined_user_id", null),
    admin.from("trip_members").select("user_id", { count: "exact", head: true }).eq("trip_id", trip.id).not("setup_done_at", "is", null),
  ]);
  return { done: done.count ?? 0, total: (members.count ?? 0) + (waiting.count ?? 0) };
}

/**
 * Posts the date options in the group's chat when an organizer opens a vote,
 * group mode only. Lists dates and how to vote; never anyone's availability.
 */
export async function announceDateVote(actor: Actor, groupId: string): Promise<string | null> {
  if (groupMode() !== "group") return null;
  const channel = getChannel("imessage");
  if (!channel) return null;
  const { data } = await createAdminClient().from("group_channels").select("external_chat_id").eq("group_id", groupId).eq("channel", "imessage").maybeSingle();
  if (!data) return null;
  const vote = await getDateVote(actor, groupId);
  if (!vote.options.length) return null;
  const list = vote.options.map((o, i) => `${i + 1}. ${formatDateRange(o.start, o.end)}`).join("\n");
  const line = `Which dates work? Text me privately with the numbers that work for you, like "1 and 3":\n${list}`;
  await channel.sendToChat(data.external_chat_id, line);
  return line;
}
