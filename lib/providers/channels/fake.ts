import type { Fetch } from "@/lib/providers/channels/types";

export interface SentRequest {
  url: string;
  body: Record<string, unknown>;
}

/**
 * A fetch that records what the Sendblue adapter would send and answers like
 * the provider. Tests build the real adapter on top of it, so they exercise
 * the same request code production uses. Contact cards are served from `files`.
 */
export function recordingFetch(files: Record<string, { type: string; body: string }> = {}): Fetch & { sent: SentRequest[] } {
  const sent: SentRequest[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    if (!init?.method || init.method === "GET") {
      const file = files[url];
      return file ? new Response(file.body, { headers: { "content-type": file.type } }) : new Response("not found", { status: 404 });
    }
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json({ status: "QUEUED" });
  }) as Fetch & { sent: SentRequest[] };
  f.sent = sent;
  return f;
}
