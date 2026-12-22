import { after } from "next/server";
import { dbSpendLog } from "@/lib/agent/spend";
import { handleIncoming } from "@/lib/messaging/inbound";
import { getChannel } from "@/lib/providers/channels";
import { agentModel } from "@/lib/providers/anthropic";

/**
 * The messaging provider's webhook. It answers at once and handles the
 * message after responding, so the provider doesn't time out and resend;
 * redeliveries are skipped by message ID anyway.
 */
export async function POST(request: Request): Promise<Response> {
  const channel = getChannel("imessage");
  if (!channel) return new Response("Not configured", { status: 404 });
  if (!channel.verify(request.headers)) return new Response("Unauthorized", { status: 401 });

  let body: unknown;
  try {
    body = JSON.parse(await request.text());
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const message = channel.parseIncoming(body);
  if (!message) return new Response("OK");

  after(async () => {
    try {
      await handleIncoming(message, { channel, run: { model: agentModel(), spend: dbSpendLog } });
    } catch (e) {
      // Never log the message itself.
      console.error("iMessage handling failed", { name: (e as Error)?.name });
    }
  });
  return new Response("OK");
}
