import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { getActor } from "@/lib/auth/session";
import { safeNext } from "@/lib/auth/paths";
import { splitwise } from "@/lib/providers/splitwise";
import { saveSplitwiseConnection } from "@/lib/splitwise/sync";
import { appUrl } from "@/lib/url";

const STATE_COOKIE = "sw_state";

function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Splitwise sends the person back here. Only the browser and person that started can finish. */
export async function GET(req: NextRequest): Promise<Response> {
  const jar = await cookies();
  const raw = jar.get(STATE_COOKIE)?.value;
  jar.delete({ name: STATE_COOKIE, path: "/api/splitwise" });
  let saved: { state: string; next: string; uid: string } | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const next = safeNext(saved?.next);
  const back = (status: string) => NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}splitwise=${status}`, appUrl()));
  const actor = await getActor();
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state") ?? "";
  if (!actor || !saved || saved.uid !== actor.userId || !sameState(saved.state, state)) return back("failed");
  if (!code) return back("cancelled");
  const sw = splitwise();
  if (!sw) return back("unavailable");
  try {
    const { accessToken } = await sw.exchange(code, `${appUrl()}/api/splitwise/callback`);
    await saveSplitwiseConnection(actor.userId, accessToken, sw);
  } catch {
    return back("failed");
  }
  return back("connected");
}
