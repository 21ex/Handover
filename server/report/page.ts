import { readFileSync } from "node:fs";
import { BY_HAND } from "../../shared/byhand.ts";
import { canFinish, fixList, isCurrent, isUnsafe, needsDecision, nextStepForGap } from "../../shared/compare.ts";
import { originWords } from "../../shared/origin.ts";
import { LABELS, labelName, type Inspection, type Item, type Label, type Photo, type Rating, type When } from "../../shared/types.ts";
import { roomKind, rowsOf } from "../../web/src/art/kind.ts";
import { roomMap } from "./map.ts";
import { problemOf, tradeOf } from "./csv.ts";
import { html, toText, trusted, type Markup, type Part } from "./markup.ts";
import { reportStyle } from "./style.ts";
import { ageText, count, dateText, daysOf, daysText, kindOf, list, localDay, ratingText, type Kind } from "./words.ts";

export type ReadPhoto = (p: Photo) => Promise<Buffer>;

/** What is needed to draw any part of the report. */
interface Ctx {
  i: Inspection;
  items: Item[]; // in walking order, always the whole list
  photos: Map<string, string | null>; // photo id -> the picture itself, or null if it couldn't be read
  dates: Record<When, string>;
  /** The days on which a person chose a label. One day is said once, more are said on each item. */
  decided: string[];
  /** A short list leaves room under it, so the next part starts on the same page. */
  short: boolean;
  floor: string | null;
}
const sideName: Record<When, string> = { moveIn: "Move-in", moveOut: "Move-out" };
const CHANGE: Record<Kind, string> = {
  worse: "Got worse", mark: "Same rating, new mark", better: "Got better", same: "Unchanged", gap: "Can’t be compared", todo: "Not walked yet",
};

