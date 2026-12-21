import "server-only";
import { groupMode } from "@/lib/config";
import { getChannel } from "@/lib/providers/channels";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Posts "<first name> is all set" in the group's chat, and nothing else.
 * Only in group mode, and only when the group is bound to a chat; in direct
 * mode Quorum never posts in the group.
 */
export async function announceSetupComplete(groupId: string, displayName: string): Promise<void> {
  if (groupMode() !== "group") return;
  const channel = getChannel("imessage");
  if (!channel) return;
  const { data } = await createAdminClient()
    .from("group_channels")
    .select("external_chat_id")
    .eq("group_id", groupId)
    .eq("channel", "imessage")
    .maybeSingle();
  if (!data) return;
  const firstName = displayName.trim().split(/\s+/)[0] || "Someone";
  await channel.sendToChat(data.external_chat_id, `${firstName} is all set.`);
}
