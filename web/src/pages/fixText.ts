import { isUnsafe } from "../../../shared/compare.ts";
import { TRADES, type Inspection, type Item, type Trade } from "../../../shared/types.ts";

export const tradeName = (trade: Trade | null) => TRADES.find((t) => t.value === trade)?.name ?? "Nobody yet";

/** The list as plain words, to paste into a message or an email. */
export function asText(inspection: Inspection, jobs: Item[]): string {
  const where = [inspection.unit, inspection.building].filter(Boolean).join(", ") || inspection.sourceFile;
  const line = (i: Item) => `- ${isUnsafe(i) ? "UNSAFE: " : ""}${i.name}, ${i.room}. ${i.moveOut.note.trim() || "No note was written"}${i.trade ? ` (${tradeName(i.trade)})` : ""}`;
  return [`Fix before the next tenant: ${where}`, ...jobs.map(line)].join("\n");
}