export async function renderReport(i: Inspection, readPhoto: ReadPhoto, /** The 3D floor as a picture, from floor.ts. */ floor: string | null = null): Promise<string> {
  const roomOrder = new Map([...new Set([...i.rooms, ...i.items.map((x) => x.room)])].map((room, n) => [room, n]));
  const items = [...i.items].sort((a, b) => roomOrder.get(a.room)! - roomOrder.get(b.room)! || a.number - b.number);
  const photos = new Map<string, string | null>();
  for (const p of items.flatMap((x) => [...x.moveIn.photos, ...x.moveOut.photos])) photos.set(p.id, await embed(p, readPhoto));
  const c: Ctx = { i, items, photos, dates: { moveIn: dateText(i.moveInDate), moveOut: dateText(i.moveOutDate) }, decided: daysOf(items.map((x) => x.decision?.at)), short: items.length <= 14, floor };

  const place = [i.unit, i.building].filter(Boolean).join(", ") || "Apartment";
  const body = html`<main>
${cover(c)}
${map(c)}
${glance(c)}
${urgent(c)}
${changes(c)}
${rest(c)}
${toFix(c)}
</main>`;
  return toText(html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="only light">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<title>${place}: move-out inspection report</title>
<style>${trusted(reportStyle(place, `Move-out inspection, ${c.dates.moveOut}`, toText(body)))}</style>
</head>
<body>
${body}
</body>
</html>
`);
}

const of = (c: Ctx, ...kinds: Kind[]) => c.items.filter((x) => kinds.includes(kindOf(x)));
/** For the fix list: enough of a long note to know what it is about. The whole note is under the item. */
function brief(text: string, item: Item): string {
  if (text.length <= 240) return text;
  return `${text.slice(0, 200).replace(/\s+\S*$/, "")}… The full note is under item ${item.number}.`;
}

// ------------------------------------------------------------------ small drawings, the same ones the app uses

const PATHS = {
  wear: `<path d="M12 4a8 8 0 1 0 8 8"/><path d="M12 7.5V12l3 2"/><path d="M15.5 4.7l.1 0M18.7 7.5l.1 0" stroke-width="2.6"/>`,
  damage: `<path d="M4.5 4.5h15v15h-15zM13.5 4.5l-3 4.5 3.5 2.5-3 4 1.5 4"/>`,
  maintenance: `<path d="M14.7 6.3a4.3 4.3 0 0 1 5.1-1.6l-2.9 2.9.5 2.1 2.1.5 2.3-2.3a4.3 4.3 0 0 1-6.1 4.7l-7 7a2 2 0 0 1-2.9-2.9l7-7a4.3 4.3 0 0 1 1.9-3.4z" transform="translate(-1.2 .3)"/>`,
  unsafe: `<path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z"/><path d="M12 7.5v5.5M12 16.3v.1"/>`,
};
const icon = (name: keyof typeof PATHS) => trusted(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`);
const labelTag = (l: Label) => html`<span class="tag ${l}">${icon(l)}${labelName(l)}</span>`;
const unsafeTag = html`<span class="tag unsafe">${icon("unsafe")}Unsafe</span>`;

const HELD = "#04427a", GAINED = "#7fb2dc", EMPTY = "#e3eaf1", RED = "#b01e10";
const blockOf = (x: number, y: number, w: number, h: number, look: "held" | "red" | "lost" | "gained" | "unknown" | "empty") => {
  const line = look === "lost" ? `fill="#fff" stroke="${HELD}" stroke-width="1"` : look === "unknown" ? `fill="#fff" stroke="${HELD}" stroke-width="1" stroke-dasharray="2 1.6"`
    : `fill="${{ held: HELD, red: RED, gained: GAINED, empty: EMPTY }[look]}"`;
  const inset = look === "lost" || look === "unknown" ? 0.5 : 0;
  return `<rect x="${x + inset}" y="${y + inset}" width="${w - inset * 2}" height="${h - inset * 2}" rx="2" ${line}/>`;
};

/** Five blocks, 1 at the left to 5. Filled is what is left at move-out, outlined is what was lost since move-in. The words beside it say the same. */
function scale(item: Item, size: "small" | "large"): Markup {
  const was = item.moveIn.rating, now = item.moveOut.rating;
  const large = size === "large";
  const [w, h, gap] = large ? [20, 10, 3] : [13, 8, 2.5];
  const x = (n: number) => (n - 1) * (w + gap);
  const lookOf = (n: Rating) => now === null ? (was !== null && n <= was ? "unknown" : "empty")
    : n <= now ? (was !== null && n > was ? "gained" : now === 1 ? "red" : "held")
    : was !== null && n <= was ? "lost" : "empty";
  const blocks = ([1, 2, 3, 4, 5] as Rating[]).map((n) => {
    const on = n === was || n === now;
    return blockOf(x(n), 0, w, h, lookOf(n)) +
      (large ? `<text x="${x(n) + w / 2}" y="21" text-anchor="middle" font-size="8.5" font-weight="${on ? 700 : 400}" fill="${on ? "#0b1825" : "#5a6d7f"}">${n}</text>` : "");
  }).join("");
  return trusted(`<svg class="scale" viewBox="0 0 ${x(5) + w} ${large ? 24 : h}" aria-hidden="true">${blocks}</svg>`);
}
const keyBlock = (look: Parameters<typeof blockOf>[4]) => trusted(`<svg viewBox="0 0 13 8" aria-hidden="true">${blockOf(0, 0, 13, 8, look)}</svg>`);

/** The drawing of one kind of room, lit or dark. The report is fine without them. */
const drawings = new Map<string, string>();
function drawing(name: string): string {
  if (!drawings.get(name)) {
    try {
      drawings.set(name, readFileSync(new URL(`../../web/src/art/rooms/${name}-s.webp`, import.meta.url)).toString("base64"));
    } catch {
      return "";
    }
  }
  return drawings.get(name)!;
}

/** Rows of `few` and one more, in turns. Rooms left over at the end still sit where the rows above meet. */
function widerRows<T>(rooms: T[], few: number): T[][] {
  const rows: T[][] = [];
  for (let at = 0, wide = false; at < rooms.length; wide = !wide) {
    const row = rooms.slice(at, at + few + (wide ? 1 : 0));
    rows.push(row);
    at += row.length;
  }
  const last = rows.at(-1)!, above = rows.at(-2);
  if (above && (above.length - last.length) % 2 === 0) last.push(above.pop()!);
  return rows;
}

