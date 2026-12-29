import type { Inspection } from "../../shared/types.ts";

/** No imports from Node here: the Report screen uses this too, to say what file the person will get. */
const clean = (s: string) =>
  s.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 60).trim();

/** "Maple Court - Apartment 210 - Move-out report 2026-12-15.pdf": sorts by building, then unit, then date. */
export function reportFileName(i: Pick<Inspection, "unit" | "building" | "moveOutDate">, kind: "pdf" | "html" | "csv"): string {
  const what = kind === "csv" ? "Fix list" : "Move-out report";
  const name = [clean(i.building), clean(i.unit), `${what} ${clean(i.moveOutDate)}`.trim()].filter(Boolean).join(" - ");
  return `${name}.${kind}`;
}

/** Header value for a download. Older programs read the plain name, newer ones the full one with accents. */
export function contentDisposition(name: string, how: "attachment" | "inline" = "attachment"): string {
  const plain = name.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "");
  const full = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${how}; filename="${plain}"; filename*=UTF-8''${full}`;
}
