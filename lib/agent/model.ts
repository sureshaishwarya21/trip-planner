/**
 * A vendor-neutral view of one model call, so the agent loop and its tests
 * never touch a vendor SDK. The Anthropic adapter implements ModelClient.
 */
export type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean }
  /** Any other block (thinking, progress updates), passed back to the model unchanged. */
  | { type: "other"; raw: unknown };

export interface ModelMessage {
  role: "user" | "assistant";
  content: Block[];
}

export interface ToolSpec {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface ModelRequest {
  system: string;
  tools: ToolSpec[];
  messages: ModelMessage[];
}

export interface ModelResponse {
  content: Block[];
  stopReason: "end_turn" | "tool_use" | "max_tokens" | "refusal" | "other";
  model: string;
  usage: { input: number; cachedInput: number; output: number };
}

export type ModelClient = (req: ModelRequest) => Promise<ModelResponse>;

export interface ScreenResult {
  act: boolean;
  intent: "rsvp" | "whos_in" | "bookings" | "import" | "setup" | "help" | "other";
}
export type Screener = (text: string) => Promise<ScreenResult & { usage: ModelResponse["usage"]; model: string }>;
