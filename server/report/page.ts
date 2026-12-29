import { canFinish, fixList, isCurrent, isUnsafe, needsDecision, nextStepForGap, plural, whyNotComparable } from "../../shared/compare.ts";
import { LABELS, labelName, RATINGS, type Inspection, type Item, type Photo, type When } from "../../shared/types.ts";
import { labelOf, problemOf, tradeOf, urgencyOf } from "./csv.ts";
import { html, toText, trusted, type Markup, type Part } from "./markup.ts";
import { reportStyle } from "./style.ts";
import { count, dateText, kindOf, list, localDay, ratingText, timeBetween, type Kind } from "./words.ts";

export type ReadPhoto = (p: Photo) => Promise<Buffer>;

/** What is needed to draw any part of the report. */
interface Ctx {
  i: Inspection;
  items: Item[]; // in walking order
  photos: Map<string, string | null>; // photo id -> the picture itself, or null if it couldn't be read
  dates: Record<When, string>;
}
const sideName: Record<When, string> = { moveIn: "Move-in", moveOut: "Move-out" };
const CHANGE: Record<Kind, string> = {
  worse: "Got worse", mark: "Same rating, new mark", better: "Got better", same: "Unchanged", gap: "Can’t be compared", todo: "Not walked yet",
};
const changeText = (item: Item) =>
  kindOf(item) === "mark" && item.moveOut.rating! > item.moveIn.rating! ? "Got better, new mark" : CHANGE[kindOf(item)];

export async function renderReport(i: Inspection, readPhoto: ReadPhoto): Promise<string> {
  const roomOrder = new Map([...new Set([...i.rooms, ...i.items.map((x) => x.room)])].map((room, n) => [room, n]));
  const items = [...i.items].sort((a, b) => roomOrder.get(a.room)! - roomOrder.get(b.room)! || a.number - b.number);
  const photos = new Map<string, string | null>();
  for (const p of items.flatMap((x) => [...x.moveIn.photos, ...x.moveOut.photos])) photos.set(p.id, await embed(p, readPhoto));
  const c: Ctx = { i, items, photos, dates: { moveIn: dateText(i.moveInDate), moveOut: dateText(i.moveOutDate) } };

  const place = [i.unit, i.building].filter(Boolean).join(", ") || "Apartment";
  return toText(html`<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${place}: move-out inspection report</title>
<style>${trusted(reportStyle(place, `Move-out inspection, ${c.dates.moveOut}`))}</style>
</head>
<body>
<main>
${top(c, place)}
${summary(c)}
${attention(c)}
${everyItem(c)}
${details(c)}
${gaps(c)}
${better(c)}
${unchanged(c)}
${howMade(c)}
${toFix(c)}
</main>
</body>
</html>
`);
}

const of = (c: Ctx, ...kinds: Kind[]) => c.items.filter((x) => kinds.includes(kindOf(x)));
const link = (item: Item) => html`<a href="#item-${item.number}">${item.name}</a>`;
const names = (items: Item[]) =>
  items.length > 4 ? `items ${list(items.map((x) => x.number).sort((a, b) => a - b).map(String))}` : list(items.map((x) => `item ${x.number} (${x.name}, ${x.room})`));
/** For the lists: enough of a long note to know what it is about. The whole note is under the item. */
function brief(text: string, item: Item): string {
  if (text.length <= 240) return text;
  return `${text.slice(0, 200).replace(/\s+\S*$/, "")}… The full note is under item ${item.number}.`;
}

function top(c: Ctx, place: string): Markup {
  const { i, dates } = c;
  const missing = canFinish(i).missing;
  return html`<header>
${!i.finishedAt && html`<p class="draft"><b>Draft.</b> This inspection isn’t finished${missing.length > 0 && `: ${list(missing)}`}.</p>`}
<p class="kind-of">Move-out inspection report</p>
<h1>${place}</h1>
<dl class="facts">
<div><dt>Move-in</dt><dd>${dates.moveIn}</dd></div>
<div><dt>Move-out</dt><dd>${dates.moveOut}</dd></div>
<div><dt>Time between</dt><dd>${timeBetween(i.moveInDate, i.moveOutDate)}</dd></div>
<div><dt>Report finished</dt><dd>${i.finishedAt ? dateText(localDay(i.finishedAt)) : "Not finished"}</dd></div>
</dl>
</header>`;
}

