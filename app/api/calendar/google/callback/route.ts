import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { dbSpendLog } from "@/lib/agent/spend";
import { getActor } from "@/lib/auth/session";
import { safeNext } from "@/lib/auth/paths";
import { saveCalendarPrefs } from "@/lib/core/availability";
import { saveConnection, syncUser } from "@/lib/calendar/sync";
import { google } from "@/lib/providers/calendar";
import { EVENTS_SCOPE } from "@/lib/providers/calendar/google";
import { appUrl } from "@/lib/url";

const STATE_COOKIE = "gcal_state";

function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Google sends the person back here. Only the browser and person that started can finish. */
export async function GET(req: NextRequest): Promise<Response> {
  const jar = await cookies();
  const raw = jar.get(STATE_COOKIE)?.value;
  jar.delete({ name: STATE_COOKIE, path: "/api/calendar/google" });
  let saved: { state: string; next: string; smart: boolean; uid: string } | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const next = safeNext(saved?.next);
  const back = (status: string) => NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}calendar=${status}`, appUrl()));

  const actor = await getActor();
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state") ?? "";
  if (!actor || !saved || saved.uid !== actor.userId || !sameState(saved.state, state)) return back("failed");
  if (!code) return back("cancelled");
  const g = google();
  if (!g) return back("unavailable");
  try {
    const { refreshToken, scopes } = await g.exchange(code, `${appUrl()}/api/calendar/google/callback`);
    await saveConnection(actor.userId, "google", refreshToken);
    // The smarter read stays on only if the person both asked for it and granted the scope.
    await saveCalendarPrefs(actor, { smartRead: saved.smart && scopes.includes(EVENTS_SCOPE) });
    await syncUser(actor.userId, { spend: dbSpendLog });
  } catch {
    return back("failed");
  }
  return back("connected");
}
