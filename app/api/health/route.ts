import { connection } from "next/server";
import { configProblems } from "@/lib/config-check";
import { appUrl } from "@/lib/url";
import { checkAnthropic } from "@/lib/providers/anthropic";
import { createAnonClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Setup check: which Supabase project the deployment uses, that its schema
 * is loaded, that the Anthropic key works, and the base URL links are built
 * from. Returns yes/no answers, public hosts, and the name (never the value)
 * of any variable that looks wrong. Nothing secret, so it's on in production
 * too (PM, Dec 22: the release check reads it).
 */
export async function GET(): Promise<Response> {
  await connection();

  const env = process.env;
  const problems = configProblems(env);
  const secret = env.SUPABASE_SECRET_KEY;
  let databaseHost: string | null = null;
  try {
    databaseHost = env.NEXT_PUBLIC_SUPABASE_URL ? new URL(env.NEXT_PUBLIC_SUPABASE_URL.trim()).host : null;
  } catch {
    databaseHost = null;
  }

  let schemaLoaded = false;
  try {
    const { error } = await createAnonClient().rpc("keep_alive");
    schemaLoaded = !error;
    if (error) problems.push(`database said: ${error.code ?? "error"}`);
  } catch (e) {
    problems.push(`database client failed: ${(e as Error).name}`);
  }
  // Table access for the server's own key: a zero-row read, so no data comes back.
  let tablesReadable = false;
  try {
    const { error, status } = await createAdminClient().from("group_members").select("user_id").limit(0);
    tablesReadable = !error;
    if (error) problems.push(`table access: HTTP ${status} ${error.code ?? ""} ${(error.message ?? "").slice(0, 120)} ${(error as { hint?: string }).hint?.slice(0, 120) ?? ""}`.trim());
  } catch (e) {
    problems.push(`admin client failed: ${(e as Error).name}`);
  }
  // Whether the user IDs in ADMIN_USER_IDS exist in this project (counts only, never the IDs),
  // so a value copied from the other Supabase project shows up here.
  const adminIds = (env.ADMIN_USER_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  let adminFound = 0;
  for (const id of adminIds.slice(0, 10)) {
    const { data } = await createAdminClient().auth.admin.getUserById(id).catch(() => ({ data: { user: null } }));
    if (data.user) adminFound += 1;
  }
  if (adminIds.length && adminFound < adminIds.length) problems.push("ADMIN_USER_IDS lists a user this project doesn't have");

  const anthropic = await checkAnthropic();
  if (anthropic.problem) problems.push(anthropic.problem);

  return Response.json(
    {
      environment: env.VERCEL_ENV ?? "local",
      base_url: appUrl(env),
      database_host: databaseHost,
      supabase_project_ref: databaseHost?.endsWith(".supabase.co") ? databaseHost.split(".")[0] : null,
      admin_user_ids: { listed: adminIds.length, found_in_this_project: adminFound },
      schema_loaded: schemaLoaded,
      tables_readable: tablesReadable,
      secret_key_set: !!secret,
      anthropic_ok: anthropic.ok,
      anthropic_status: anthropic.status,
      texting_line_set: !!env.MESSAGING_FROM_NUMBER,
      problems,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