/** The rooms joined into one building. A room is lit once somebody rated something in it at move-out. Drawings by kind, not the real layout. */
function building(c: Ctx): Part {
  const rooms = [...new Set(c.items.map((x) => x.room))];
  const kinds = rooms.map((room) => `${roomKind(room)}-${c.items.some((x) => x.room === room && x.moveOut.rating !== null) ? "on" : "off"}`);
  if (rooms.length === 0 || kinds.some((k) => !drawing(k))) return null;
  // The same rows as in the app: 1, 2, 1, 2. A big place gets wider ones, so its rooms don't shrink to nothing.
  const rows = rooms.length <= 11 ? rowsOf(kinds) : widerRows(kinds, rooms.length <= 26 ? 2 : 3);
  const wide = 111.4, tall = wide * (396 / 452), step = 61.2;
  const spots = rows.flatMap((row, r) => row.map((kind, n) => ({ kind, x: (n - (row.length - 1) / 2) * 100 - wide / 2, y: r * step })));
  const left = Math.min(...spots.map((s) => s.x)) - 6, right = Math.max(...spots.map((s) => s.x)) + wide + 6;
  const high = Math.max(...spots.map((s) => s.y)) + tall + 6;
  const box = `${left.toFixed(1)} -6 ${(right - left).toFixed(1)} ${(high + 6).toFixed(1)}`;
  return trusted(`<svg class="home" viewBox="${box}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs>${[...new Set(kinds)].map((k) => `<image id="art-${k}" width="${wide}" height="${tall.toFixed(1)}" href="data:image/webp;base64,${drawing(k)}"/>`).join("")}</defs>` +
    `${spots.map((s) => `<use href="#art-${s.kind}" x="${s.x.toFixed(1)}" y="${s.y.toFixed(1)}"/>`).join("")}</svg>`);
}

// ------------------------------------------------------------------ page 1

/** Navy as a drawing, not a background, so white words on it stay readable when a printer leaves backgrounds out. */
const NIGHT = trusted(`<svg class="night" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><rect width="1" height="1" fill="#0b1825"/></svg>`);
/** The cover's own, with a soft light behind the building. */
const NIGHT_LIT = trusted(`<svg class="night" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><defs><radialGradient id="glow" cx=".34" cy=".56" r=".62"><stop offset="0" stop-color="#1b4266"/><stop offset=".55" stop-color="#112a41"/><stop offset="1" stop-color="#0b1825"/></radialGradient></defs><rect width="1" height="1" fill="url(#glow)"/></svg>`);

/** Rooms on the cover. A big place names the ones with the most to see, and counts the others. */
const ROOMS_SHOWN = 9;

function cover(c: Ctx): Markup {
  const { i, dates } = c;
  const missing = canFinish(i).missing;
  const n = (...k: Kind[]) => of(c, ...k).length;
  const all = c.items.length;
  const unsafe = c.items.filter(isUnsafe).length;
  const title = i.unit.trim() || i.building.trim() || "Apartment";
  const under = i.unit.trim() ? i.building.trim() : "";
  const longest = Math.max(...title.split(/\s+/).map((w) => w.length));
  const size = title.length > 46 || longest > 17 ? "longer" : title.length > 22 || longest > 12 ? "long" : "";
  const changed = n("worse", "mark", "better");
  const tiles = [["", n("worse"), "got worse"], ["", n("mark"), "new mark"], ["", n("better"), "got better"], ["", n("gap"), "can’t be compared"], ["", n("todo"), "not walked yet"], ["red", unsafe, "unsafe"]] as const;
  const entered = daysOf(c.items.map((x) => (x.moveOut.rating === null ? null : x.moveOut.enteredAt)));
  const nobody = all > 0 && c.items.every((x) => x.moveOut.rating === null);
  const rooms = [...new Set(c.items.map((x) => x.room))].map((name) => {
    const own = c.items.filter((x) => x.room === name);
    return { name, unsafe: own.filter(isUnsafe).length, changed: own.filter((x) => ["worse", "mark", "better"].includes(kindOf(x))).length };
  });
  const most = rooms.length <= ROOMS_SHOWN ? rooms : [...rooms].sort((a, b) => b.unsafe - a.unsafe || b.changed - a.changed).slice(0, ROOMS_SHOWN - 1);
  const shown = rooms.filter((r) => most.includes(r));
  // The panel has to fit between the name and the dates, whatever the apartment is like.
  const tight = !i.finishedAt || shown.length > 7 || size !== "" || shown.some((r) => r.name.length > 24) || shown.filter((r) => r.unsafe).length > 3;
  return html`<section class="cover">
${NIGHT_LIT}
<div class="head">
<p class="kind-of">Move-out inspection report</p>
<h1 class="${size}">${title}</h1>
${under && html`<p class="building ${under.length > 30 && "long"}">${under}</p>`}
${!i.finishedAt && html`<p class="draft"><b>Draft.</b> This inspection isn’t finished${missing.length > 0 && `: ${list(missing)}`}.</p>`}
</div>
${building(c)}
<div class="panel ${tight && "tight"}">
${nobody ? html`<p class="say">${n("todo") ? "Nothing has been checked at move-out yet." : "Nobody could check anything at move-out."}</p>`
    : html`<p class="big"><b>${changed}</b> of ${count(all, "item")} changed</p>
${trusted(`<svg class="bar" viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="2" fill="#1f3b56"/><rect width="${all ? ((changed / all) * 100).toFixed(1) : 0}" height="2" fill="#fff"/></svg>`)}`}
<dl class="tiles">${tiles.filter(([, many]) => many > 0).map(([kind, many, words]) => html`<div class="${kind}"><dt>${words}</dt><dd>${many}</dd></div>`)}</dl>
<p class="over-rooms"><span>${count(rooms.length, "room")}</span><span>Changed</span></p>
<dl class="rooms">${shown.map((r) => html`<div class="${r.unsafe > 0 ? "first" : r.changed === 0 && "calm"}"><dt><b>${r.name}</b>${r.unsafe > 0 && html`<span>${r.unsafe} unsafe</span>`}</dt><dd>${r.changed}</dd></div>`)}</dl>
${rooms.length > shown.length && html`<p class="more">and ${count(rooms.length - shown.length, "more room")}</p>`}
</div>
<dl class="facts">
<div><dt>Move-in</dt><dd>${dates.moveIn}</dd>${i.byHand && html`<dd class="by">${BY_HAND}</dd>`}</div>
<div><dt>Move-out</dt><dd>${dates.moveOut}</dd></div>
<div><dt>Ratings entered</dt><dd>${entered.length ? daysText(entered) : "None"}</dd></div>
</dl>
</section>`;
}

