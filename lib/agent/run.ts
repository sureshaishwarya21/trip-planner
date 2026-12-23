import { guardPrivateQuestions } from "@/lib/agent/privacy-guard";
import { markMentioned } from "@/lib/core/preferences";
import { completeFlightLinks } from "@/lib/agent/flight-links-tool";
import { withBookingHonesty } from "@/lib/agent/lodging-tool";
import { maskContacts } from "@/lib/agent/mask";
import "server-only";
import { type AgentContext, buildContext, renderContext } from "@/lib/agent/context";
import type { Block, ModelClient, ModelMessage } from "@/lib/agent/model";
import { prompts } from "@/lib/agent/prompts";
import { capMessage, type SpendLog } from "@/lib/agent/spend";
import { modelTailor } from "@/lib/agent/tailor";
import type { Extractor } from "@/lib/core/imports";
import { extractBooking } from "@/lib/providers/anthropic";
import type { Tailor } from "@/lib/core/questions";
import { setupOpening } from "@/lib/agent/templates";
import { type Attachment, TOOL_SPECS, runTool } from "@/lib/agent/tools";
import { AGENT_MAX_TOOL_ROUNDS } from "@/lib/config";
import type { Actor } from "@/lib/core/actor";
import { fromDbError } from "@/lib/core/actor";

// Room for a pasted booking confirmation; longer pastes belong in the web import form (spec section 8).
export const MAX_MESSAGE_CHARS = 20_000;

export interface AgentReply {
  text: string;
  attachments: Attachment[];
  /** Code guards that changed the reply this turn (for evals and logs). */
  guards?: string[];
}

export interface RunDeps {
  model: ModelClient;
  spend: SpendLog;
  /** Tailors trip questions; defaults to the model-backed tailor. Tests pass their own. */
  tailor?: Tailor | null;
  /** Reads pasted bookings; defaults to the import model. Tests pass their own; null turns imports by text off. */
  extract?: Extractor | null;
  /** For tests; defaults to the prompt file. */
  systemPrompt?: string;
  today?: string;
}

/**
 * Handles one message in a private conversation (web chat or an iMessage
 * 1:1 thread). Everything runs as the sender, so row-level security applies
 * to every tool. The person's words are sent to the model and not stored;
 * only the agent's own reply is kept, as conversation state.
 */
export async function handlePrivateMessage(
  actor: Actor,
  input: { channel: "webchat" | "imessage"; text: string; groupId?: string | null },
  deps: RunDeps,
): Promise<AgentReply> {
  const text = input.text.trim().slice(0, MAX_MESSAGE_CHARS);
  if (!text) return { text: "Send me a message and I'll help.", attachments: [] };

  const { data: thread, error } = await actor.db
    .from("agent_threads")
    .select("group_id, last_agent_message")
    .eq("channel", input.channel)
    .eq("user_id", actor.userId)
    .maybeSingle();
  if (error) throw fromDbError(error);

  let focusGroupId = input.groupId ?? thread?.group_id ?? null;
  let ctx = await buildContext(actor, { channel: input.channel, focusGroupId, lastAgentMessage: thread?.last_agent_message ?? null });
  focusGroupId = ctx.group?.id ?? null;

  const cap = await deps.spend.capReached(focusGroupId, actor.userId);
  if (cap) {
    await deps.spend.capHit(cap, focusGroupId, actor.userId);
    return { text: capMessage(cap), attachments: [] };
  }

  const attachments: Attachment[] = [];
  const firstSetupMessage = ctx.mode === "friend_setup" && thread?.group_id !== focusGroupId;
  const reply = await runLoop(actor, ctx, text, deps, attachments, (gid) => {
    focusGroupId = gid;
  }, async () => {
    ctx = await buildContext(actor, { channel: input.channel, focusGroupId, lastAgentMessage: ctx.lastAgentMessage });
    return ctx;
  });

  // The opening of a friend's setup is fixed text, so the private-details line is always there.
  const opening = firstSetupMessage && ctx.trip ? `${setupOpening({ firstName: (ctx.senderName || ctx.draft.display_name || "").trim().split(/\s+/)[0] || null, tripName: ctx.trip.name })}\n\n` : "";
  attachments.push(...completeFlightLinks(attachments, text, { to: ctx.trip?.destination_airport, depart: ctx.trip?.start_date, ret: ctx.trip?.end_date }));
  // Only the model's words are guarded; the fixed setup opening is the app's own text.
  const guarded = guardPrivateQuestions(reply);
  // Reused preferences are said once, by code, so the line is always there and never repeated (PM, Dec 23).
  const usual = ctx.trip && ctx.usual ? ctx.usual : null;
  const body = usual ? `${guarded.text.trim()}\n\n${usual.line}` : guarded.text;
  const finalText = maskContacts(withBookingHonesty(`${opening}${body}`.trim(), attachments));
  if (usual && ctx.trip) await markMentioned(actor, ctx.trip.id, usual.prefs);

  const { error: saveError } = await actor.db.from("agent_threads").upsert(
    {
      channel: input.channel,
      user_id: actor.userId,
      group_id: focusGroupId,
      last_agent_message: finalText.slice(0, 2000),
    },
    { onConflict: "channel,user_id" },
  );
  if (saveError) throw fromDbError(saveError);
  return { text: finalText, attachments, ...(guarded.fired ? { guards: ["private_question"] } : {}) };
}

