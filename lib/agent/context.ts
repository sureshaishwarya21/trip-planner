import "server-only";
import type { Actor } from "@/lib/core/actor";
import { getGroup, listMyGroups } from "@/lib/core/groups";
import { listInvitees } from "@/lib/core/invitees";
import { getMyProfile } from "@/lib/core/profiles";
import { getSetupDraft } from "@/lib/core/setup";
import { type Trip, getActiveTrip } from "@/lib/core/trips";
import { type GroupMode, groupMode } from "@/lib/config";
import { formatDateRange } from "@/lib/dates";
import { formatMinor } from "@/lib/money";
import { type SetupDraft, missingSetupFields } from "@/lib/setup/fields";

export type AgentMode = "organizer_trip_setup" | "friend_setup" | "general";

export interface AgentContext {
  channel: "webchat" | "imessage";
  senderName: string;
  groups: { id: string; name: string; role: "organizer" | "member" }[];
  group: { id: string; name: string; role: "organizer" | "member" } | null;
  trip: Trip | null;
  mode: AgentMode;
  draft: SetupDraft;
  setupDone: boolean;
  inviteeCount: number;
  unconfirmedInvitees: number;
  lastAgentMessage: string | null;
  groupMode: GroupMode;
}

/** Everything the agent may know for this message, all read as the sender. */
export async function buildContext(
  actor: Actor,
  o: { channel: "webchat" | "imessage"; focusGroupId: string | null; lastAgentMessage: string | null },
): Promise<AgentContext> {
  const [groups, profile] = await Promise.all([listMyGroups(actor), getMyProfile(actor)]);
  let groupId = o.focusGroupId && groups.some((g) => g.id === o.focusGroupId) ? o.focusGroupId : null;
  if (!groupId && groups.length === 1) groupId = groups[0].id;
  const group = groupId ? await getGroup(actor, groupId) : null;

  let trip: Trip | null = null;
  let draft: SetupDraft = {};
  let payingForSet = false;
  let inviteeCount = 0;
  let unconfirmedInvitees = 0;
  if (group) {
    [trip, draft] = await Promise.all([getActiveTrip(actor, group.id), getSetupDraft(actor, group.id)]);
    if (trip) {
      const { data } = await actor.db.from("trip_members").select("paying_for").eq("trip_id", trip.id).eq("user_id", actor.userId).maybeSingle();
      payingForSet = !!data?.paying_for;
    }
    if (group.role === "organizer") {
      const list = await listInvitees(actor, group.id);
      inviteeCount = list.length;
      unconfirmedInvitees = list.filter((i) => !i.confirmed).length;
    }
  }

  const setupDone = profile.complete && (!trip || payingForSet);
  let mode: AgentMode = "general";
  if (!group || (group.role === "organizer" && !trip)) mode = "organizer_trip_setup";
  else if (!setupDone) mode = "friend_setup";

  return {
    channel: o.channel,
    senderName: profile.displayName.trim(),
    groups,
    group: group ? { id: group.id, name: group.name, role: group.role } : null,
    trip,
    mode,
    draft,
    setupDone,
    inviteeCount,
    unconfirmedInvitees,
    lastAgentMessage: o.lastAgentMessage,
    groupMode: groupMode(),
  };
}

/** The context block placed before each message. Trusted: built by code, not from the message. */
export function renderContext(c: AgentContext, today: string): string {
  const lines = [
    `channel: ${c.channel === "webchat" ? "web chat" : "iMessage"}, private 1:1 chat`,
    `today: ${today}`,
    `sender: ${c.senderName || "(name not known yet)"}`,
    `group mode: ${c.groupMode === "group" ? "group (you can post in the group chat)" : "direct (you never post in the group chat; the organizer shares the intro)"}`,
  ];
  if (c.groups.length > 1 && !c.group) lines.push(`sender's groups: ${c.groups.map((g) => `"${g.name}"`).join(", ")} (none chosen yet; ask which trip, then call choose_group)`);
  if (c.group) lines.push(`group: "${c.group.name}", sender is ${c.group.role === "organizer" ? "an organizer" : "a member"}`);
  else lines.push("group: none yet");
  if (c.trip) {
    const parts = [c.trip.name];
    if (c.trip.start_date && c.trip.end_date) parts.push(formatDateRange(c.trip.start_date, c.trip.end_date));
    else parts.push("dates not set");
    if (c.trip.budget_per_person_minor !== null && c.trip.budget_currency) parts.push(`rough budget ${formatMinor(c.trip.budget_per_person_minor, c.trip.budget_currency)} a person`);
    else parts.push("budget not set");
    lines.push(`trip: ${parts.join("; ")}`);
  } else lines.push("trip: none yet");
  lines.push(`mode: ${c.mode}`);
  if (c.mode === "friend_setup") {
    const have = Object.entries(c.draft)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("/") || "none" : v}`);
    lines.push(`setup answers so far: ${have.length ? have.join("; ") : "none"}`);
    const missing = missingSetupFields(c.draft);
    lines.push(`setup still needed: ${missing.length ? missing.join(", ") : "nothing; send the setup link"}`);
  }
  if (c.group?.role === "organizer") lines.push(`invite list: ${c.inviteeCount} people, ${c.unconfirmedInvitees} not yet confirmed`);
  if (c.lastAgentMessage) lines.push(`your previous message: ${JSON.stringify(c.lastAgentMessage)}`);
  return `<context>\n${lines.join("\n")}\n</context>`;
}
