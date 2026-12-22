import { timingSafeEqual } from "node:crypto";
import type { Channel, Fetch, IncomingMessage } from "@/lib/providers/channels/types";

export interface SendblueConfig {
  apiKeyId: string;
  apiSecret: string;
  fromNumber: string;
  webhookSecret: string;
  /** Header Sendblue puts the webhook secret in. Checked against real traffic in the sandbox test. */
  secretHeader: string;
  baseUrl: string;
  fetch: Fetch;
}

const MAX_CARD_BYTES = 64 * 1024;

/** Compares two strings in constant time. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Sendblue's receive webhook, as documented on docs.sendblue.com (Receiving messages). */
export function parseSendblue(body: unknown): IncomingMessage | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.is_outbound !== false || str(b.status) !== "RECEIVED") return null;
  const messageId = str(b.message_handle);
  const sender = str(b.from_number) || str(b.number);
  if (!messageId || !sender) return null;
  const groupId = str(b.group_id);
  const sent = new Date(str(b.date_sent));
  return {
    channel: "imessage",
    senderId: sender,
    chatId: groupId || sender,
    isGroup: groupId !== "",
    text: str(b.content).slice(0, 20_000),
    mediaUrl: str(b.media_url) || null,
    messageId: messageId.slice(0, 128),
    sentAt: Number.isNaN(sent.getTime()) ? null : sent,
  };
}

export function sendblueChannel(c: SendblueConfig): Channel {
  async function post(path: string, payload: Record<string, unknown>) {
    const res = await c.fetch(`${c.baseUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "sb-api-key-id": c.apiKeyId, "sb-api-secret-key": c.apiSecret },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    // Log the status only: the body can echo the message.
    if (!res.ok) throw new Error(`Messaging provider returned ${res.status}`);
  }
  return {
    verify(headers) {
      const got = headers.get(c.secretHeader);
      return !!c.webhookSecret && !!got && safeEqual(got, c.webhookSecret);
    },
    parseIncoming: parseSendblue,
    async fetchText(url) {
      if (!url.startsWith("https://")) return null;
      const res = await c.fetch(url, { signal: AbortSignal.timeout(5_000), redirect: "error" });
      if (!res.ok) return null;
      const type = res.headers.get("content-type") ?? "";
      if (!/text\/(x-)?vcard|text\/directory/i.test(type) && !/\.vcf(\?|$)/i.test(url)) return null;
      if (Number(res.headers.get("content-length") ?? 0) > MAX_CARD_BYTES) return null;
      const text = await res.text();
      return text.length > MAX_CARD_BYTES ? null : text;
    },
    sendPrivate: (to, text) => post("/api/send-message", { number: to, from_number: c.fromNumber, content: text }),
    sendToChat: (chatId, text) => post("/api/send-group-message", { group_id: chatId, from_number: c.fromNumber, content: text }),
  };
}
