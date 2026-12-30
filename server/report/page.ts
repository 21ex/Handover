import { readFileSync } from "node:fs";
import { canFinish, fixList, isCurrent, isUnsafe, needsDecision, nextStepForGap } from "../../shared/compare.ts";
import { LABELS, labelName, type Inspection, type Item, type Label, type Photo, type Rating, type When } from "../../shared/types.ts";
import { roomKind, rowsOf } from "../../web/src/art/kind.ts";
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
}
const sideName: Record<When, string> = { moveIn: "Move-in", moveOut: "Move-out" };
const CHANGE: Record<Kind, string> = {
  worse: "Got worse", mark: "Same rating, new mark", better: "Got better", same: "Unchanged", gap: "Can’t be compared", todo: "Not walked yet",
};

export async function renderReport(i: Inspection, readPhoto: ReadPhoto): Promise<string> {
  const roomOrder = new Map([...new Set([...i.rooms, ...i.items.map((x) => x.room)])].map((room, n) => [room, n]));
  const items = [...i.items].sort((a, b) => roomOrder.get(a.room)! - roomOrder.get(b.room)! || a.number - b.number);
  const photos = new Map<string, string | null>();
  for (const p of items.flatMap((x) => [...x.moveIn.photos, ...x.moveOut.photos])) photos.set(p.id, await embed(p, readPhoto));
  const c: Ctx = { i, items, photos, dates: { moveIn: dateText(i.moveInDate), moveOut: dateText(i.moveOutDate) }, decided: daysOf(items.map((x) => x.decision?.at)), short: items.length <= 14 };

  const place = [i.unit, i.building].filter(Boolean).join(", ") || "Apartment";
  const body = html`<main>
${cover(c)}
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

const diamond = (x: number, y: number, r: number, fill: string, line: number) =>
  `<path d="M${x} ${y - r}l${r} ${r}l${-r} ${r}l${-r} ${-r}z" fill="${fill}" stroke="#0b1825" stroke-width="${line}" stroke-linejoin="round"/>`;
const NOW = "#2f7fc1";

/** Where the item stood on both dates, from 1 at the left to 5. Hollow is move-in, blue is move-out. The words beside it say the same. */
function scale(item: Item, size: "small" | "large"): Markup {
  const was = item.moveIn.rating, now = item.moveOut.rating;
  const large = size === "large";
  const [step, edge, y, r, line] = large ? [37, 9, 9, 6.5, 1.3] : [18.5, 6, 6, 4.2, 1];
  const x = (n: Rating) => edge + (n - 1) * step;
  const width = edge * 2 + step * 4;
  const marks = ([1, 2, 3, 4, 5] as Rating[]).map((n) => {
    const on = n === was || n === now;
    return `<path d="M${x(n)} ${y - 2.5}v5" stroke="#8296a8" stroke-width=".75"/>` +
      (large ? `<text x="${x(n)}" y="28" text-anchor="middle" font-size="8.5" font-weight="${on ? 700 : 400}" fill="${on ? "#0b1825" : "#5a6d7f"}">${n}</text>` : "");
  }).join("");
  const between = was && now && was !== now ? `<path d="M${x(was)} ${y}H${x(now)}" stroke="#0b1825" stroke-width="${large ? 2.6 : 1.7}"/>` : "";
  const both = was !== null && was === now;
  return trusted(`<svg class="scale" viewBox="0 0 ${width} ${large ? 31 : 12}" aria-hidden="true"><path d="M${x(1)} ${y}H${x(5)}" stroke="#a9b8c6" stroke-width=".75"/>${marks}${between}` +
    `${was ? diamond(x(was), y, both ? r + (large ? 2.2 : 1.6) : r, "#fff", line) : ""}${now ? diamond(x(now), y, both ? r - (large ? 1.2 : 0.9) : r, NOW, line) : ""}</svg>`);
}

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
  return trusted(`<svg class="home" viewBox="${box}" preserveAspectRatio="xMaxYMax meet" aria-hidden="true"><defs>${[...new Set(kinds)].map((k) => `<image id="art-${k}" width="${wide}" height="${tall.toFixed(1)}" href="data:image/webp;base64,${drawing(k)}"/>`).join("")}</defs>` +
    `${spots.map((s) => `<use href="#art-${s.kind}" x="${s.x.toFixed(1)}" y="${s.y.toFixed(1)}"/>`).join("")}</svg>`);
}

// ------------------------------------------------------------------ page 1

const NIGHT = trusted(`<svg class="night" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><rect width="1" height="1" fill="#0b1825"/></svg>`);

