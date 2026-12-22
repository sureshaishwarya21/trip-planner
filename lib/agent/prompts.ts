import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_NAME } from "@/lib/config";

/** Pulls the fenced block under a heading from docs/agent/system-prompt.md, the source of truth. */
export function extractPrompt(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}`);
  if (start === -1) throw new Error(`Prompt "${heading}" not found`);
  const open = markdown.indexOf("```text\n", start);
  const close = markdown.indexOf("\n```", open + 8);
  if (open === -1 || close === -1) throw new Error(`Prompt "${heading}" has no text block`);
  return markdown.slice(open + 8, close).replaceAll("{{APP_NAME}}", APP_NAME).trim();
}

let cache: { reply: string; screen: string; guest: string } | null = null;
export function prompts(): { reply: string; screen: string; guest: string } {
  if (!cache) {
    const md = readFileSync(join(process.cwd(), "docs/agent/system-prompt.md"), "utf8");
    cache = { reply: extractPrompt(md, "Reply prompt"), screen: extractPrompt(md, "Screening prompt"), guest: extractPrompt(md, "Guest prompt") };
  }
  return cache;
}
