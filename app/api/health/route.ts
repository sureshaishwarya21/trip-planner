import { connection } from "next/server";
import { checkAnthropic } from "@/lib/providers/anthropic";
import { createAnonClient } from "@/lib/supabase/server";

/**
 * Preview-only setup check: which Supabase project the deployment uses, that
 * its schema is loaded, and that the Anthropic key works. Returns yes/no
 * answers and the project's public host, nothing secret. Off in production.
 */
export async function GET(): Promise<Response> {
  await connection();
  if (process.env.VERCEL_ENV === "production") return new Response("Not found", { status: 404 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let databaseHost: string | null = null;
  try {
    databaseHost = url ? new URL(url).host : null;
  } catch {}
  const [db, anthropic] = await Promise.all([
    createAnonClient()
      .rpc("keep_alive")
      .then(({ error }) => !error, () => false),
    checkAnthropic(),
  ]);
  return Response.json(
    {
      environment: process.env.VERCEL_ENV ?? "local",
      database_host: databaseHost,
      schema_loaded: db,
      secret_key_set: !!process.env.SUPABASE_SECRET_KEY,
      anthropic_ok: anthropic.ok,
      anthropic_status: anthropic.status,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
