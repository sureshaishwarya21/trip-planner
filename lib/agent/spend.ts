import "server-only";
import { AGENT_DAILY_RUNS_PER_GROUP } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

/** The cost log (agent_runs) is server-only: no user can read or write it. */
export interface SpendLog {
  runsToday(groupId: string | null, userId: string): Promise<number>;
  record(row: { groupId: string | null; userId: string; channel: "webchat" | "imessage"; model: string; input: number; cachedInput: number; output: number }): Promise<void>;
}

export const dbSpendLog: SpendLog = {
  async runsToday(groupId, userId) {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    let q = createAdminClient().from("agent_runs").select("id", { count: "exact", head: true }).gte("created_at", since);
    q = groupId ? q.eq("group_id", groupId) : q.is("group_id", null).eq("user_id", userId);
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  },
  async record(r) {
    const { error } = await createAdminClient().from("agent_runs").insert({
      group_id: r.groupId,
      user_id: r.userId,
      channel: r.channel,
      model: r.model,
      input_tokens: r.input,
      cached_input_tokens: r.cachedInput,
      output_tokens: r.output,
    });
    if (error) console.error("Agent cost log failed", { code: error.code });
  },
};

/** Model calls allowed per group (or per person with no group yet) in 24 hours. */
export const DAILY_CAP = AGENT_DAILY_RUNS_PER_GROUP;
