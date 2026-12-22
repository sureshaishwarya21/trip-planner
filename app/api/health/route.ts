import { connection } from "next/server";
import { configProblems } from "@/lib/config-check";
import { checkAnthropic } from "@/lib/providers/anthropic";
import { createAnonClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Preview-only setup check: which Supabase project the deployment uses, that
 * its schema is loaded, and that the Anthropic key works. Returns yes/no
 * answers, the project's public host, and the name (never the value) of any
 * variable that looks wrong. Off in production.
 */
export async function GET(): Promise<Response> {
  await connection();
  if (process.env.VERCEL_ENV === "production") return new Response("Not found", { status: 404 });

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
  const anthropic = await checkAnthropic();
  if (anthropic.problem) problems.push(anthropic.problem);

  return Response.json(
    {
      environment: env.VERCEL_ENV ?? "local",
      database_host: databaseHost,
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