function summary(c: Ctx): Markup {
  const n = (k: Kind) => of(c, k).length;
  const changed = of(c, "worse", "mark");
  const rooms = new Set(c.items.map((x) => x.room)).size;
  const sentences = [
    `This report compares the apartment at move-out with its move-in record: ${count(c.items.length, "item")} in ${count(rooms, "room")}.`,
    `${changed.length === 0 ? "Nothing got worse" : `${count(n("worse"), "item")} got worse${n("mark") ? `, and ${n("mark")} more ${n("mark") === 1 ? "has a new mark even though its rating" : "have a new mark even though their ratings"} didn’t fall` : ""}`}.`,
  ];
  if (n("gap")) sentences.push(`${count(n("gap"), "item")} can’t be compared because a rating is missing: ${names(of(c, "gap"))}.`);
  if (!c.items.some(isUnsafe)) sentences.push("No item was rated unsafe.");
  const fixes = fixList(c.items).length;
  const boxes: Kind[] = ["worse", "mark", "better", "same", "gap", "todo"];
  return html`<section>
<h2>Summary</h2>
<p>${sentences.join(" ")}</p>
<dl class="counts">
${boxes.filter((k) => k !== "todo" || n(k) > 0).map((k) => html`<div><dt>${CHANGE[k]}</dt><dd>${n(k)}</dd></div>`)}
<div><dt>Items in all</dt><dd>${c.items.length}</dd></div>
</dl>
${changed.length > 0 && html`<h3 class="then">Labels a person chose for the ${count(changed.length, "item")} that needed one</h3>
<dl class="counts">
${LABELS.map((l) => html`<div><dt><b>${l.name}</b><br>${l.meaning}</dt><dd>${changed.filter((x) => x.decision?.label === l.value).length}</dd></div>`)}
</dl>`}
${fixes > 0 && html`<p class="then"><a href="#fix">What to fix before the next tenant</a> is listed at the end: ${count(fixes, "item")}.</p>`}
</section>`;
}

function attention(c: Ctx): Part {
  const unsafe = fixList(c.items).filter(isUnsafe);
  if (unsafe.length === 0) return null;
  return html`<section class="urgent">
<h2>Needs attention first</h2>
<p class="lead">${unsafe.length === 1 ? "This item was" : `These ${unsafe.length} items were`} rated unsafe at move-out.</p>
${unsafe.map((x) => html`<article>
<h3>${link(x)}, ${x.room}</h3>
<p class="said">${brief(problemOf(x), x)}</p>
<p class="quiet">Rating at move-in: ${ratingText(x.moveIn.rating)} · Label: ${labelText(x)}${tradeOf(x) && ` · Trade: ${tradeOf(x)}`}</p>
</article>`)}
</section>`;
}

function labelText(item: Item): string {
  const kind = kindOf(item);
  if (kind === "gap") return "No label";
  if (kind === "todo") return "Not walked yet";
  if (item.decision) return item.decision.label ? labelName(item.decision.label) : "No label needed";
  return needsDecision(item) ? "Not decided yet" : "No label needed";
}

function everyItem(c: Ctx): Markup {
  const rooms = [...new Set(c.items.map((x) => x.room))];
  const rate = (item: Item, when: When) => {
    const r = item[when].rating;
    if (r === null) return html`<span class="quiet">Not rated</span>`;
    return html`<span class="${r === 1 && "unsafe"}">${r}<span class="word"> ${ratingText(r).slice(2)}</span></span>`;
  };
  return html`<section class="new-page">
<h2 id="all">Every item, by room</h2>
<table class="all ${c.items.length > 28 && "dense"}" aria-labelledby="all">
<thead><tr><th scope="col">Room</th><th scope="col" class="num">Item</th><th scope="col">What was checked</th><th scope="col">Move-in</th><th scope="col">Move-out</th><th scope="col" class="change">What changed</th><th scope="col">Label</th></tr></thead>
${rooms.map((room) => {
  const inRoom = c.items.filter((x) => x.room === room);
  return html`<tbody>${inRoom.map((x, n) => html`<tr>${n === 0 && html`<th scope="rowgroup" rowspan="${inRoom.length}">${room}</th>`}
<td class="num">${x.number}</td><td class="any">${link(x)}</td><td class="nowrap">${rate(x, "moveIn")}</td><td class="nowrap">${rate(x, "moveOut")}</td><td class="change">${changeText(x)}</td><td class="${x.decision?.label && kindOf(x) !== "gap" ? "strong" : "quiet"}">${labelText(x)}</td></tr>`)}</tbody>`;
})}
</table>
<div class="key">
<p><b>Ratings.</b> ${RATINGS.map((r) => `${r.value} ${r.word.toLowerCase()}`).join(", ")}.</p>
<p><b>Labels.</b> ${LABELS.map((l) => `${l.name}: ${l.meaning.charAt(0).toLowerCase()}${l.meaning.slice(1)}`).join(". ")}.</p>
</div>
</section>`;
}

