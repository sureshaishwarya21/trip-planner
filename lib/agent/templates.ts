import { APP_NAME, type GroupMode, PRIVATE_DETAILS_LINE } from "@/lib/config";

/**
 * Fixed messages the model never writes: the group intro and the opening of
 * a friend's private setup. Both carry the private-details line.
 */
export function introMessage(o: { organizerName: string; tripName: string; link: string; mode: GroupMode }): string {
  const optOut =
    o.mode === "group"
      ? "Reply STOP and I'll never message you again."
      : `Text STOP to ${APP_NAME} anytime and it'll never message you again.`;
  const who = o.mode === "group" ? `I'm ${APP_NAME}.` : `${APP_NAME} is helping us keep it organized.`;
  return `${o.organizerName} asked ${o.mode === "group" ? "me" : APP_NAME} to help plan ${o.tripName}. ${who} To set yourself up privately, tap this link: ${o.link} ${PRIVATE_DETAILS_LINE} ${optOut}`;
}

export function setupOpening(o: { firstName: string | null; tripName: string }): string {
  const hi = o.firstName ? `Hi ${o.firstName}!` : "Hi!";
  return `${hi} I'm ${APP_NAME}, helping with ${o.tripName}. I'll ask a few quick questions here, then send you a secure page to check everything. ${PRIVATE_DETAILS_LINE}`;
}
