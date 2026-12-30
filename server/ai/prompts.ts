import { readFile } from "node:fs/promises";

const folder = new URL("../../prompts/", import.meta.url);

export type PromptName = "label-first-read" | "label-second-read" | "mark-first-read" | "mark-second-read" | "photo-check" | "room-draft" | "trades" | "floor-plan";

/** Reads a prompt from the prompts folder each time, so an edit is used on the next request. */
export async function prompt(name: PromptName, fill: Record<string, string> = {}): Promise<string> {
  const text = await readFile(new URL(`${name}.md`, folder), "utf8");
  return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (fill[key] === undefined) throw new Error(`prompts/${name}.md asks for {{${key}}}, but nothing fills it in.`);
    return fill[key];
  });
}
