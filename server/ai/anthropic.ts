/** Reaches Claude through the official Anthropic SDK. */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { WHY, type Answer, type Ask, type Part } from "./provider.ts";

/** US dollars for a million tokens, first-party list price. Cost is reported as unknown for a model that isn't here. */
const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  "claude-opus-5-6": { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
};

let client: Anthropic | null = null;
/** Finds the key or sign-in by itself. The SDK also retries when the service is busy or the connection drops. */
const getClient = () => (client ??= new Anthropic({ maxRetries: 2, logLevel: "error" }));
/** Tests pass in a client with a stand-in network. */
export function replaceClient(next: Anthropic | null) {
  client = next;
}

const toBlock = (part: Part): Anthropic.ContentBlockParam =>
  part.type === "text"
    ? { type: "text", text: part.text }
    : { type: "image", source: { type: "base64", media_type: part.mediaType, data: part.data.toString("base64") } };

export async function askAnthropic<T>(request: Ask<T> & { model: string }): Promise<Answer<T>> {
  let reply: Anthropic.Message;
  try {
    reply = await getClient().messages.create(
      {
        model: request.model,
        max_tokens: 16000,
        system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: request.content.map(toBlock) }],
        output_config: { effort: request.effort, format: zodOutputFormat(request.schema) },
      },
      { timeout: request.timeoutMs ?? 60_000 },
    );
  } catch (error) {
    return explain(error);
  }

  // Look at why it stopped before reading anything it wrote.
  if (reply.stop_reason === "refusal") return { ok: false, problem: "refused", why: WHY.refused };
  if (reply.stop_reason === "schema_enforcement_failed") return { ok: false, problem: "bad_answer", why: WHY.bad_answer };
  if (reply.stop_reason === "max_tokens") return { ok: false, problem: "bad_answer", why: WHY.too_long };
  if (reply.stop_reason !== "end_turn") return { ok: false, problem: "bad_answer", why: WHY.bad_answer };

  const text = reply.content.filter((b): b is Anthropic.TextBlock => b.type === "text").at(-1)?.text ?? "";
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: "bad_answer", why: WHY.bad_answer };
  }
  const parsed = request.schema.safeParse(json);
  if (!parsed.success) return { ok: false, problem: "bad_answer", why: WHY.bad_answer };
  return { ok: true, data: parsed.data, model: reply.model, costUsd: costOf(request.model, reply.usage) };
}

function costOf(model: string, u: Anthropic.Usage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const total = u.input_tokens * p.in + u.output_tokens * p.out
    + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite;
  return total / 1_000_000;
}

/** Most specific first. Never shows the raw message, which can hold account details. */
function explain(error: unknown): Extract<Answer<never>, { ok: false }> {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return { ok: false, problem: "sign_in", why: WHY.sign_in_key };
  }
  if (error instanceof Anthropic.RateLimitError) return { ok: false, problem: "busy", why: WHY.busy };
  if (error instanceof Anthropic.InternalServerError) return { ok: false, problem: "busy", why: WHY.busy };
  if (error instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, problem: "timeout", why: WHY.timeout };
  if (error instanceof Anthropic.APIConnectionError) return { ok: false, problem: "unreachable", why: WHY.unreachable };
  if (error instanceof Anthropic.APIError) {
    if (error.status === 402 || /credit balance/i.test(error.message)) return { ok: false, problem: "sign_in", why: WHY.billing };
    if (error.status === 404) return { ok: false, problem: "refused", why: "The model named in AI_MODEL wasn’t found. Correct the name in .env, then restart." };
    return { ok: false, problem: "refused", why: WHY.request };
  }
  // The SDK found no key, or a saved sign-in it can't use any more.
  if (error instanceof Anthropic.AnthropicError) return { ok: false, problem: "sign_in", why: WHY.sign_in_key };
  return { ok: false, problem: "unreachable", why: WHY.unreachable };
}
