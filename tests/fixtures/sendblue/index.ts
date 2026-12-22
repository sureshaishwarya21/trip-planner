/** Webhook bodies shaped like Sendblue's documented receive payload (docs.sendblue.com, Receiving messages). */
export function sendblueInbound(o: { from: string; text: string; id?: string; groupId?: string; mediaUrl?: string; sentAt?: Date; outbound?: boolean }) {
  return {
    accountEmail: "test@example.com",
    content: o.text,
    is_outbound: o.outbound ?? false,
    status: o.outbound ? "SENT" : "RECEIVED",
    error_code: null,
    error_message: null,
    error_reason: null,
    message_handle: o.id ?? crypto.randomUUID(),
    date_sent: (o.sentAt ?? new Date()).toISOString(),
    date_updated: new Date().toISOString(),
    from_number: o.from,
    number: o.from,
    to_number: "+15550000000",
    was_downgraded: null,
    plan: "dedicated",
    media_url: o.mediaUrl ?? "",
    message_type: "message",
    group_id: o.groupId ?? "",
    participants: [o.from, "+15550000000"],
    send_style: "",
    opted_out: false,
    error_detail: null,
    sendblue_number: "+15550000000",
    service: "iMessage",
    group_display_name: o.groupId ? "Cabin crew" : null,
  };
}

export const VCARD = [
  "BEGIN:VCARD",
  "VERSION:3.0",
  "N:Rivera;Max;;;",
  "FN:Max Rivera",
  "EMAIL;type=INTERNET:max@example.com",
  "item1.TEL;type=pref:(415) 555-0142",
  "ADR;type=HOME:;;1 Main St;SF;CA;94110;US",
  "BDAY:1990-01-01",
  "END:VCARD",
].join("\r\n");
