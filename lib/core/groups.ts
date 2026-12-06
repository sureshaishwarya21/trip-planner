import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";

export interface GroupSummary {
  id: string;
  name: string;
  role: "organizer" | "member";
}

/** Creates a group with the actor as its first organizer. */
export async function createGroup(actor: Actor, name: string): Promise<string> {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    throw new CoreError("invalid", "Group name must be 1 to 80 characters.");
  }
  const { data, error } = await actor.db.rpc("create_group", { p_name: trimmed });
  if (error) throw fromDbError(error);
  return data;
}

/** Joins the group behind an invite token. */
export async function joinGroup(actor: Actor, token: string): Promise<string> {
  const { data, error } = await actor.db.rpc("join_group", { p_token: token });
  if (error) throw fromDbError(error);
  return data;
}

/** Groups the actor belongs to, with their role in each. */
export async function listMyGroups(actor: Actor): Promise<GroupSummary[]> {
  const { data, error } = await actor.db
    .from("group_members")
    .select("role, groups(id, name)")
    .eq("user_id", actor.userId);
  if (error) throw fromDbError(error);
  return data
    .filter((row) => row.groups)
    .map((row) => ({ id: row.groups!.id, name: row.groups!.name, role: row.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getRole(actor: Actor, groupId: string): Promise<"organizer" | "member" | null> {
  const { data, error } = await actor.db
    .from("group_members")
    .select("role")
    .eq("group_id", groupId)
    .eq("user_id", actor.userId)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return data?.role ?? null;
}

export interface ProfileCompletion {
  userId: string;
  displayName: string;
  role: "organizer" | "member";
  isComplete: boolean;
}

/** Organizers only: who has and hasn't finished their profile. */
export async function profileCompletion(actor: Actor, groupId: string): Promise<ProfileCompletion[]> {
  const { data, error } = await actor.db.rpc("profile_completion_for_group", { p_group_id: groupId });
  if (error) throw fromDbError(error);
  return data.map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role,
    isComplete: r.is_complete,
  }));
}

/** Leaves a group. Blocked for the only organizer. */
export async function leaveGroup(actor: Actor, groupId: string): Promise<void> {
  const { error } = await actor.db.rpc("leave_group", { p_group_id: groupId });
  if (error) throw fromDbError(error);
}
