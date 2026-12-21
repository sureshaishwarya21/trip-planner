import "server-only";
import { sendblueChannel } from "@/lib/providers/channels/imessage-sendblue";
import type { Channel } from "@/lib/providers/channels/types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Wraps a channel so every private send checks the opt-out list first. Group
 * posts never name or address an individual, so they aren't filtered here.
 */
export function guardOptOuts(channel: Channel, isOptedOut: (phone: string) => Promise<boolean>): Channel {
  return {
    ...channel,
    async sendPrivate(to, text) {
      if (await isOptedOut(to)) return;
      await channel.sendPrivate(to, text);
    },
  };
}

export async function isOptedOut(phone: string): Promise<boolean> {
  const { data, error } = await createAdminClient().from("messaging_opt_outs").select("phone").eq("phone", phone).maybeSingle();
  // Fail closed: if the list can't be read, don't send.
  if (error) return true;
  return !!data;
}

/** The iMessage channel, or null until the provider's keys are set in the environment. */
export function getChannel(name: "imessage", env = process.env): Channel | null {
  void name;
  const { MESSAGING_API_KEY_ID, MESSAGING_API_SECRET, MESSAGING_FROM_NUMBER, MESSAGING_WEBHOOK_SECRET } = env;
  if (!MESSAGING_API_KEY_ID || !MESSAGING_API_SECRET || !MESSAGING_FROM_NUMBER || !MESSAGING_WEBHOOK_SECRET) return null;
  return guardOptOuts(
    sendblueChannel({
      apiKeyId: MESSAGING_API_KEY_ID,
      apiSecret: MESSAGING_API_SECRET,
      fromNumber: MESSAGING_FROM_NUMBER,
      webhookSecret: MESSAGING_WEBHOOK_SECRET,
      secretHeader: env.MESSAGING_WEBHOOK_SECRET_HEADER || "sb-signing-secret",
      baseUrl: env.MESSAGING_API_BASE_URL || "https://api.sendblue.com",
      fetch: (input, init) => fetch(input, init),
    }),
    isOptedOut,
  );
}
