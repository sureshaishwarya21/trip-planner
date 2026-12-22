import { clientIp, signUp } from "@/lib/waitlist/signup";

/**
 * POST /api/waitlist: the landing page's "text me when it's ready" form.
 * The only writer of waitlist_signups. Body: { phone, consent, website, elapsedMs }.
 */
export async function POST(request: Request): Promise<Response> {
  if (Number(request.headers.get("content-length") ?? 0) > 2000) return Response.json({ ok: false, error: "server" }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "server" }, { status: 400 });
  }
  const result = await signUp(
    { phone: body.phone, consent: body.consent, website: body.website, elapsedMs: body.elapsedMs, ip: clientIp(request.headers) },
    { salt: process.env.WAITLIST_HASH_SALT },
  );
  const status = result.ok ? 200 : result.error === "rate_limited" ? 429 : result.error === "server" ? 500 : 400;
  return Response.json(result, { status, headers: { "cache-control": "no-store" } });
}
