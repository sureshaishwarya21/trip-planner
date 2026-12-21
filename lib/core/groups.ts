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
/**
 * The web invite link. Someone not yet in the group gets a join request,
 * and sees nothing of the group until an organizer approves it (PM decision
 * D2). People on the checked invite list join by text instead.
 */
export async function joinGroup(actor: Actor, token: string): Promise<{ groupId: string; status: "member" | "requested" }> {
  const { data, error } = await actor.db.rpc("join_group", { p_token: token });
  if (error) throw fromDbError(error);
  return { groupId: data, status: (await getRole(actor, data)) ? "member" : "requested" };
}

export interface JoinRequest {
  userId: string;
  displayName: string;
  email: string | null;
  createdAt: string;
}

/** Organizers only: who's asked to join through the web link. */
export async function listJoinRequests(actor: Actor, groupId: string): Promise<JoinRequest[]> {
  const { data, error } = await actor.db.rpc("list_join_requests", { p_group_id: groupId });
  if (error) throw fromDbError(error);
  return data.map((r) => ({ userId: r.user_id, displayName: r.display_name.trim(), email: r.email, createdAt: r.created_at }));
}

export async function decideJoinRequest(actor: Actor, groupId: string, userId: string, approve: boolean): Promise<void> {
  const { error } = await actor.db.rpc("decide_join_request", { p_group_id: groupId, p_user_id: userId, p_approve: approve });
  if (error) throw fromDbError(error);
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

export interface GroupDetail {
  id: string;
  name: string;
  role: "organizer" | "member";
  memberCount: number;
}

/** A group the actor belongs to, or null if they don't. */
export async function getGroup(actor: Actor, groupId: string): Promise<GroupDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(groupId)) return null;
  const [group, role, members] = await Promise.all([
    actor.db.from("groups").select("id, name").eq("id", groupId).maybeSingle(),
    getRole(actor, groupId),
    actor.db.from("group_members").select("user_id", { count: "exact", head: true }).eq("group_id", groupId),
  ]);
  if (group.error) throw fromDbError(group.error);
  if (!group.data || !role) return null;
  return { id: group.data.id, name: group.data.name, role, memberCount: members.count ?? 0 };
}

/** Organizers only: the group's shared invite token. */
export async function getInviteToken(actor: Actor, groupId: string): Promise<string | null> {
  const { data, error } = await actor.db.from("group_invites").select("token").eq("group_id", groupId).maybeSingle();
  if (error) throw fromDbError(error);
  return data?.token ?? null;
}

export interface InvitePreview {
  groupId: string;
  groupName: string;
  alreadyMember: boolean;
  removed: boolean;
  requested: boolean;
}

/** What an invite link is for, shown before joining. */
export async function previewInvite(actor: Actor, token: string): Promise<InvitePreview | null> {
  if (!/^[0-9a-f]{16,128}$/.test(token)) return null;
  const { data, error } = await actor.db.rpc("invite_preview", { p_token: token });
  if (error) throw fromDbError(error);
  const row = data[0];
  return row
    ? { groupId: row.group_id, groupName: row.group_name, alreadyMember: row.already_member, removed: row.removed, requested: row.requested }
    : null;
}
