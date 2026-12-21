import "server-only";
import { costMicroUsd } from "@/lib/agent/cost";
import { AGENT_DAILY_RUNS_PER_GROUP, AGENT_DAILY_RUNS_PER_PERSON, APP_NAME, MONTHLY_SPEND_CEILING_MICROUSD } from "@/lib/config";
import { getChannel } from "@/lib/providers/channels";
import { createAdminClient } from "@/lib/supabase/admin";

export type Cap = "person_daily" | "group_daily" | "monthly";
export type RunKind = "chat" | "import" | "questions" | "calendar" | "suggestions" | "itinerary";

/** The cost log (agent_runs) is server-only: no user can read or write it. */
export interface SpendLog {
  /** The first cap this call would break, or null if it may go ahead. */
  capReached(groupId: string | null, userId: string): Promise<Cap | null>;
  record(row: { groupId: string | null; userId: string; channel: "webchat" | "imessage"; model: string; input: number; cachedInput: number; output: number; kind?: RunKind }): Promise<void>;
  /** Called when a cap stops someone; tells the group's organizers once a day per cap. */
  capHit(cap: Cap, groupId: string | null, userId: string): Promise<void>;
}

const dayAgo = () => new Date(Date.now() - 24 * 3600 * 1000).toISOString();
const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
};

/** Everyone's model spend this calendar month, in microdollars. */
export async function monthSpendMicroUsd(): Promise<number> {
  const { data, error } = await createAdminClient().from("agent_runs").select("cost_microusd").gte("created_at", monthStart());
  if (error) throw error;
  return (data ?? []).reduce((sum, r) => sum + Number(r.cost_microusd), 0);
}

export const dbSpendLog: SpendLog = {
  async capReached(groupId, userId) {
    const admin = createAdminClient();
    if ((await monthSpendMicroUsd()) >= MONTHLY_SPEND_CEILING_MICROUSD) return "monthly";
    const person = await admin.from("agent_runs").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", dayAgo());
    if (person.error) throw person.error;
    if ((person.count ?? 0) >= AGENT_DAILY_RUNS_PER_PERSON) return "person_daily";
    if (groupId) {
      const group = await admin.from("agent_runs").select("id", { count: "exact", head: true }).eq("group_id", groupId).gte("created_at", dayAgo());
      if (group.error) throw group.error;
      if ((group.count ?? 0) >= AGENT_DAILY_RUNS_PER_GROUP) return "group_daily";
    }
    return null;
  },
  async record(r) {
    const { error } = await createAdminClient().from("agent_runs").insert({
      group_id: r.groupId,
      user_id: r.userId,
      channel: r.channel,
      model: r.model,
      kind: r.kind ?? "chat",
      input_tokens: r.input,
      cached_input_tokens: r.cachedInput,
      output_tokens: r.output,
      cost_microusd: costMicroUsd(r.model, r),
    });
    if (error) console.error("Agent cost log failed", { code: error.code });
  },
  async capHit(cap, groupId, userId) {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("spend_alerts")
      .upsert({ group_id: groupId, user_id: cap === "person_daily" ? userId : null, cap }, { onConflict: "group_id,user_id,cap,day", ignoreDuplicates: true })
      .select("cap");
    if (error || !data?.length || !groupId) return;
    await notifyOrganizers(groupId, cap);
  },
};

/** The friendly reply when a cap stops a message. */
export function capMessage(cap: Cap): string {
  if (cap === "monthly") return `${APP_NAME} is taking a break for the rest of the month. Your organizer knows. You can still use the web pages in the meantime.`;
  return "I've hit my limit for today. Try again tomorrow, or use the web page in the meantime. Your organizer knows.";
}

/**
 * Texts the group's organizers who have texted this number before and haven't
 * opted out. Never a cold text; organizers also see it on the dashboard.
 */
async function notifyOrganizers(groupId: string, cap: Cap): Promise<void> {
  const channel = getChannel("imessage");
  if (!channel) return;
  const admin = createAdminClient();
  const { data: orgs } = await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("role", "organizer");
  const ids = (orgs ?? []).map((o) => o.user_id);
  if (!ids.length) return;
  const { data: phones } = await admin.from("channel_identities").select("external_id").eq("channel", "imessage").in("user_id", ids);
  const text =
    cap === "monthly"
      ? `Heads up: ${APP_NAME} reached this month's spending limit, so it's pausing chat replies until next month. The web pages still work.`
      : cap === "group_daily"
        ? `Heads up: your trip reached ${APP_NAME}'s chat limit for today. Friends who text now are asked to try again tomorrow or use the web page.`
        : `Heads up: one person on your trip reached ${APP_NAME}'s daily chat limit and was asked to try again tomorrow or use the web page.`;
  for (const p of phones ?? []) await channel.sendPrivate(p.external_id, text).catch(() => {});
}
