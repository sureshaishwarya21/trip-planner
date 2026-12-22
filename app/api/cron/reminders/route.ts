import { isAuthorizedCronRequest } from "@/lib/keep-alive";
import { getChannel } from "@/lib/providers/channels";
import { runReminders } from "@/lib/reminders/run";

/**
 * Daily reminder job (vercel.json, 19:17 UTC: late morning across the US).
 * Does nothing until the iMessage channel's keys are set, so reminders switch
 * on with Sendblue.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const channel = getChannel("imessage");
  if (!channel) return Response.json({ ok: true, sent: 0, channel: "off" });
  // Previews and tests may pass ?now= to check quiet hours; production always uses the real time.
  const nowParam = process.env.VERCEL_ENV === "production" ? null : new URL(request.url).searchParams.get("now");
  const now = nowParam && !Number.isNaN(Date.parse(nowParam)) ? new Date(nowParam) : new Date();
  const summary = await runReminders(channel, now);
  return Response.json({ ok: true, ...summary });
}
