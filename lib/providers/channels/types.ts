/** One incoming message in a common shape, whatever the channel. */
export interface IncomingMessage {
  channel: "imessage" | "webchat";
  /** The sender's handle on the channel: an E.164 number for iMessage, the user ID for web chat. */
  senderId: string;
  /** The chat it arrived in. For 1:1 threads this is the sender's handle. */
  chatId: string;
  isGroup: boolean;
  text: string;
  /** Names and numbers from shared contact cards; the rest of each card is discarded. */
  contacts: { name: string; phones: string[] }[];
  /** The provider's message ID, for ignoring redeliveries. */
  messageId: string;
}

/**
 * What every channel provides. Implementations check the opt-out list before
 * any send, so no caller can message someone who replied STOP.
 */
export interface Channel {
  sendPrivate(to: string, text: string): Promise<void>;
  sendToChat(chatId: string, text: string): Promise<void>;
}