/** The navy head of a main part: its name, how many, and at most one more thing. */
const plate = (id: string, title: string, many: number, more: Part = null) => html`<header class="plate">${NIGHT}<h2 id="${id}">${title}${many > 0 && html` <span>${many}</span>`}</h2>${more}</header>`;

// ------------------------------------------------------------------ the room map

function map(c: Ctx): Part {
  const drawn = roomMap(c.i, c.items, c.floor);
  return drawn && html`<section class="new-page">
${plate("map", "Room map", 0, html`<p class="lead">${drawn.note}</p>`)}
${drawn.key}
${drawn.drawing}
${drawn.list}
${drawn.sizes}
</section>`;
}

// ------------------------------------------------------------------ page 2

/** Only what the table can't show by itself: that nothing changed, or that nobody could tell. "Nothing" is only said about items that were compared. */
function findings(c: Ctx): string {
  const n = (...k: Kind[]) => of(c, ...k).length;
  const all = c.items.length;
  const compared = all - n("gap", "todo");
  if (n("worse", "mark")) return "";
  if (compared === 0) return n("todo") ? "" : c.items.every((x) => x.moveOut.rating === null) ? "Nobody could check anything at move-out, so this report can’t say if anything changed." : "Nothing could be compared. Every item is missing a rating.";
  return compared === all ? "Nothing got worse." : `Nothing got worse among the ${count(compared, "item")} that could be compared.`;
}

/** The last column at a glance: the label a person chose, or why there is none. */
function outcome(item: Item): Markup {
  const kind = kindOf(item);
  if ((kind === "worse" || kind === "mark") && item.decision?.label) return html`<span class="in ${item.decision.label}">${icon(item.decision.label)}${labelName(item.decision.label)}</span>`;
  if (kind !== "gap" && kind !== "todo" && !item.decision && needsDecision(item)) return html`<b>Not decided yet</b>`;
  return html`<span class="quiet">${kind === "worse" ? "No label needed" : CHANGE[kind]}</span>`;
}

function fromTo(item: Item): Markup {
  const was = item.moveIn.rating, now = item.moveOut.rating;
  const end = now && html`<b class="${now === 1 && "red"}">${now}</b>`;
  if (was && now) return html`<b>${was}</b> to ${end}`;
  if (was) return html`was <b>${was}</b>`;
  return now ? html`now ${end}` : html`Not rated`;
}

