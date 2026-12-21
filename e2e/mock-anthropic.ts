import { createServer, type Server } from "node:http";
import { fixtureFor, messageResponse } from "../tests/fixtures/imports";
import { agentTurn } from "./mock-agent";

export const MOCK_ANTHROPIC_PORT = 54399;
const outbox: Record<string, unknown>[] = [];

/**
 * Stands in for the Anthropic API during e2e runs. The dev server is started
 * with ANTHROPIC_BASE_URL pointing here, so no test ever reaches the real API.
 * Pasted text that matches a fixture gets that fixture's extraction; anything
 * else gets a 500, which the app must turn into an empty form. Agent calls
 * (requests with tools) get scripted turns from mock-agent.ts.
 */
export default async function globalSetup() {
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.method === "GET" && req.url?.startsWith("/v1/models/")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ type: "model", id: req.url.split("/").pop(), display_name: "mock", created_at: "2026-01-01T00:00:00Z" }));
        return;
      }
      // The iMessage provider: record sends, and list them for tests.
      if (req.url?.startsWith("/sendblue/")) {
        if (req.method === "POST") outbox.push(JSON.parse(body));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(req.method === "POST" ? { status: "QUEUED" } : outbox));
        return;
      }
      let parsed: { tools?: unknown[] } | null = null;
      try {
        parsed = JSON.parse(body);
      } catch {}
      if (parsed?.tools) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(agentTurn(parsed as Parameters<typeof agentTurn>[0])));
        return;
      }
      const fixture = fixtureFor(body);
      if (!fixture) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "mock" } }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(messageResponse(fixture.model)));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(MOCK_ANTHROPIC_PORT, "127.0.0.1", resolve);
  });
  return () => new Promise<void>((resolve) => server.close(() => resolve()));
}
