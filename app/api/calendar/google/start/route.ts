import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { getActor } from "@/lib/auth/session";
import { safeNext, signInPath } from "@/lib/auth/paths";
import { google } from "@/lib/providers/calendar";
import { appUrl } from "@/lib/url";

const STATE_COOKIE = "gcal_state";

/** Starts Google Calendar connect. The state ties the callback to this browser and this person. */
export async function GET(req: NextRequest): Promise<Response> {
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL(signInPath(next), appUrl()));
  const g = google();
  if (!g) return NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}calendar=unavailable`, appUrl()));
  const smart = req.nextUrl.searchParams.get("smart") === "1";
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set(STATE_COOKIE, JSON.stringify({ state, next, smart, uid: actor.userId }), {
    httpOnly: true,
    secure: appUrl().startsWith("https://"),
    sameSite: "lax",
    path: "/api/calendar/google",
    maxAge: 600,
  });
  return NextResponse.redirect(g.authUrl({ state, redirectUri: `${appUrl()}/api/calendar/google/callback`, smartRead: smart }));
}