function glance(c: Ctx): Markup {
  const rooms = [...new Set(c.items.map((x) => x.room))];
  // A room longer than half a page is cut into parts, so its name is on every page it runs over.
  const parts = rooms.flatMap((room) => {
    const own = c.items.filter((x) => x.room === room);
    if (own.length <= 24) return [{ room, items: own }];
    return Array.from({ length: Math.ceil(own.length / 16) }, (_, n) => ({ room: n ? `${room}, continued` : room, items: own.slice(n * 16, n * 16 + 16) }));
  });
  return html`<section class="new-page">
${plate("all", "Condition at a glance", 0, findings(c) && html`<p class="lead">${findings(c)}</p>`)}
<p class="keys"><span>${keyBlock("held")}At move-out</span><span>${keyBlock("lost")}Lost since move-in</span>${of(c, "better").length > 0 && html`<span>${keyBlock("gained")}Gained</span>`}${c.items.some((x) => x.moveOut.rating === null && x.moveIn.rating !== null) && html`<span>${keyBlock("unknown")}Not seen at move-out</span>`}<span>5 excellent, 4 good, 3 fair, 2 poor, 1 unsafe</span></p>
<table class="all ${c.items.length > 32 && "dense"}" aria-labelledby="all">
${parts.map((part) => html`<tbody>${part.items.map((x, n) => html`<tr>${n === 0 && html`<th class="room" scope="rowgroup" rowspan="${part.items.length}">${part.room}</th>`}
<td><a href="#item-${x.number}">${x.name}</a></td><td class="scale-in">${scale(x, "small")}</td><td class="was">${fromTo(x)}</td><td class="is">${outcome(x)}</td></tr>`)}</tbody>`)}
</table>
</section>`;
}

// ------------------------------------------------------------------ one item in full

function sideOf(item: Item, when: When, date: Part): Markup {
  const s = item[when];
  const reason = when === "moveOut" && item.moveOut.status === "not_checked" ? item.moveOut.notCheckedReason.trim() : "";
  return html`<div>
${date && html`<p class="date"><b>${sideName[when]}</b> ${date}</p>`}
<p><span class="rate ${s.rating === 1 && "red"}">${ratingText(s.rating)}</span></p>
${reason && html`<p class="said">${reason}</p>`}
${s.note.trim() ? html`<p class="said">${s.note.trim()}</p>` : !reason && html`<p class="quiet">No note</p>`}
</div>`;
}

/** What an item says that wasn’t in the move-in record. */
const addedWords = (i: Inspection) => (i.byHand ? "Added after the move-in record" : "Added by hand, not in the move-in file");

const whereOf = (c: Ctx, item: Item) =>
  [item.room, ageText(item.ageAtMoveIn), item.addedLater && addedWords(c.i), item.moveIn.photos.length + item.moveOut.photos.length === 0 && "No photos"].filter((x): x is string => Boolean(x));

/** One item in full: both ratings, both notes, both photos, and whatever was decided. */
function itemBlock(c: Ctx, item: Item): Markup {
  const kind = kindOf(item);
  const written = item.moveIn.note.length + item.moveOut.note.length + (item.decision?.note.length ?? 0);
  const shots = item.moveIn.photos.length + item.moveOut.photos.length;
  const label = kind !== "gap" && kind !== "todo" ? item.decision?.label : null;
  const why = kind === "gap" || kind === "todo" ? gapWords(item) : verdict(item);
  return html`<article class="item ${(written > 1400 || shots > 6) && "long"}" id="item-${item.number}">
<header><div class="name"><h3 class="${item.name.length > 44 && "longname"}">${item.name}</h3>${isUnsafe(item) && unsafeTag}${label ? labelTag(label) : html`<span class="tag none">${kind === "gap" ? "Can’t be compared" : kind === "todo" ? "Not walked yet" : item.decision || !needsDecision(item) ? "No label needed" : "Not decided yet"}</span>`}</div>${scale(item, "large")}</header>
<div class="where">${whereOf(c, item).map((line) => html`<p>${line}</p>`)}</div>
<div class="proof">
<div class="sides ${Math.max(item.moveIn.note.length, item.moveOut.note.length) > 700 && "stack"}">${sideOf(item, "moveIn", c.dates.moveIn)}${sideOf(item, "moveOut", c.dates.moveOut)}</div>
${!isSpread(item) && photoPair(c, item)}
${why && html`<div class="who">${why}</div>`}
</div>
${isSpread(item) && photoPair(c, item)}
</article>`;
}

