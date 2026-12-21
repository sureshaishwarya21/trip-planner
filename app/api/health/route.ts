import { connection } from "next/server";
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

  const problems: string[] = [];
  const env = process.env;
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  let databaseHost: string | null = null;
  if (!url) problems.push("NEXT_PUBLIC_SUPABASE_URL missing");
  else {
    try {
      const u = new URL(url.trim());
      databaseHost = u.host;
      if (env.VERCEL && (u.protocol !== "https:" || !u.host.endsWith(".supabase.co"))) problems.push("NEXT_PUBLIC_SUPABASE_URL should look like https://<ref>.supabase.co");
      if (url !== url.trim()) problems.push("NEXT_PUBLIC_SUPABASE_URL has spaces or a line break around it");
    } catch {
      problems.push("NEXT_PUBLIC_SUPABASE_URL isn't a URL");
    }
  }
  const pub = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!pub) problems.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY missing");
  else if (!pub.trim().startsWith("sb_publishable_")) problems.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY should start with sb_publishable_");
  const secret = env.SUPABASE_SECRET_KEY;
  if (!secret) problems.push("SUPABASE_SECRET_KEY missing");
  else if (!secret.trim().startsWith("sb_secret_")) problems.push("SUPABASE_SECRET_KEY should start with sb_secret_");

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
      problems,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