/** One item in full: both ratings, both notes, both photos, and whatever was decided. */
function itemBlock(c: Ctx, item: Item, verdict: Part): Markup {
  const side = (when: When) => {
    const s = item[when];
    const reason = when === "moveOut" && item.moveOut.status === "not_checked" ? item.moveOut.notCheckedReason.trim() : "";
    return html`<div>
<h4>${sideName[when]}, ${c.dates[when]}</h4>
<p class="rate"><span class="${s.rating === 1 && "unsafe"}">${ratingText(s.rating)}</span></p>
${reason && html`<p class="said">${reason}</p>`}
${s.note.trim() ? html`<p class="said">${s.note.trim()}</p>` : !reason && html`<p class="quiet">No note</p>`}
</div>`;
  };
  const words = item.moveIn.note.length + item.moveOut.note.length + (item.decision?.note.length ?? 0);
  const shots = item.moveIn.photos.length + item.moveOut.photos.length;
  return html`<article class="item ${(words > 1800 || shots > 6) && "long"}" id="item-${item.number}">
<header><h3>${item.number}. ${item.name}</h3><p class="chosen">${labelText(item)}</p></header>
<p class="where">${[item.room, item.ageAtMoveIn.trim() && `Age at move-in: ${item.ageAtMoveIn.trim()}`, item.addedLater && "Added by hand, not in the move-in file", shots === 0 && "No photos from either inspection"].filter(Boolean).join(" · ")}</p>
<div class="sides ${Math.max(item.moveIn.note.length, item.moveOut.note.length) > 700 && "stack"}">${side("moveIn")}${side("moveOut")}</div>
${photoPair(c, item)}
${verdict && html`<div class="verdict">${verdict}</div>`}
</article>`;
}

function photoPair(c: Ctx, item: Item): Part {
  const all = [...item.moveIn.photos, ...item.moveOut.photos];
  if (all.length === 0) return null;
  const side = (when: When) => {
    const own = item[when].photos;
    if (own.length === 0) {
      return html`<div class="side"><figure class="shot" style="--r:${ratio(all[0]!)}"><div class="none">No ${sideName[when].toLowerCase()} photo</div></figure></div>`;
    }
    // One or two print large. More go in pairs, with a large one first if the number is odd, so no gap is left.
    const large = own.length <= 2 ? own.length : own.length % 2;
    return html`<div class="side">${own.map((p, n) => shot(c, item, when, p, n >= large, own.length > 1 ? n + 1 : 0))}</div>`;
  };
  return html`<div class="shots">${side("moveIn")}${side("moveOut")}</div>`;
}

const ratio = (p: Photo) => (p.width > 0 && p.height > 0 ? Math.min(3, Math.max(0.4, p.width / p.height)) : 4 / 3).toFixed(4);

function shot(c: Ctx, item: Item, when: When, p: Photo, half: boolean, n: number, named = false): Markup {
  const data = c.photos.get(p.id);
  const added = dateText(localDay(p.addedAt) || "");
  const title = `${sideName[when]}${n ? ` photo ${n}` : ""}, ${c.dates[when]}`;
  const late = localDay(p.addedAt) && added !== c.dates[when];
  return html`<figure class="shot ${half && "half"}" style="--r:${ratio(p)}">
${data ? html`<img src="${trusted(data)}" alt="${item.name}, ${item.room}. ${title}">` : html`<div class="none">This ${sideName[when].toLowerCase()} photo couldn’t be opened</div>`}
<figcaption>${named && html`<b>${item.number}. ${item.name}</b><br>`}${title}${late && html`<br><span class="quiet">Added to the record ${added}</span>`}</figcaption>
</figure>`;
}

function details(c: Ctx): Part {
  const changed = of(c, "worse", "mark");
  if (changed.length === 0) return null;
  return html`<section class="new-page">
<h2>What changed, in detail</h2>
<p class="lead">Each item that got worse or has a new mark, in walking order. The label at the right is the one a person chose.</p>
${changed.map((x) => itemBlock(c, x, verdict(x)))}
</section>`;
}

