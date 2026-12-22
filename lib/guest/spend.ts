import "server-only";
import { costMicroUsd } from "@/lib/agent/cost";
import { monthSpendMicroUsd } from "@/lib/agent/spend";
import { limitsFor } from "@/lib/agent/limits";
import { GUEST_MONTHLY_BUDGET_MICROUSD } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

/** Guest model spend: its own budget inside the app pause, logged in agent_runs with guest = true. */
export interface GuestSpendLog {
  /** True when guests may not get another reply this month (guest budget or the app pause used up). */
  budgetUsed(): Promise<boolean>;
  record(row: { sessionId: string; model: string; input: number; cachedInput: number; output: number }): Promise<void>;
}

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
};

/** All guests' model spend this calendar month, in microdollars. */
export async function guestMonthSpendMicroUsd(): Promise<number> {
  const { data, error } = await createAdminClient().from("agent_runs").select("cost_microusd").eq("guest", true).gte("created_at", monthStart());
  if (error) throw error;
  return (data ?? []).reduce((sum, r) => sum + Number(r.cost_microusd), 0);
}

export const dbGuestSpendLog: GuestSpendLog = {
  async budgetUsed() {
    const [guests, all] = await Promise.all([guestMonthSpendMicroUsd(), monthSpendMicroUsd()]);
    return guests >= GUEST_MONTHLY_BUDGET_MICROUSD || all >= limitsFor(null).appPauseMicroUsd;
  },
  async record(r) {
    const { error } = await createAdminClient().from("agent_runs").insert({
      group_id: null,
      user_id: null,
      guest: true,
      guest_session_id: r.sessionId,
      channel: "webchat",
      model: r.model,
      kind: "chat",
      input_tokens: r.input,
      cached_input_tokens: r.cachedInput,
      output_tokens: r.output,
      cost_microusd: costMicroUsd(r.model, r),
    });
    if (error) console.error("Guest cost log failed", { code: error.code });
  },
};
