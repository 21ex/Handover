/** Lengths are kept in metres. A person reads and types them in metres or in feet and inches. */
export type Units = "m" | "ft";
export const SHORTEST = 0.5, LONGEST = 30;
const INCH = 0.0254;

/** "11′10″" or "3.61". The same number always reads the same way. */
export function lengthText(metres: number, units: Units): string {
  if (units === "m") return metres.toFixed(2);
  const inches = Math.round(metres / INCH);
  return `${Math.floor(inches / 12)}′${inches % 12}″`;
}
export const sizeText = (s: { w: number; d: number }, units: Units) => `${lengthText(s.w, units)} × ${lengthText(s.d, units)}${units === "m" ? " m" : ""}`;
export const areaText = (s: { w: number; d: number }, units: Units) => (units === "m" ? `${(s.w * s.d).toFixed(1)} m²` : `${Math.round((s.w * s.d) / (INCH * 12) ** 2)} sq ft`);

/** What someone typed or a drawing says, in metres: 3.6, 3,6 m, 360 cm, 11'10", 11 ft 10 in, 11-10, 11.5'. A bare number is in `units`. Null when it isn't a length. */
export function readLength(text: string, units: Units): number | null {
  const t = text.trim().toLowerCase().replace(/[′’‘`´]/g, "'").replace(/''|[″“”]/g, '"').replace(/(\d),(\d)/g, "$1.$2").replace(/\s+/g, " ");
  const num = String.raw`(\d+(?:\.\d+)?)`;
  let m = new RegExp(`^${num} ?(m|metres?|meters?|cm|mm)$`).exec(t);
  if (m) return Number(m[1]) * (m[2] === "cm" ? 0.01 : m[2] === "mm" ? 0.001 : 1);
  const part = String.raw`(\d+(?:\.\d+)?)(?:[ -]?(\d+)\/(\d+))?`;
  m = new RegExp(`^${num} ?(?:'|ft\\.?|feet|foot)[ -]*(?:${part} ?(?:"|in\\.?|inch(?:es)?)?)?$`).exec(t);
  if (m) return (Number(m[1]) * 12 + Number(m[2] ?? 0) + (m[3] && Number(m[4]) ? Number(m[3]) / Number(m[4]) : 0)) * INCH;
  m = new RegExp(`^${num} ?(?:"|in\\.?|inch(?:es)?)$`).exec(t);
  if (m) return Number(m[1]) * INCH;
  if (units === "ft" && (m = /^(\d+)[ -](\d+)$/.exec(t))) return (Number(m[1]) * 12 + Number(m[2])) * INCH;
  m = new RegExp(`^${num}$`).exec(t);
  return m ? Number(m[1]) * (units === "ft" ? 12 * INCH : 1) : null;
}
export const fits = (metres: number | null): metres is number => metres !== null && Number.isFinite(metres) && metres >= SHORTEST && metres <= LONGEST;