/** One shape for both sides of a pair, so they line up. Upright photos get a taller one, and every photo is shown whole. */
const boxOf = (item: Item) => {
  const shapes = [...item.moveIn.photos, ...item.moveOut.photos].map((p) => (p.width > 0 && p.height > 0 ? p.width / p.height : 4 / 3));
  return Math.min(1.9, Math.max(1.12, Math.min(...shapes))).toFixed(3);
};

/** Close-ups come on top of the view that matches move-in. Then every photo gets the same size, three to a row across the page, so none turns into a stamp. */
const isSpread = (item: Item) => item.moveIn.photos.length !== item.moveOut.photos.length && Math.max(item.moveIn.photos.length, item.moveOut.photos.length) > 1;

function photoPair(c: Ctx, item: Item): Part {
  if (item.moveIn.photos.length + item.moveOut.photos.length === 0) return null;
  const spread = isSpread(item);
  const side = (when: When) => {
    const own = item[when].photos;
    if (own.length === 0) return [html`<figure class="shot"><div class="none">No ${sideName[when].toLowerCase()} photo</div></figure>`];
    return own.map((p, n) => shot(c, item, when, p, own.length > 1 ? n + 1 : 0, spread));
  };
  const both = [side("moveIn"), side("moveOut")] as const;
  // The same number on both sides stands in two columns: move-in left, move-out right, one row for each view.
  const shots = spread ? both.flat() : both[0].flatMap((x, n) => [x, both[1][n]!]);
  return html`<div class="shots ${spread && "spread"}" style="--box:${boxOf(item)}">${shots}</div>`;
}

function shot(c: Ctx, item: Item, when: When, p: Photo, n: number, named: boolean): Markup {
  const data = c.photos.get(p.id);
  const added = dateText(localDay(p.addedAt) || "");
  const late = localDay(p.addedAt) && added !== c.dates[when];
  return html`<figure class="shot">
${data ? html`<img src="${trusted(data)}" alt="${item.name}, ${item.room}. ${sideName[when]}${n ? ` photo ${n}` : ""}, ${c.dates[when]}">` : html`<div class="none">This ${sideName[when].toLowerCase()} photo couldn’t be opened</div>`}
<figcaption>${[n > 0 ? `${sideName[when]} photo ${n}` : !late ? `${sideName[when]} photo, ${c.dates[when]}` : named && `${sideName[when]} photo`, late && `Added to the record ${added}`].filter(Boolean).join(". ")}${p.origin?.found === "ai" && html`<b class="ai">${originWords(p.origin)}</b>`}</figcaption>
</figure>`;
}

/** What has to be said under the evidence. A label a person changed always says so, and so does one the tool wasn’t sure about. */
function verdict(item: Item): Part {
  const d = item.decision;
  const held = kindOf(item) === "mark" && html`<p>${item.moveOut.rating === item.moveIn.rating ? "Same rating" : "Better rating"}, ${d ? "" : "maybe a "}new mark.</p>`;
  if (!d) {
    const open = needsDecision(item) && html`<p><b>Not decided yet.</b></p>`;
    return held || open ? [held, open] : null;
  }
  const s = isCurrent(item) ? item.suggestion : null;
  const changed = d.suggested && d.suggested !== d.label ? html`<p class="own">Changed by a person: the tool had suggested ${labelName(d.suggested)}.</p>`
    : !d.suggested && s?.status === "ok" && s.mark === "already_there" && d.label ? html`<p class="own">Changed by a person: the tool had read this as an old mark.</p>` : null;
  const unsure = !d.suggested && s?.status === "unsure" && html`<p>The tool wasn’t sure. A person decided.</p>`;
  const note = d.note.trim() ? html`<p class="said"><b>Their note:</b> ${d.note.trim()}</p>` : null;
  return held || changed || unsure || note ? [held, changed, unsure, note] : null;
}

const gapWords = (item: Item): Part =>
  kindOf(item) === "todo" ? "Nobody has looked at this item at move-out yet."
  : html`<b>Can’t be compared:</b> no ${item.moveIn.rating !== null ? "move-out" : item.moveOut.rating !== null ? "move-in" : "move-in or move-out"} rating. ${nextStepForGap(item)}`;

// ------------------------------------------------------------------ urgent, then everything else that changed

function urgent(c: Ctx): Part {
  const unsafe = fixList(c.items).filter(isUnsafe);
  if (unsafe.length === 0) return null;
  return html`<section class="${!c.short && "new-page"}">
${plate("urgent", "Urgent", unsafe.length)}
${unsafe.map((x) => itemBlock(c, x))}
</section>`;
}

