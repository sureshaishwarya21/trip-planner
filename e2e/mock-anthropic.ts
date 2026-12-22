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
      // Maps (Geoapify shape) and weather (Open-Meteo shape) for the "Around the trip" card.
      const json = (v: unknown) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(v));
      };
      if (req.url?.startsWith("/v1/geocode/search")) return json({ results: [{ lat: 39.17, lon: -120.14, formatted: "Tahoe City, CA, United States" }] });
      if (req.url?.startsWith("/v2/places")) {
        const kind = new URL(req.url, "http://x").searchParams.get("categories") ?? "";
        const name = kind.startsWith("natural") ? "Emerald Bay State Park" : kind.startsWith("catering") ? "Fire Sign Cafe" : "Gatekeeper's Museum";
        return json({ features: [{ properties: { name, lat: 39.1, lon: -120.15, address_line2: "Tahoe City, CA" } }] });
      }
      if (req.url?.startsWith("/v1/routing")) return json({ features: [{ properties: { time: 1260, distance: 18000 } }] });
      if (req.url?.startsWith("/v1/archive") || req.url?.startsWith("/v1/forecast")) {
        const q = new URL(req.url, "http://x").searchParams;
        const days: string[] = [];
        for (let t = Date.parse(`${q.get("start_date")}T00:00:00Z`); t <= Date.parse(`${q.get("end_date")}T00:00:00Z`); t += 86_400_000) days.push(new Date(t).toISOString().slice(0, 10));
        return json({ daily: { time: days, temperature_2m_max: days.map(() => 38), temperature_2m_min: days.map(() => 19), precipitation_sum: days.map(() => 0), snowfall_sum: days.map(() => 4), weather_code: days.map(() => 73) } });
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
      if (body.includes("<trip_for_itinerary>")) {
        const start = /\\"start\\":\\"(\d{4}-\d{2}-\d{2})\\"/.exec(body)?.[1] ?? "2027-01-29";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(messageResponse({ items: [
          { day: start, start_time: "16:00", title: "Check in and groceries", details: null, place: null },
          { day: start, start_time: "19:00", title: "Pizza night at the cabin", details: "Cook together", place: null },
        ] })));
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