const undecided = html`<p><b>Not decided yet.</b> A person still has to read the note and decide.</p>`;

function verdict(item: Item): Part {
  const d = item.decision;
  const held = kindOf(item) === "mark" && html`<p>${
    item.moveOut.rating === item.moveIn.rating ? `The rating is the same on both dates (${ratingText(item.moveOut.rating)})` : "The rating went up"
  }, but the move-out note ${d ? "describes" : "may describe"} a new mark.</p>`;
  if (!d) return [held, undecided];
  const s = isCurrent(item) ? item.suggestion : null;
  const chosen = d.label ? labelName(d.label) : "No label needed";
  const when = localDay(d.at) && ` on ${dateText(localDay(d.at))}`;
  let tool: Part = "The tool made no suggestion for this item.";
  if (d.suggested && d.suggested === d.label) tool = s?.reason.trim() ? `The tool suggested the same: ${s.reason.trim()}` : "The tool suggested the same.";
  else if (d.suggested) tool = html`<b>Changed by a person:</b> the tool had suggested ${labelName(d.suggested)}.`;
  else if (s?.status === "ok" && s.mark === "already_there" && d.label) tool = html`<b>Changed by a person:</b> the tool had read this as an old mark.`;
  else if (s?.status === "unsure") tool = "The tool wasn’t sure and left it to a person.";
  return [
    held,
    html`<p><b>${chosen}</b>, chosen by a person${when}. ${tool}</p>`,
    d.note.trim() && html`<p class="said"><b>Their note:</b> ${d.note.trim()}</p>`,
  ];
}

function gaps(c: Ctx): Part {
  const items = of(c, "gap", "todo");
  if (items.length === 0) return null;
  return html`<section>
<h2>Can’t be compared</h2>
<p class="lead">A rating is missing on one of the two dates, so ${items.length === 1 ? "this item has" : "these items have"} no label. Nothing was guessed.</p>
${items.map((x) => itemBlock(c, x, kindOf(x) === "todo"
    ? html`<p>Nobody has looked at this item at move-out yet.</p>`
    : [html`<p><b>Why:</b> ${whyNotComparable(x)}</p>`, html`<p><b>Next step:</b> ${nextStepForGap(x)}</p>`]))}
</section>`;
}

function better(c: Ctx): Part {
  const items = of(c, "better");
  if (items.length === 0) return null;
  return html`<section>
<h2>Got better</h2>
<p class="lead">An item that got better is a change, but it needs no label.</p>
${items.map((x) => itemBlock(c, x, !x.decision && needsDecision(x) ? undecided : x.decision?.note.trim() && html`<p class="said"><b>Note from the person who checked it:</b> ${x.decision.note.trim()}</p>`))}
</section>`;
}

function unchanged(c: Ctx): Part {
  const items = of(c, "same");
  if (items.length === 0) return null;
  const pictures = items.flatMap((x) => (["moveIn", "moveOut"] as const).flatMap((when) => x[when].photos.map((p) => shot(c, x, when, p, true, 0, true))));
  return html`<section class="${items.length <= 12 && pictures.length === 0 && "together"}">
<h2 id="same">Unchanged</h2>
<table aria-labelledby="same">
<thead><tr><th scope="col" class="num">Item</th><th scope="col">What was checked</th><th scope="col">Rating on both dates</th><th scope="col">Move-in note</th><th scope="col">Move-out note</th></tr></thead>
<tbody>${items.map((x) => html`<tr id="item-${x.number}"><td class="num">${x.number}</td><td class="any">${x.name}, ${x.room}</td><td class="nowrap"><span class="${x.moveOut.rating === 1 && "unsafe"}">${ratingText(x.moveOut.rating)}</span></td>
<td class="said any">${x.moveIn.note.trim() || html`<span class="quiet">No note</span>`}</td>
<td class="said any">${x.moveOut.note.trim() || html`<span class="quiet">No note</span>`}${x.decision && html`<br><span class="quiet">A person checked this and found no new mark.${x.decision.note.trim() && ` ${x.decision.note.trim()}`}</span>`}${!x.decision && needsDecision(x) && html`<br><b>Not decided yet</b>`}</td></tr>`)}</tbody>
</table>
${pictures.length > 0 && html`<div class="thumbs">${pictures}</div>`}
</section>`;
}

