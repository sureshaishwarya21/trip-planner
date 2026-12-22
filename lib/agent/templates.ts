import { APP_NAME, type GroupMode, PRIVATE_DETAILS_LINE } from "@/lib/config";

/**
 * Fixed messages the model never writes: the group intro and the opening of
 * a friend's private setup. Setup happens by text (PM design boards, Dec 22);
 * both carry the private-details line.
 */
export function introMessage(o: { organizerName: string; tripName: string; link: string; mode: GroupMode }): string {
  if (o.mode === "group") {
    return `Hi all, I'm ${APP_NAME}. ${o.organizerName} asked me to help plan ${o.tripName}. Text me privately to set yourself up, about 2 minutes, all by text:\n${o.link}\n${PRIVATE_DETAILS_LINE} Reply STOP and I'll stop texting you.`;
  }
  // Posted by the organizer, so it's in their voice (QA ux 8).
  return `I'm using ${APP_NAME} to organize ${o.tripName}. Text it to set yourself up, about 2 minutes, all by text:\n${o.link}\n${PRIVATE_DETAILS_LINE} Text STOP to ${APP_NAME} anytime to stop its texts.`;
}

export function setupOpening(o: { firstName: string | null; tripName: string }): string {
  const hi = o.firstName ? `Hi ${o.firstName}!` : "Hi!";
  return `${hi} I'm ${APP_NAME}, helping with ${o.tripName}. I'll ask a few quick questions right here, about 2 minutes, and save each answer as you go. ${PRIVATE_DETAILS_LINE}`;
}