function changes(c: Ctx): Part {
  const changed = of(c, "worse", "mark");
  if (changed.length === 0) return null;
  const here = changed.filter((x) => !isUnsafe(x));
  const above = changed.filter(isUnsafe);
  const better = of(c, "better").length; // a change too, listed on its own because it needs no label
  const helped = changed.some((x) => x.decision?.suggested);
  const other = changed.filter((x) => x.decision?.suggested && x.decision.suggested !== x.decision.label).length;
  const lead = [
    changed.every((x) => x.decision) && (helped ? `AI suggested labels. A person chose every one${other ? ` and changed ${other}` : ""}.` : "A person chose every label."),
    better > 0 && `${better} got better.`,
    above.length > 0 && `${here.length === 0 ? "All of it is" : above.length === 1 ? "1 is" : `${above.length} are`} under Urgent.`,
  ];
  return html`<section class="${!c.short && !c.items.some(isUnsafe) && "new-page"}">
${plate("changed", "What changed", changed.length + better, html`<p class="lead">${lead.filter(Boolean).join(" ")}</p>
<dl class="meanings">${LABELS.map((l) => html`<div><dt class="${l.value}"><span class="n">${changed.filter((x) => x.decision?.label === l.value).length}</span>${icon(l.value)}${labelName(l.value)}</dt><dd>${l.meaning}</dd></div>`)}</dl>`)}
${here.map((x) => itemBlock(c, x))}
</section>`;
}

// ------------------------------------------------------------------ no label: can't be compared, better, unchanged

function pair(c: Ctx, item: Item, foot: Part): Markup {
  const written = item.moveIn.note.length + item.moveOut.note.length;
  return html`<article class="pair ${written > 1400 && "long"}" id="item-${item.number}">
<div><h3>${item.name}</h3><p class="where">${item.room}${item.addedLater && `. ${addedWords(c.i)}`}</p></div>${sideOf(item, "moveIn", null)}${sideOf(item, "moveOut", null)}
${foot && html`<div class="foot">${foot}</div>`}
${photoPair(c, item)}
</article>`;
}
/** Items with nothing more to say than their rating, three to a line. */
const still = (c: Ctx, items: Item[], says: (x: Item) => string) => html`<div class="still">${items.map((x) => html`<article id="item-${x.number}"><h3>${x.name}</h3><p>${x.room}${x.addedLater && `. ${addedWords(c.i)}`}</p><p>${says(x)}</p></article>`)}</div>`;
const bare = (x: Item) => !x.moveIn.note.trim() && !x.moveOut.note.trim() && x.moveIn.photos.length + x.moveOut.photos.length === 0;

/** The two dates over a list, printed again at the top of every page the list runs over. */
const pairs = (c: Ctx, items: Item[], foot: (x: Item) => Part) => html`<div class="pairs"><div class="over"><div class="pair side-of"><div></div><p><b>Move-in</b> ${c.dates.moveIn}</p><p><b>Move-out</b> ${c.dates.moveOut}</p></div></div><div class="under">${items.map((x) => pair(c, x, foot(x)))}</div></div>`;

