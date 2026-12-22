/**
 * Scripted agent turns for e2e runs. Requests that carry a tool list are
 * agent calls; the reply depends on the person's message, or, after a tool
 * ran, on which tool it was. Tool call ids carry the tool name.
 */
type Block = { type: string; text?: string; tool_use_id?: string; is_error?: boolean; content?: unknown };
type Body = { model: string; tools?: unknown[]; messages: { role: string; content: Block[] | string }[] };

const call = (name: string, input: unknown) => ({ type: "tool_use", id: `toolu_${name}_${Math.random().toString(36).slice(2, 8)}`, name, input });
const say = (text: string) => ({ type: "text", text });

export function agentTurn(body: Body) {
  const last = body.messages.at(-1)!;
  const blocks = typeof last.content === "string" ? [{ type: "text", text: last.content }] : last.content;
  if (JSON.stringify(body.messages[0]).includes("mode: guest_planning")) return guestTurn(blocks);
  const result = blocks.find((b) => b.type === "tool_result");
  if (result) {
    const tool = result.tool_use_id!.split("_").slice(1, -1).join("_");
    if (result.is_error) return reply([say(`That didn't work: ${JSON.stringify(result.content)}`)]);
    if (tool === "start_trip" && JSON.stringify(result.content).includes("Spring break trip")) {
      return reply([say("Starting a draft: 15 people, spring break, deciding between Tulum, Miami and Puerto Rico. Where is everyone coming from?")]);
    }
    if (tool === "compare_listings") return reply([say("Here are both places side by side. Everyone can pick one on the group page.")]);
    if (tool === "start_trip") return reply([say("Your trip is started. Who's coming? Send names and numbers.")]);
    if (tool === "save_setup_answers") return reply([say("You're all set, Sam. Text me anytime to change something.")]);
    const data = (() => {
      try {
        const c = result.content;
        return JSON.parse(typeof c === "string" ? c : Array.isArray(c) ? (c as { text?: string }[]).map((x) => x.text ?? "").join("") : "{}");
      } catch {
        return {};
      }
    })();
    if (tool === "import_booking") return reply([say(`${data.summary}. Reply YES to save it, or tell me what to fix.`)]);
    if (tool === "confirm_booking") return reply([say(`Saved: ${data.saved}.`)]);
    if (tool === "send_setup_link") return reply([say("Thanks. Open your setup page, add the private details there, and tap Confirm.")]);
    return reply([say("Done.")]);
  }
  const text = blocks.map((b) => b.text ?? "").join("\n");
  const message = text.slice(text.indexOf("<message>"));
  if (/Your reservation at/.test(message)) return reply([call("import_booking", {})], "tool_use");
  if (/<message>\s*YES\s*<\/message>/.test(message)) return reply([call("confirm_booking", {})], "tool_use");
  if (/airbnb\.com\/rooms/i.test(message)) {
    return reply([call("compare_listings", { urls: [...message.matchAll(/https:\/\/\S+?(?=[\s<]|$)/g)].map((m) => m[0]) })], "tool_use");
  }
  if (/spring break/i.test(message)) {
    return reply([call("start_trip", { name: "Spring break trip", season: "spring break", group_size: 15, candidates: ["Tulum", "Miami", "Puerto Rico"] })], "tool_use");
  }
  if (/plan a trip/i.test(message)) return reply([call("start_trip", { name: "Lake weekend", start_date: "2027-03-05", end_date: "2027-03-07", budget_per_person: 300 })], "tool_use");
  if (/I'm Sam/i.test(message)) {
    return reply(
      [call("save_setup_answers", { display_name: "Sam", home_airports: ["SFO"], dietary: [], pace: "chill", paying_for: "self" })],
      "tool_use",
    );
  }
  return reply([say("Hi! I can start a trip or get you set up for one.")]);
}

/** The guest planner at /try (docs/specs/guest-planner.md). */
function guestTurn(blocks: Block[]) {
  const result = blocks.find((b) => b.type === "tool_result");
  if (result) {
    const tool = result.tool_use_id!.split("_").slice(1, -1).join("_");
    if (tool === "flight_links") {
      return reply([say("Starting a draft: Lisbon from New York. JFK and EWR both fly direct; book 2 to 6 months out, and round trips usually run about $600 to $900 (an estimate).")], "end_turn", "claude-haiku-5-5");
    }
    if (tool === "update_draft") return reply([say("Paris, Jan 15 to 18, with Aayush. Where is everyone flying from?")], "end_turn", "claude-haiku-5-5");
    if (tool === "stay_links") return reply([say("I can't book places, but here are Airbnb and Vrbo searches for your dates and group. Paste links to places you like and I'll put them side by side.")], "end_turn", "claude-haiku-5-5");
    if (tool === "compare_listings") return reply([say("Here they are side by side. Once you sign in, your group can vote.")], "end_turn", "claude-haiku-5-5");
    if (tool === "sign_in_to_continue") return reply([say("Nothing goes out until you sign in. Signing in is free and your plan comes with you.")], "end_turn", "claude-haiku-5-5");
    return reply([say("Done.")], "end_turn", "claude-haiku-5-5");
  }
  const text = blocks.map((b) => b.text ?? "").join("\n");
  const message = text.slice(text.indexOf("<message>"));
  if (/airbnb\.com\/rooms/i.test(message)) {
    return reply([call("compare_listings", { urls: [...message.matchAll(/https:\/\/\S+?(?=[\s<]|$)/g)].map((m) => m[0]) })], "tool_use", "claude-haiku-5-5");
  }
  if (/book us/i.test(message)) return reply([call("stay_links", { guests: 6 })], "tool_use", "claude-haiku-5-5");
  if (/lisbon/i.test(message)) {
    return reply(
      [call("flight_links", { to: "LIS", from: ["JFK", "EWR"], depart: "2027-03-12", return: "2027-03-19" }), call("update_draft", { destination: "Lisbon", origins: ["New York"], start_date: "2027-03-12", end_date: "2027-03-19" })],
      "tool_use",
      "claude-haiku-5-5",
    );
  }
  if (/paris/i.test(message)) {
    return reply(
      [
        call("update_draft", { destination: "Paris", start_date: "2027-01-15", end_date: "2027-01-18" }),
        call("add_people", { people: [{ name: "Aayush", phone: "408 555 0123" }] }),
      ],
      "tool_use",
      "claude-haiku-5-5",
    );
  }
  if (/text everyone|invite/i.test(message)) return reply([call("sign_in_to_continue", {})], "tool_use", "claude-haiku-5-5");
  return reply([say("Hi! Where are you thinking of going, and who's coming?")], "end_turn", "claude-haiku-5-5");
}

function reply(content: unknown[], stopReason = "end_turn", model = "claude-sonnet-5-5") {
  return {
    id: "msg_agent_test",
    type: "message",
    role: "assistant",
    model,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    stop_details: null,
    usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}
