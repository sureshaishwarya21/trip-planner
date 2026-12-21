import "server-only";
import type { Channel } from "@/lib/providers/channels/types";

/**
 * The iMessage adapter is added once the provider's free tier is set up
 * (docs/specs/agent-poc.md section 16). Until then there's no iMessage
 * channel, and web chat replies are returned directly by its route.
 */
export function getChannel(name: "imessage"): Channel | null {
  void name;
  return null;
}
