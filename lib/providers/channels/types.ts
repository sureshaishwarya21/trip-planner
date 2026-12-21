/** One incoming message in a common shape, whatever the channel. */
export interface IncomingMessage {
  channel: "imessage";
  /** The sender's handle: an E.164 number (or an Apple ID email, which Quorum doesn't serve). */
  senderId: string;
  /** The chat it arrived in. For 1:1 threads this is the sender's handle; for groups, the provider's group ID. */
  chatId: string;
  isGroup: boolean;
  text: string;
  /** A shared contact card or other attachment, fetched only for 1:1 threads. */
  mediaUrl: string | null;
  /** The provider's message ID, for ignoring redeliveries. */
  messageId: string;
  sentAt: Date | null;
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * What every messaging channel provides. Sends are wrapped by
 * `guardOptOuts`, so no caller can message someone who replied STOP.
 */
export interface Channel {
  /** Checks that a webhook request really came from the provider. */
  verify(headers: Headers): boolean;
  /** The message in a webhook body, or null for anything that isn't a new inbound message. */
  parseIncoming(body: unknown): IncomingMessage | null;
  /** Reads a small text attachment (a contact card). Null if it isn't one. */
  fetchText(url: string): Promise<string | null>;
  sendPrivate(to: string, text: string): Promise<void>;
  sendToChat(chatId: string, text: string): Promise<void>;
}