function cover(c: Ctx): Markup {
  const { i, dates } = c;
  const missing = canFinish(i).missing;
  const n = (...k: Kind[]) => of(c, ...k).length;
  const unsafe = c.items.filter(isUnsafe).length;
  const title = i.unit.trim() || i.building.trim() || "Apartment";
  const under = i.unit.trim() ? i.building.trim() : "";
  const longest = Math.max(...title.split(/\s+/).map((w) => w.length));
  const size = title.length > 46 || longest > 17 ? "longer" : title.length > 22 || longest > 10 ? "long" : "";
  const rows = [["changed", n("worse", "mark"), "changed"], ["gap", n("gap"), "can’t be compared"], ["todo", n("todo"), "not walked yet"], ["red", unsafe, "unsafe"]] as const;
  const entered = daysOf(c.items.map((x) => (x.moveOut.rating === null ? null : x.moveOut.enteredAt)));
  return html`<section class="cover">
${NIGHT}
${building(c)}
<div class="words">
<p class="kind-of">Move-out inspection report</p>
<h1 class="${size}">${title}</h1>
${under && html`<p class="building ${under.length > 30 && "long"}">${under}</p>`}
<div class="low">
${!i.finishedAt && html`<p class="draft"><b>Draft.</b> This inspection isn’t finished${missing.length > 0 && `: ${list(missing)}`}.</p>`}
${c.items.every((x) => x.moveOut.rating === null) && c.items.length > 0 && html`<p class="say">${n("todo") ? "Nothing has been checked at move-out yet." : "Nobody could check anything at move-out."}</p>`}
<dl class="tally ${c.items.length > 99 && "wide"}">
<div><dt>${c.items.length === 1 ? "item" : "items"} in ${count(new Set(c.items.map((x) => x.room)).size, "room")}</dt><dd>${c.items.length}</dd></div>
${rows.filter(([, many]) => many > 0).map(([kind, many, words]) => html`<div class="${kind === "red" && "red"}"><dt>${words}</dt><dd>${many}</dd></div>`)}
</dl>
<dl class="facts">
<div><dt>Move-in</dt><dd>${dates.moveIn}</dd></div>
<div><dt>Move-out</dt><dd>${dates.moveOut}</dd></div>
<div><dt>Ratings entered</dt><dd>${entered.length ? daysText(entered) : "None"}</dd></div>
</dl>
</div>
</div>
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
<h2 id="all">Condition at a glance</h2>
${findings(c) && html`<p class="lead">${findings(c)}</p>`}
<p class="keys"><span>${trusted(`<svg viewBox="0 0 12 12" aria-hidden="true">${diamond(6, 6, 4.6, "#fff", 1.2)}</svg>`)}Move-in</span><span>${trusted(`<svg viewBox="0 0 12 12" aria-hidden="true">${diamond(6, 6, 4.6, NOW, 1.2)}</svg>`)}Move-out</span><span>5 excellent, 4 good, 3 fair, 2 poor, 1 unsafe</span></p>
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

const whereOf = (item: Item) =>
  [item.room, ageText(item.ageAtMoveIn), item.addedLater && "Added by hand, not in the move-in file", item.moveIn.photos.length + item.moveOut.photos.length === 0 && "No photos"].filter((x): x is string => Boolean(x));

/** One item in full: both ratings, both notes, both photos, and whatever was decided. */
function itemBlock(c: Ctx, item: Item): Markup {
  const kind = kindOf(item);
  const written = item.moveIn.note.length + item.moveOut.note.length + (item.decision?.note.length ?? 0);
  const shots = item.moveIn.photos.length + item.moveOut.photos.length;
  const label = kind !== "gap" && kind !== "todo" ? item.decision?.label : null;
  const why = kind === "gap" || kind === "todo" ? gapWords(item) : verdict(item);
  return html`<article class="item ${(written > 1400 || shots > 6) && "long"}" id="item-${item.number}">
<header><div class="name"><h3 class="${item.name.length > 44 && "longname"}">${item.name}</h3>${isUnsafe(item) && unsafeTag}${label ? labelTag(label) : html`<span class="tag none">${kind === "gap" ? "Can’t be compared" : kind === "todo" ? "Not walked yet" : item.decision || !needsDecision(item) ? "No label needed" : "Not decided yet"}</span>`}</div>${scale(item, "large")}</header>
<div class="where">${whereOf(item).map((line) => html`<p>${line}</p>`)}</div>
<div class="proof">
<div class="sides ${Math.max(item.moveIn.note.length, item.moveOut.note.length) > 700 && "stack"}">${sideOf(item, "moveIn", c.dates.moveIn)}${sideOf(item, "moveOut", c.dates.moveOut)}</div>
${photoPair(c, item)}
${why && html`<div class="who">${why}</div>`}
</div>
</article>`;
}

/** One shape for both sides of a pair, so they line up. Upright photos get a taller one, and every photo is shown whole. */
const boxOf = (item: Item) => {
  const shapes = [...item.moveIn.photos, ...item.moveOut.photos].map((p) => (p.width > 0 && p.height > 0 ? p.width / p.height : 4 / 3));
  return Math.min(1.9, Math.max(1.12, Math.min(...shapes))).toFixed(3);
};

function photoPair(c: Ctx, item: Item): Part {
  if (item.moveIn.photos.length + item.moveOut.photos.length === 0) return null;
  const side = (when: When) => {
    const own = item[when].photos;
    if (own.length === 0) return html`<div class="side"><figure class="shot"><div class="none">No ${sideName[when].toLowerCase()} photo</div></figure></div>`;
    // One prints large. More go in pairs, with a large one first if the number is odd, so no gap is left.
    const large = own.length % 2;
    return html`<div class="side">${own.map((p, n) => shot(c, item, when, p, n >= large, own.length > 1 ? n + 1 : 0))}</div>`;
  };
  return html`<div class="shots" style="--box:${boxOf(item)}">${side("moveIn")}${side("moveOut")}</div>`;
}

function shot(c: Ctx, item: Item, when: When, p: Photo, half: boolean, n: number): Markup {
  const data = c.photos.get(p.id);
  const added = dateText(localDay(p.addedAt) || "");
  const late = localDay(p.addedAt) && added !== c.dates[when];
  return html`<figure class="shot ${half && "half"}">
${data ? html`<img src="${trusted(data)}" alt="${item.name}, ${item.room}. ${sideName[when]}${n ? ` photo ${n}` : ""}, ${c.dates[when]}">` : html`<div class="none">This ${sideName[when].toLowerCase()} photo couldn’t be opened</div>`}
<figcaption>${[n > 0 ? `${sideName[when]} photo ${n}` : !late && `${sideName[when]} photo, ${c.dates[when]}`, late && `Added to the record ${added}`].filter(Boolean).join(". ")}</figcaption>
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
<h2 id="urgent">Urgent <span>${unsafe.length}</span></h2>
${unsafe.map((x) => itemBlock(c, x))}
</section>`;
}

function changes(c: Ctx): Part {
  const changed = of(c, "worse", "mark");
  if (changed.length === 0) return null;
  const here = changed.filter((x) => !isUnsafe(x));
  const above = changed.filter(isUnsafe);
  const helped = changed.some((x) => x.decision?.suggested);
  const other = changed.filter((x) => x.decision?.suggested && x.decision.suggested !== x.decision.label).length;
  const lead = [
    changed.every((x) => x.decision) && (helped ? `AI suggested labels. A person chose every one${other ? ` and changed ${other}` : ""}.` : "A person chose every label."),
    above.length > 0 && `${here.length === 0 ? "All of it is" : above.length === 1 ? "1 is" : `${above.length} are`} under Urgent.`,
  ];
  return html`<section class="${!c.short && !c.items.some(isUnsafe) && "new-page"}">
<h2 id="changed">What changed <span>${changed.length}</span></h2>
<p class="lead">${lead.filter(Boolean).join(" ")}</p>
<dl class="meanings">${LABELS.map((l) => html`<div><dt><span class="n">${changed.filter((x) => x.decision?.label === l.value).length}</span>${labelTag(l.value)}</dt><dd>${l.meaning}</dd></div>`)}</dl>
${here.map((x) => itemBlock(c, x))}
</section>`;
}

// ------------------------------------------------------------------ no label: can't be compared, better, unchanged

function pair(c: Ctx, item: Item, foot: Part): Markup {
  const written = item.moveIn.note.length + item.moveOut.note.length;
  return html`<article class="pair ${written > 1400 && "long"}" id="item-${item.number}">
<div><h3>${item.name}</h3><p class="where">${item.room}${item.addedLater && ". Added by hand, not in the move-in file"}</p></div>${sideOf(item, "moveIn", null)}${sideOf(item, "moveOut", null)}
${foot && html`<div class="foot">${foot}</div>`}
${photoPair(c, item)}
</article>`;
}
/** Items with nothing more to say than their rating, three to a line. */
const still = (items: Item[], says: (x: Item) => string) => html`<div class="still">${items.map((x) => html`<article id="item-${x.number}"><h3>${x.name}</h3><p>${x.room}${x.addedLater && ". Added by hand, not in the move-in file"}</p><p>${says(x)}</p></article>`)}</div>`;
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
${oneReason ? html`<p class="lead"><b>The same reason for all ${gap.length}:</b> ${oneReason}</p>${still(gap, (x) => `${ratingText(x.moveIn.rating)} at move-in`)}`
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
${plain.length > 0 && html`${still(plain, (x) => `${ratingText(x.moveOut.rating)} on both dates`)}`}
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
<h2 id="fix">Fix before the next tenant ${items.length > 0 && html`<span>${items.length}</span>`}</h2>
<p class="lead">${items.length === 0 ? (unseen.length ? `Nothing on the list yet, but ${count(unseen.length, "item")} ${unseen.length === 1 ? "has" : "have"} no move-out rating.` : "Nothing was rated poor or unsafe, and nothing was labelled maintenance.") : `${place}`}</p>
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