async function runLoop(
  actor: Actor,
  initial: AgentContext,
  text: string,
  deps: RunDeps,
  attachments: Attachment[],
  setGroup: (groupId: string) => void,
  refresh: () => Promise<AgentContext>,
): Promise<string> {
  let ctx = initial;
  const today = deps.today ?? new Date().toISOString().slice(0, 10);
  const system = deps.systemPrompt ?? prompts().reply;
  const messages: ModelMessage[] = [
    { role: "user", content: [{ type: "text", text: `${renderContext(ctx, today)}\n\n<message>\n${text}\n</message>` }] },
  ];

  for (let round = 0; round <= AGENT_MAX_TOOL_ROUNDS; round++) {
    const response = await deps.model({ system, tools: TOOL_SPECS, messages });
    await deps.spend.record({ groupId: ctx.group?.id ?? null, userId: actor.userId, channel: ctx.channel, model: response.model, ...response.usage });

    if (response.stopReason === "refusal") return "Sorry, I can't help with that one.";
    const toolCalls = response.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use");
    if (response.stopReason !== "tool_use" || toolCalls.length === 0) return textOf(response.content) || "Done.";
    if (round === AGENT_MAX_TOOL_ROUNDS) break;

    messages.push({ role: "assistant", content: response.content });
    const results: Block[] = [];
    for (const call of toolCalls) {
      let groupChanged = false;
      const r = await runTool(
        {
          actor,
          ctx,
          userText: text,
          tailor: deps.tailor === null ? undefined : (deps.tailor ?? modelTailor(actor.userId, deps.spend, ctx.channel)),
          extract: deps.extract === null ? undefined : (deps.extract ?? ((t: string) => extractBooking(t))),
          attach: (a) => attachments.push(a),
          setGroup: (gid) => {
            setGroup(gid);
            groupChanged = true;
          },
        },
        call.name,
        call.input,
      );
      results.push({ type: "tool_result", tool_use_id: call.id, content: r.content, is_error: r.isError });
      // Later tools in this turn see the trip, group, and draft as they are now.
      if (groupChanged || !r.isError) ctx = await refresh();
    }
    messages.push({ role: "user", content: results });
  }
  return "That took more steps than I can do in one go. Could you try again, one thing at a time?";
}

function textOf(content: Block[]): string {
  return content
    .filter((b): b is Extract<Block, { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}
