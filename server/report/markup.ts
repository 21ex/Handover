/** A tiny template that escapes everything put into it, so no note can ever become markup. */
class Markup {
  constructor(readonly text: string) {}
}
export type Part = Markup | string | number | null | undefined | false | Part[];

const SWAP: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[&<>"']/g, (c) => SWAP[c]!);

function show(p: Part): string {
  if (p === null || p === undefined || p === false) return "";
  if (p instanceof Markup) return p.text;
  if (Array.isArray(p)) return p.map(show).join("");
  return escape(String(p));
}
export function html(strings: TemplateStringsArray, ...parts: Part[]): Markup {
  return new Markup(strings.map((s, n) => s + (n < parts.length ? show(parts[n]) : "")).join(""));
}
/** Only for text this code wrote itself, such as the style sheet. */
export const trusted = (text: string) => new Markup(text);
export const toText = (m: Markup) => m.text;
export type { Markup };
