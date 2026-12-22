import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { getActor } from "@/lib/auth/session";
import { safeNext, signInPath } from "@/lib/auth/paths";
import { splitwise } from "@/lib/providers/splitwise";
import { appUrl } from "@/lib/url";

const STATE_COOKIE = "sw_state";

/** Starts Splitwise connect. The state ties the callback to this browser and this person. */
export async function GET(req: NextRequest): Promise<Response> {
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL(signInPath(next), appUrl()));
  const sw = splitwise();
  if (!sw) return NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}splitwise=unavailable`, appUrl()));
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set(STATE_COOKIE, JSON.stringify({ state, next, uid: actor.userId }), {
    httpOnly: true,
    secure: appUrl().startsWith("https://"),
    sameSite: "lax",
    path: "/api/splitwise",
    maxAge: 600,
  });
  return NextResponse.redirect(sw.authUrl({ state, redirectUri: `${appUrl()}/api/splitwise/callback` }));
}
