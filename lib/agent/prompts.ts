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

/** The playbook's version line, recorded with every eval score. */
export function playbookVersion(playbook: string): string {
  return playbook.split("\n")[0].trim();
}

type Prompts = { reply: string; screen: string; guest: string; playbook: string };
let cache: Prompts | null = null;
/** The prompts, with the planner playbook (docs/agent/planner-playbook.md) appended to both chat prompts. */
export function prompts(): Prompts {
  if (!cache) {
    const md = readFileSync(join(process.cwd(), "docs/agent/system-prompt.md"), "utf8");
    const playbook = extractPrompt(readFileSync(join(process.cwd(), "docs/agent/planner-playbook.md"), "utf8"), "Playbook");
    cache = {
      reply: `${extractPrompt(md, "Reply prompt")}\n\n${playbook}`,
      screen: extractPrompt(md, "Screening prompt"),
      guest: `${extractPrompt(md, "Guest prompt")}\n\n${playbook}`,
      playbook,
    };
  }
  return cache;
}
