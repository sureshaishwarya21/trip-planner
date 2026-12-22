import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { normalizePhone } from "@/lib/phone";

export interface Invitee {
  id: string;
  name: string;
  phone: string;
  confirmed: boolean;
  /** Set once they've texted in with the group's code. */
  joinedUserId: string | null;
  invitedAt: string;
}

/** Organizers only: adds people by name and number. Duplicates by number are updated. */
export async function addInvitees(actor: Actor, groupId: string, people: { name: string; phone: string }[]): Promise<Invitee[]> {
  if (people.length === 0 || people.length > 40) throw new CoreError("invalid", "Add between 1 and 40 people at a time.");
  const rows = people.map((p) => {
    const name = p.name.trim();
    const phone = normalizePhone(p.phone);
    if (!name || name.length > 120) throw new CoreError("invalid", "Each person needs a name.");
    if (!phone) throw new CoreError("invalid", `${name}'s number doesn't look right.`);
    return { group_id: groupId, name, phone, added_by: actor.userId };
  });
  const { error } = await actor.db.from("invitees").upsert(rows, { onConflict: "group_id,phone" });
  if (error) throw fromDbError(error);
  return listInvitees(actor, groupId);
}

/** Organizers only: the list, oldest first. Members get an empty list from row-level security. */
export async function listInvitees(actor: Actor, groupId: string): Promise<Invitee[]> {
  const { data, error } = await actor.db
    .from("invitees")
    .select("id, name, phone, confirmed_at, joined_user_id, created_at")
    .eq("group_id", groupId)
    .order("created_at");
  if (error) throw fromDbError(error);
  return data.map((r) => ({ id: r.id, name: r.name, phone: r.phone, confirmed: r.confirmed_at !== null, joinedUserId: r.joined_user_id, invitedAt: r.created_at }));
}

export async function removeInvitee(actor: Actor, groupId: string, phone: string): Promise<void> {
  const normalized = normalizePhone(phone);
  if (!normalized) throw new CoreError("invalid", "That number doesn't look right.");
  const { error } = await actor.db.from("invitees").delete().eq("group_id", groupId).eq("phone", normalized);
  if (error) throw fromDbError(error);
}

/** Organizers only: marks the list as checked, after they've replied YES to the read-back. */
export async function confirmInvitees(actor: Actor, groupId: string): Promise<number> {
  const { data, error } = await actor.db
    .from("invitees")
    .update({ confirmed_at: new Date().toISOString() })
    .eq("group_id", groupId)
    .is("confirmed_at", null)
    .select("id");
  if (error) throw fromDbError(error);
  return data.length;
}