function toFix(c: Ctx): Markup {
  const items = fixList(c.items);
  if (items.length === 0) return html`<section><h2>Fix before the next tenant</h2><p>Nothing was rated poor or unsafe, and nothing was labelled maintenance.</p></section>`;
  const urgent = items.filter(isUnsafe).length;
  return html`<section class="new-page">
<h2 id="fix">Fix before the next tenant</h2>
<p class="lead">${count(items.length, "item")} rated poor or unsafe, or labelled maintenance.${urgent > 0 && ` The ${urgent === 1 ? "emergency comes" : `${urgent} emergencies come`} first: an emergency is anything rated unsafe.`}</p>
<table class="fix ${items.length > 24 && "dense"}" aria-labelledby="fix">
<thead><tr><th scope="col" class="tick">Done</th><th scope="col">Urgency</th><th scope="col">What to fix</th><th scope="col">Problem</th><th scope="col">Rating</th><th scope="col">Label</th><th scope="col">Trade</th></tr></thead>
<tbody>${items.map((x) => html`<tr><td class="tick"><span class="box"></span></td>
<td data-name="Urgency" class="${isUnsafe(x) && "strong"}">${urgencyOf(x)}</td>
<td data-name="What to fix" class="any"><b>${x.number}. ${x.name}</b><br>${x.room}</td>
<td data-name="Problem" class="said any">${brief(problemOf(x), x)}</td>
<td data-name="Rating" class="nowrap"><span class="${isUnsafe(x) && "unsafe"}">${ratingText(x.moveOut.rating)}</span></td>
<td data-name="Label">${labelOf(x) || "No label"}</td>
<td data-name="Trade">${tradeOf(x) || html`<span class="quiet">Not chosen</span>`}</td></tr>`)}</tbody>
</table>
</section>`;
}

function howMade(c: Ctx): Markup {
  const decided = of(c, "worse", "mark", "better", "same").filter((x) => x.decision);
  const read = c.items.filter((x) => x.suggestion && x.suggestion.status !== "failed");
  const same = decided.filter((x) => x.decision!.suggested && x.decision!.suggested === x.decision!.label).length;
  const changed = decided.filter((x) => x.decision!.suggested && x.decision!.suggested !== x.decision!.label).length;
  const unsure = decided.filter((x) => isCurrent(x) && x.suggestion?.status === "unsure");
  const noHelp = decided.filter((x) => !isCurrent(x) || x.suggestion?.status === "failed");
  const spoken = c.items.filter((x) => x.moveOut.via === "voice").length;
  const added = c.items.filter((x) => x.addedLater);
  const looked = c.items.filter((x) => x.photoCheck?.status === "ok").length;
  const file = c.i.sourceFile.split(/[\\/]/).at(-1)?.trim();
  const points: Part[] = [
    `The move-in record ${file ? `was loaded from the file ${file}` : "was loaded from a file"}. A person entered the move-out ratings and notes.${spoken ? ` ${count(spoken, "entry", "entries")} started as spoken notes that a person approved.` : ""}`,
    added.length > 0 && `Added by hand, not in the move-in file: ${names(added)}.`,
    "Plain code compared the two ratings to find what changed. An item with a missing rating is never compared.",
    read.length + same + changed > 0
      ? `AI read the notes and suggested labels. A person chose every label in this report. Of the suggestions, ${same} ${same === 1 ? "was" : "were"} kept and ${changed} changed.`
      : "No AI suggestions were used. A person chose every label in this report.",
    read.length > 0 && unsure.length > 0 && `The AI wasn’t sure about ${names(unsure)}, and said so.`,
    read.length > 0 && noHelp.length > 0 && `The AI couldn’t help with ${names(noHelp)}. A person decided without a suggestion.`,
    looked > 0 && `AI also compared the photos of ${count(looked, "item")} and pointed out what to look at. What it saw is only in this report if a person wrote it down.`,
    c.photos.size > 0 && "Each photo is shown under the inspection it belongs to. If it was added to the record on another day, the caption says so.",
    ...c.i.importNotes.map((n) => html`Noticed while loading the move-in file: ${n}`),
    "This report describes the condition of the apartment on the two dates, and nothing else.",
  ];
  return html`<section class="how">
<h2>How this was made</h2>
<ul>${points.filter(Boolean).map((p) => html`<li>${p}</li>`)}</ul>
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
