/**
 * Reaches Claude through the Claude Code command installed on this computer, for people who have that and no API key.
 * It runs with no tools, no settings, no saved session and an empty folder, so all it can do is answer.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { WHY, type Answer, type Ask, type Part } from "./provider.ts";

const children = new Set<ChildProcess>();
let folder = "";
function emptyFolder(): string {
  if (!folder) {
    folder = mkdtempSync(join(tmpdir(), "handover-ai-"));
    process.once("exit", () => {
      for (const child of children) child.kill("SIGKILL");
      rmSync(folder, { recursive: true, force: true });
    });
  }
  return folder;
}

const toBlock = (part: Part) =>
  part.type === "text"
    ? { type: "text", text: part.text }
    : { type: "image", source: { type: "base64", media_type: part.mediaType, data: part.data.toString("base64") } };

/** The words and photos go in through standard input, never on the command line, so a note can't be read as an option. */
export function askClaudeCode<T>(request: Ask<T> & { model: string }): Promise<Answer<T>> {
  const args = [
    "-p",
    "--model", request.model,
    "--effort", request.effort,
    "--system-prompt", request.system,
    "--json-schema", JSON.stringify(zodOutputFormat(request.schema).schema),
    "--input-format", "stream-json",
    "--output-format", "stream-json", "--verbose",
    "--tools", "",
    "--setting-sources", "",
    "--strict-mcp-config",
    "--no-session-persistence",
  ];
  const env = { ...process.env };
  if (!env.ANTHROPIC_API_KEY?.trim()) delete env.ANTHROPIC_API_KEY; // an empty line in .env would hide the real sign-in

  return new Promise((resolve) => {
    const child = spawn("claude", args, { cwd: emptyFolder(), env, stdio: ["pipe", "pipe", "ignore"] });
    children.add(child);
    let output = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, request.timeoutMs ?? 90_000);
    const finish = (answer: Answer<T>) => {
      clearTimeout(timer);
      children.delete(child);
      resolve(answer);
    };
    child.on("error", () => finish({ ok: false, problem: "unreachable", why: "Claude Code couldn’t be started on this computer. Check that it is installed, then try again." }));
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
    child.on("close", () => finish(timedOut ? { ok: false, problem: "timeout", why: WHY.timeout } : readOutput(output, request.schema)));
    child.stdin.on("error", () => {}); // it can close early; the result line says why
    child.stdin.end(`${JSON.stringify({ type: "user", message: { role: "user", content: request.content.map(toBlock) } })}\n`);
  });
}

/** The last line of type "result" holds the answer, or the reason there isn't one. */
export function readOutput<T>(output: string, schema: Ask<T>["schema"]): Answer<T> {
  let result: Record<string, any> | null = null;
  for (const line of output.split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      const message = JSON.parse(line);
      if (message.type === "result") result = message;
    } catch {
      // a line that was cut off
    }
  }
  if (!result) return { ok: false, problem: "unreachable", why: "Claude Code stopped without answering. Try again." };

  const said = String(result.result ?? "");
  if (result.stop_reason === "refusal") return { ok: false, problem: "refused", why: WHY.refused };
  if (result.is_error) {
    if (result.api_error_status === 401 || result.api_error_status === 403 || /not logged in|\/login|invalid api key/i.test(said)) {
      return { ok: false, problem: "sign_in", why: WHY.sign_in_code };
    }
    if ([429, 500, 503, 529].includes(result.api_error_status) || /limit reached|hit your|overloaded/i.test(said)) {
      return { ok: false, problem: "busy", why: WHY.busy };
    }
    if (/connect|network|ENOTFOUND|ECONN/i.test(said)) return { ok: false, problem: "unreachable", why: WHY.unreachable };
    return { ok: false, problem: "bad_answer", why: WHY.bad_answer };
  }
  const parsed = schema.safeParse(result.structured_output);
  if (!parsed.success) return { ok: false, problem: "bad_answer", why: WHY.bad_answer };
  const model = Object.keys(result.modelUsage ?? {})[0] ?? "";
  return { ok: true, data: parsed.data, model, costUsd: typeof result.total_cost_usd === "number" ? result.total_cost_usd : null };
}
