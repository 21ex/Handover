import { countTones, marksOf, type Mark, type Tone } from "../../shared/map.ts";
import type { Inspection, Item } from "../../shared/types.ts";
import { drawnOf, saidSize } from "../../web/src/floor/layout.ts";
import { frontOf, DEEP_SPOTS, lensOf, planOf, spotOf, spread, type Plan } from "../../web/src/floor/plan.ts";
import { PICTURE } from "./floor.ts";
import { html, toText, trusted, type Markup } from "./markup.ts";

/* The room map on paper: the floor from above, and on it the number of each item that needs attention. The same places as on the screen. */

/** The labels in the report use these too, so a colour means the same thing on every page. */
export const FILL: Record<Tone, string> = { damage: "#ee3f46", maintenance: "#f98a1c", wear: "#ffd83d", gap: "#c3ccd4", open: "#ffffff", fix: "#bfe3ff" };
const R = 0.27;
const n = (x: number) => x.toFixed(2);
const safe = (text: string) => toText(html`${text}`);

export function roomMap(i: Inspection, items: Item[], floor: string | null = null): { drawing: Markup; key: Markup; list: Markup; sizes: Markup; note: string } | null {
  const marks = marksOf(items);
  if (!marks.length) return null;
  const names = [...new Set(items.map((x) => x.room))];
  const placed = drawnOf(i), own = placed && names.every((name) => placed[name]) ? placed : null;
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
  const drawing = floor ? onPicture(floor, plan, marks) : trusted(`<svg class="map" viewBox="-0.1 -0.1 ${n(plan.w + 0.2)} ${n(plan.h + 0.2)}" role="img" aria-label="${safe(`Room map. ${marks.map((m) => `${m.item.number} ${m.says}`).join(". ")}`)}">${rooms}${dots}</svg>`);
  const dot = (fill: string, ring = false) => trusted(`<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.8" fill="${fill}" stroke="${ring ? "#b01e10" : "#0b1825"}" stroke-width="${ring ? 1.6 : 0.5}"/></svg>`);
  const key = html`<p class="keys">${countTones(marks).map((t) => html`<span>${dot(FILL[t.tone])}${t.count} ${t.name.toLowerCase()}</span>`)}${marks.some((m) => m.unsafe) && html`<span>${dot("#ffffff", true)}Unsafe</span>`}</p>`;
  const list = html`<ol class="spots">${marks.map((m) => html`<li><a href="#item-${m.item.number}"><i class="${m.unsafe && "first"}" style="background:${FILL[m.tone]}">${m.item.number}</i><span><b>${m.item.name}</b> ${m.item.room}</span></a></li>`)}</ol>`;
  const real = names.flatMap((room) => { const size = saidSize(i, room); return size ? [html`<li><b>${room}</b> ${size}</li>`] : []; });
  const sizes = html`${real.length > 0 && html`<h3 class="sizes-name">Room sizes</h3><ul class="sizes">${real}</ul>`}`;
  return { drawing, key, list, sizes, note: i.layout?.length ? "Each number is an item in this report. The rooms show where things are, not how they look." : own ? "Each number is an item in this report." : "Each number is an item in this report. The layout is an example, not the real one." };
}

/** The numbers and the names of the rooms over the 3D picture. The camera is worked out the same way as on the screen, so each number lands on its thing. */
function onPicture(floor: string, plan: Plan, marks: Mark[]): Markup {
  const { width: W, height: H } = PICTURE, size = 25;
  const lens = lensOf(plan, frontOf(W, H), W, H, 26);
  const spots = spread(marks.map((m) => lens.at(spotOf(plan.rooms.find((r) => r.name === m.item.room)!, m.item))), size * 2.25);
  const names = plan.rooms.map((r) => {
    const wide = r.name.length * 11.5 + 30;
    const free = ([u, v]: readonly [number, number]) => { const p = lens.at({ x: r.x + r.w * u, y: r.y + r.h * v, z: 0 }); return { p, room: Math.min(60, ...spots.map((q) => Math.max(Math.abs(q.x - p.x) - wide / 2 - size, Math.abs(q.y - p.y) - 17 - size))) }; };
    const { p } = DEEP_SPOTS.map(free).reduce((best, next) => (next.room > best.room + 4 ? next : best));
    return `<rect x="${n(p.x - wide / 2)}" y="${n(p.y - 17)}" width="${n(wide)}" height="34" rx="17" fill="#0b1825" fill-opacity=".8"/><text x="${n(p.x)}" y="${n(p.y + 7)}" text-anchor="middle" font-size="20" font-weight="600" fill="#ffffff">${safe(r.name)}</text>`;
  }).join("");
  const dots = marks.map((m, k) => {
    const { x, y } = spots[k]!;
    return `<a href="#item-${m.item.number}"><circle cx="${n(x)}" cy="${n(y)}" r="${size + 5}" fill="${m.unsafe ? "#ffffff" : "#0b1825"}" fill-opacity="${m.unsafe ? 1 : 0.55}"/><circle cx="${n(x)}" cy="${n(y)}" r="${size}" fill="${FILL[m.tone]}"${m.unsafe ? ` stroke="#b01e10" stroke-width="5"` : ""}/><text x="${n(x)}" y="${n(y + 9)}" text-anchor="middle" font-size="25" font-weight="700" fill="#0b1825">${m.item.number}</text></a>`;
  }).join("");
  return trusted(`<svg class="map in3d" viewBox="0 0 ${W} ${H}" role="img" aria-label="${safe(`Room map. ${marks.map((m) => `${m.item.number} ${m.says}`).join(". ")}`)}"><clipPath id="map-edge"><rect width="${W}" height="${H}" rx="34"/></clipPath><image href="${floor}" width="${W}" height="${H}" clip-path="url(#map-edge)"/>${names}${dots}</svg>`);
}
