import { isAuthorizedCronRequest } from "@/lib/keep-alive";
import { createAnonClient } from "@/lib/supabase/server";

/**
 * Daily job (see vercel.json) that runs one trivial query so a free-tier
 * Supabase project never pauses for inactivity.
 */
export async function GET(request: Request) {
  if (
    !isAuthorizedCronRequest(
      request.headers.get("authorization"),
      process.env.CRON_SECRET,
    )
  ) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { error } = await createAnonClient().rpc("keep_alive");
  if (error) {
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true });
}
