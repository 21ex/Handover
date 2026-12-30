import { changeOf, fixList, isUnsafe } from "../../shared/compare.ts";
import { labelName, RATINGS, TRADES, type Inspection, type Item } from "../../shared/types.ts";

const COLUMNS = ["Urgency", "Item", "Room", "What to check", "Problem", "Move-out rating", "Label", "Trade", "Unit", "Building"];

/** Excel runs a cell that starts with one of these as a formula. A leading apostrophe makes it plain text. */
function cell(value: string | number): string {
  const text = String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\s*[\r\n\t]+\s*/g, " ").trim();
  const safe = /^[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Emergency means rated 1, unsafe. The order of the list comes from fixList(). */
export const urgencyOf = (i: Item) => (isUnsafe(i) ? "Emergency" : "Standard");
/** The label a person chose. An item that can't be compared never has one. */
export const labelOf = (i: Item) => (i.decision?.label && changeOf(i) !== "cannot_compare" ? labelName(i.decision.label) : "");
export const problemOf = (i: Item) => i.moveOut.note.trim() || "No note was written. Look at it before booking the work.";
export const tradeOf = (i: Item) => TRADES.find((t) => t.value === i.trade)?.name ?? "";

export function fixListCsv(inspection: Inspection): string {
  const rows = fixList(inspection.items).map((i) => {
    const r = RATINGS.find((x) => x.value === i.moveOut.rating);
    return [
      urgencyOf(i), i.number, i.room, i.name, problemOf(i), r ? `${r.value} ${r.word}` : "",
      labelOf(i), tradeOf(i), inspection.unit, inspection.building,
    ];
  });
  return sheet([COLUMNS, ...rows]);
}

/** The mark at the start tells Excel the file is UTF-8, so accents survive. */
const sheet = (rows: (string | number)[][]) => "\ufeff" + rows.map((row) => row.map(cell).join(",") + "\r\n").join("");

const CHANGES = { worse: "Worse", better: "Better", same: "Same", cannot_compare: "Can't be compared", to_do: "Not walked yet" } as const;
const ALL = ["Item", "Room", "What to check", "Age at move-in", "Move-in rating", "Move-in note", "Move-out rating", "Move-out note", "Not checked because", "Change", "Label", "Reason", "The tool suggested", "Trade", "Move-in photos", "Move-out photos", "Unit", "Building"];

/** Every item with everything known about it, for a spreadsheet. Empty where nobody has said anything yet. */
export function everythingCsv(inspection: Inspection): string {
  return sheet([ALL, ...[...inspection.items].sort((a, b) => a.number - b.number).map((i) => [
    i.number, i.room, i.name, i.ageAtMoveIn, i.moveIn.rating ?? "", i.moveIn.note, i.moveOut.rating ?? "", i.moveOut.note, i.moveOut.notCheckedReason, CHANGES[changeOf(i)],
    labelOf(i) || (i.decision ? "Nothing new" : ""), i.decision?.note ?? "", i.decision ? (i.decision.suggested ? labelName(i.decision.suggested) : "") : i.suggestion?.label ? labelName(i.suggestion.label) : "",
    tradeOf(i), i.moveIn.photos.length, i.moveOut.photos.length, inspection.unit, inspection.building,
  ])]);
}
