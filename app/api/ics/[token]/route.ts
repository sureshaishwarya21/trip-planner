import { connection } from "next/server";
import { buildIcs, type FeedRow, type ItineraryFeedRow } from "@/lib/calendar/ics-feed";
import { APP_NAME } from "@/lib/config";
import { createAnonClient } from "@/lib/supabase/server";

/** The trip's read-only calendar feed, by its unguessable token. Subscribe from any calendar app. */
export async function GET(_req: Request, ctx: RouteContext<"/api/ics/[token]">): Promise<Response> {
  await connection();
  const { token } = await ctx.params;
  const clean = token.replace(/\.ics$/, "");
  if (!/^[0-9a-f]{64}$/.test(clean)) return new Response("Not found", { status: 404 });
  const { data, error } = await createAnonClient().rpc("trip_feed", { p_token: clean });
  if (error || !data?.length) return new Response("Not found", { status: 404 });
  const plan = await createAnonClient().rpc("trip_feed_itinerary", { p_token: clean });
  return new Response(buildIcs(data as FeedRow[], APP_NAME, (plan.data ?? []) as ItineraryFeedRow[]), {
    headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=900", "x-robots-tag": "noindex" },
  });
}
