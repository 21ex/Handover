import { countTones, marksOf, type Tone } from "../../shared/map.ts";
import type { Inspection, Item } from "../../shared/types.ts";
import { planOf, spotOf, spread } from "../../web/src/floor/plan.ts";
import { html, toText, trusted, type Markup } from "./markup.ts";

/* The room map on paper: the floor from above, and on it the number of each item that needs attention. The same places as on the screen. */

/** The labels in the report use these too, so a colour means the same thing on every page. */
export const FILL: Record<Tone, string> = { damage: "#ee3f46", maintenance: "#f98a1c", wear: "#ffd83d", gap: "#c3ccd4", open: "#ffffff", fix: "#bfe3ff" };
const R = 0.27;
const n = (x: number) => x.toFixed(2);
const safe = (text: string) => toText(html`${text}`);

export function roomMap(i: Inspection, items: Item[]): { drawing: Markup; key: Markup; note: string } | null {
  const marks = marksOf(items);
  if (!marks.length) return null;
  const names = [...new Set(items.map((x) => x.room))];
  const own = i.floorPlan && names.every((name) => i.floorPlan!.rooms[name]) ? i.floorPlan.rooms : null;
  const plan = planOf(names, own);
  const up = (y: number) => plan.h - y; // paper runs down, the plan runs up
  const spots = spread(marks.map((m) => { const p = spotOf(plan.rooms.find((r) => r.name === m.item.room)!, m.item); return { x: p.x, y: up(p.y) }; }), R * 2.15)
    .map((p, k) => { // moving apart never takes a mark out of its room
      const r = plan.rooms.find((x) => x.name === marks[k]!.item.room)!, edge = R + 0.08;
      return { x: Math.min(r.x + r.w - edge, Math.max(r.x + edge, p.x)), y: Math.min(up(r.y) - edge, Math.max(up(r.y + r.h) + edge, p.y)) };
    });
  const rooms = plan.rooms.map((r) => {
    const size = Math.min(0.3, (r.w - 0.3) / (r.name.length * 0.56));
    return `<rect x="${n(r.x)}" y="${n(up(r.y + r.h))}" width="${n(r.w)}" height="${n(r.h)}" fill="#f1f5f9" stroke="#465a6c" stroke-width=".07"/>` +
      `<text x="${n(r.x + 0.18)}" y="${n(up(r.y) - 0.18)}" font-size="${n(size)}" font-weight="600" fill="#465a6c">${safe(r.name)}</text>`;
  }).join("");
  const dots = marks.map((m, k) => {
    const { x, y } = spots[k]!;
    return `<a href="#item-${m.item.number}"><circle cx="${n(x)}" cy="${n(y)}" r="${R}" fill="${FILL[m.tone]}" stroke="${m.unsafe ? "#b01e10" : "#0b1825"}" stroke-width="${m.unsafe ? ".08" : ".025"}"/>` +
      `<text x="${n(x)}" y="${n(y + 0.095)}" text-anchor="middle" font-size=".27" font-weight="700" fill="#0b1825">${m.item.number}</text></a>`;
  }).join("");
  const drawing = trusted(`<svg class="map" viewBox="-0.1 -0.1 ${n(plan.w + 0.2)} ${n(plan.h + 0.2)}" role="img" aria-label="${safe(`Room map. ${marks.map((m) => `${m.item.number} ${m.says}`).join(". ")}`)}">${rooms}${dots}</svg>`);
  const dot = (fill: string, ring = false) => trusted(`<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.8" fill="${fill}" stroke="${ring ? "#b01e10" : "#0b1825"}" stroke-width="${ring ? 1.6 : 0.5}"/></svg>`);
  const key = html`<p class="keys">${countTones(marks).map((t) => html`<span>${dot(FILL[t.tone])}${t.count} ${t.name.toLowerCase()}</span>`)}${marks.some((m) => m.unsafe) && html`<span>${dot("#ffffff", true)}Unsafe</span>`}</p>`;
  return { drawing, key, note: own ? "Each number is an item in this report." : "Each number is an item in this report. The layout is an example, not the real one." };
}
