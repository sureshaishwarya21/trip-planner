import { isAuthorizedCronRequest } from "@/lib/keep-alive";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/server";

/**
 * Daily job (see vercel.json) that runs one trivial query so a free-tier
 * Supabase project never pauses for inactivity, then applies the waitlist
 * retention rules (waitlist_purge) and deletes guest sessions nobody has used
 * for 24 hours (guest_purge). It shares this job because the Hobby plan's
 * cron slots are already used.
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
  const purge = await createAdminClient().rpc("waitlist_purge");
  if (purge.error) {
    return Response.json({ ok: false, waitlist: "purge failed" }, { status: 500 });
  }
  const guests = await createAdminClient().rpc("guest_purge");
  if (guests.error) {
    return Response.json({ ok: false, guests: "purge failed" }, { status: 500 });
  }
  return Response.json({ ok: true, waitlistDeleted: purge.data, guestSessionsDeleted: guests.data });
}