function rest(c: Ctx): Markup {
  const left = (...k: Kind[]) => of(c, ...k).filter((x) => !isUnsafe(x));
  const gap = left("gap", "todo"), better = left("better"), same = left("same");
  // With more than a few, what to do next is said once over each group instead of under every item.
  const stepOf = (x: Item) => (kindOf(x) === "todo" ? "Nobody has looked here at move-out yet." : nextStepForGap(x));
  const steps = gap.length > 2 ? [...new Set(gap.map(stepOf))] : [];
  // When one reason explains many items, such as a changed lock, it is said once.
  const reasons = new Set(gap.map((x) => x.moveOut.notCheckedReason.trim()));
  const oneReason = gap.length > 3 && steps.length === 1 && reasons.size === 1 && gap.every((x) => bare(x) && x.moveIn.rating !== null) ? [...reasons][0]! : "";
  const plain = same.filter((x) => bare(x) && !x.decision && !needsDecision(x)), noted = same.filter((x) => !plain.includes(x));
  const undecided = (x: Item) => !x.decision && needsDecision(x) && html`<b>Not decided yet.</b>`;
  return html`${gap.length > 0 && html`<section>
<h2 class="small" id="gaps">Can’t be compared <span>${gap.length}</span></h2>
<p class="lead">A rating is missing, so there is no label.${steps.length === 1 && ` ${steps[0]}`}</p>
${oneReason ? html`<p class="lead"><b>The same reason for all ${gap.length}:</b> ${oneReason}</p>${still(c, gap, (x) => `${ratingText(x.moveIn.rating)} at move-in`)}`
    : steps.length > 1 ? steps.map((step) => html`<p class="lead step">${step}</p>${pairs(c, gap.filter((x) => stepOf(x) === step), () => null)}`)
    : pairs(c, gap, (x) => !steps.length && (kindOf(x) === "todo" ? gapWords(x) : nextStepForGap(x)))}
</section>`}
${better.length > 0 && html`<section>
<h2 class="small">Got better <span>${better.length}</span></h2>
${pairs(c, better, (x) => undecided(x) || (x.decision?.note.trim() && html`<b>Note from the person who checked it:</b> <span class="said">${x.decision.note.trim()}</span>`))}
</section>`}
${same.length > 0 && html`<section>
<h2 class="small">Unchanged <span>${same.length}</span></h2>
${noted.length > 0 && pairs(c, noted, (x) => undecided(x) || (x.decision && `A person found no new mark.${x.decision.note.trim() ? ` ${x.decision.note.trim()}` : ""}`))}
${plain.length > 0 && html`${still(c, plain, (x) => `${ratingText(x.moveOut.rating)} on both dates`)}`}
</section>`}`;
}

// ------------------------------------------------------------------ the last page, printable on its own

function toFix(c: Ctx): Markup {
  const items = fixList(c.items);
  const unseen = c.items.filter((x) => x.moveOut.rating === null);
  const row = (x: Item, problem: string) => html`<tr><td class="tick"><span class="box"></span></td>
<td class="what"><b>${x.name}</b><span>${x.room}</span></td><td class="said">${problem}</td><td class="trade">${tradeOf(x)}</td><td class="done"></td></tr>`;
  const group = (name: Part, own: Item[], problem: (x: Item) => string) => own.length > 0 && html`<tbody class="group"><tr><th colspan="5" scope="colgroup">${name}</th></tr></tbody>
<tbody>${own.map((x) => row(x, problem(x)))}</tbody>`;
  const problem = (x: Item) => brief(problemOf(x), x);
  const place = [c.i.unit, c.i.building].filter(Boolean).join(", ");
  return html`<section class="${items.length + unseen.length > 0 && "new-page fix-page"}">
${plate("fix", "Fix before the next tenant", items.length, html`<p class="lead">${items.length === 0 ? (unseen.length ? `Nothing on the list yet, but ${count(unseen.length, "item")} ${unseen.length === 1 ? "has" : "have"} no move-out rating.` : "Nothing was rated poor or unsafe, and nothing was labelled maintenance.") : `${place}`}</p>`)}
${items.length + unseen.length > 0 && html`<table class="jobs ${items.length + unseen.length > 14 && "dense"}" aria-labelledby="fix">
<thead><tr><th scope="col" class="tick"></th><th scope="col" class="what">What</th><th scope="col">Problem</th><th scope="col" class="trade">Trade</th><th scope="col" class="done">Done on</th></tr></thead>
${group(html`<span class="red">${icon("unsafe")}Unsafe, fix first</span>`, items.filter(isUnsafe), problem)}
${group("Poor", items.filter((x) => x.moveOut.rating === 2), problem)}
${group("Fair or better, labelled maintenance", items.filter((x) => x.moveOut.rating! > 2), problem)}
${group("Still to check", unseen, (x) => brief([x.moveOut.notCheckedReason.trim(), x.moveOut.note.trim()].filter(Boolean).join(". ") || "Not walked yet.", x))}
</table>`}
</section>`;
}

/** Looks at the first bytes, not the file name, to say what kind of picture it is. */
function pictureType(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(1, 4).toString("latin1") === "PNG") return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b.subarray(0, 3).toString("latin1") === "GIF") return "image/gif";
  return null;
}

/** One photo that can't be read must not cost the person the whole report. */
async function embed(p: Photo, readPhoto: ReadPhoto): Promise<string | null> {
  try {
    const bytes = await readPhoto(p);
    const type = pictureType(bytes);
    return type && `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}
