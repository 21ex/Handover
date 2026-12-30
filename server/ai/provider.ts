/**
 * One small function between the rest of the tool and Claude: ask().
 * It takes instructions, words and photos, and a schema. It returns checked data or a plain reason why not.
 * There are two ways to reach Claude behind it, and nothing else in the tool knows which is in use.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { z } from "zod";
import type { Health } from "../../shared/types.ts";
import { askAnthropic } from "./anthropic.ts";
import { askClaudeCode } from "./claude-code.ts";

export type Effort = "low" | "medium" | "high";
export type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";
export type Part = { type: "text"; text: string } | { type: "image"; mediaType: ImageType; data: Buffer };

export interface Ask<T> {
  system: string;
  content: Part[];
  schema: z.ZodType<T>;
  effort: Effort;
  timeoutMs?: number;
}
/** What went wrong, so the caller can decide whether asking again could help. */
export type Problem = "off" | "sign_in" | "busy" | "timeout" | "refused" | "bad_answer" | "unreachable";
export type Answer<T> =
  | { ok: true; data: T; model: string; costUsd: number | null }
  | { ok: false; problem: Problem; why: string };

export type Provider = "anthropic" | "claude-code";
export type Asker = <T>(request: Ask<T> & { model: string }) => Promise<Answer<T>>;

export const model = () => process.env.AI_MODEL?.trim() || "claude-opus-5-6";
const setting = (name: string) => process.env[name]?.trim() || "";

/** AI_PROVIDER wins. Otherwise use the Anthropic API when there is a key or a sign-in for it. */
export function chooseProvider(): { provider: Provider | "none"; why: string } {
  const wanted = setting("AI_PROVIDER").toLowerCase();
  if (wanted === "claude-code") {
    return commandExists("claude")
      ? { provider: "claude-code", why: "" }
      : { provider: "none", why: "Claude Code isn’t installed on this computer. Install it, or add an Anthropic API key to .env." };
  }
  if (wanted === "none" || wanted === "off") return { provider: "none", why: "AI is turned off. You choose each label yourself." };
  if (wanted && wanted !== "anthropic") {
    return { provider: "none", why: `AI_PROVIDER is set to “${wanted}”. It can be anthropic, claude-code or none.` };
  }
  if (setting("ANTHROPIC_API_KEY") || setting("ANTHROPIC_AUTH_TOKEN") || hasSignIn()) return { provider: "anthropic", why: "" };
  return { provider: "none", why: "AI isn’t set up. Add an Anthropic API key to .env, or set AI_PROVIDER=claude-code. You can still choose each label yourself." };
}

/** Looks only at whether the sign-in files the Anthropic SDK uses are there. It never opens the one with the token. */
function hasSignIn(): boolean {
  if (setting("ANTHROPIC_FEDERATION_RULE_ID") && setting("ANTHROPIC_ORGANIZATION_ID")) return true;
  const base = setting("ANTHROPIC_CONFIG_DIR")
    || (process.platform === "win32" && setting("APPDATA") ? join(setting("APPDATA"), "Anthropic") : "")
    || join(setting("XDG_CONFIG_HOME") || join(homedir(), ".config"), "anthropic");
  const active = join(base, "active_config");
  const profile = setting("ANTHROPIC_PROFILE") || (existsSync(active) ? readFileSync(active, "utf8").trim() : "") || "default";
  return existsSync(join(base, "configs", `${profile}.json`)) && existsSync(join(base, "credentials", `${profile}.json`));
}

function commandExists(name: string): boolean {
  const names = process.platform === "win32" ? [`${name}.exe`, `${name}.cmd`] : [name];
  return (process.env.PATH ?? "").split(delimiter).some((folder) => folder && names.some((n) => existsSync(join(folder, n))));
}

/** The last sign-in or billing problem, kept so the health check can explain it. Cleared by the next answer. */
let signInProblem = "";

export function health(): Health["ai"] {
  const { provider, why } = chooseProvider();
  if (provider === "none") return { ready: false, provider, model: model(), why };
  return { ready: !signInProblem, provider, model: model(), why: signInProblem };
}

/** Counts for the test report. */
export const usage = { calls: 0, failed: 0, costUsd: 0, costKnown: true };

/** At most this many requests at once, so a whole apartment doesn't start fifty at the same time. */
const AT_ONCE: Record<Provider, number> = { anthropic: 8, "claude-code": 6 };
let running = 0;
const waiting: (() => void)[] = [];
async function takeTurn<T>(limit: number, work: () => Promise<T>): Promise<T> {
  if (running >= limit) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

let replacement: Asker | null = null;
/** Tests put a stand-in here. Pass null to go back to the real thing. */
export function replaceAsker(asker: Asker | null) {
  replacement = asker;
}

export async function ask<T>(request: Ask<T>): Promise<Answer<T>> {
  const { provider, why } = chooseProvider();
  if (!replacement && provider === "none") return { ok: false, problem: "off", why };
  const asker = replacement ?? (provider === "claude-code" ? askClaudeCode : askAnthropic);
  const effort = (setting("AI_EFFORT") as Effort) || request.effort;
  const once = () => takeTurn(provider === "none" ? 8 : AT_ONCE[provider], () => asker({ ...request, effort, model: model() }));

  let answer = await once();
  usage.calls++;
  // A malformed answer is worth one more try. Busy and network problems were already retried by the SDK or by Claude Code.
  if (!answer.ok && answer.problem === "bad_answer") {
    answer = await once();
    usage.calls++;
  }
  if (answer.ok) {
    signInProblem = "";
    if (answer.costUsd === null) usage.costKnown = false;
    else usage.costUsd += answer.costUsd;
  } else {
    usage.failed++;
    if (answer.problem === "sign_in") signInProblem = answer.why;
  }
  return answer;
}

/** The same plain words whichever way Claude was reached. */
export const WHY = {
  sign_in_key: "The Anthropic API key or sign-in wasn’t accepted. Check .env, then restart.",
  sign_in_code: "Claude Code isn’t signed in on this computer. Open it and sign in, then try again.",
  billing: "The Anthropic account can’t be used right now. Choose the labels yourself, or check the account.",
  busy: "Claude is busy or the usage limit was reached. Try again in a few minutes.",
  timeout: "Claude took too long to answer. Try again.",
  refused: "Claude declined to answer this one. Choose the label yourself.",
  bad_answer: "Claude’s answer wasn’t in a form the tool could read. Try again.",
  too_long: "Claude’s answer was cut off. Try again with less text.",
  unreachable: "Claude couldn’t be reached. Check the internet connection and try again.",
  request: "Claude couldn’t use this request. Try again, or choose the label yourself.",
} as const;
