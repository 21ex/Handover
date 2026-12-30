import { readFileSync } from "node:fs";
import { FILL } from "./map.ts";

/** Letters and digits only pass through; everything else becomes a CSS code, so a unit name can't break out. */
const cssText = (s: string) => `"${Array.from(s, (c) => (/[A-Za-z0-9 ]/.test(c) ? c : `\\${c.codePointAt(0)!.toString(16)} `)).join("")}"`;

const FONT = '"Figtree Report", "Figtree Variable", Figtree, "Helvetica Neue", Arial, "Liberation Sans", sans-serif';
/** Headings and big numbers. */
const BIG = '"Newsreader Report", "Newsreader Variable", Newsreader, Georgia, "Times New Roman", "Liberation Serif", serif';

/** Both fonts travel inside the report, so it breaks its lines in the same places on every computer. */
const FONTS = {
  figtree: { family: "Figtree Report", axis: "wght", weights: "300 900" },
  newsreader: { family: "Newsreader Report", axis: "opsz", weights: "200 800" },
};
const kept = new Map<string, string>();
function face(font: keyof typeof FONTS, part: "latin" | "latin-ext", range: string): string {
  const { family, axis, weights } = FONTS[font];
  const name = `${font}-${part}`;
  if (!kept.has(name)) {
    try {
      const file = new URL(`../../node_modules/@fontsource-variable/${font}/files/${name}-${axis}-normal.woff2`, import.meta.url);
      kept.set(name, readFileSync(file).toString("base64"));
    } catch {
      kept.set(name, ""); // the next font in the list steps in
    }
  }
  const data = kept.get(name);
  return data ? `@font-face { font-family: "${family}"; font-weight: ${weights}; src: url(data:font/woff2;base64,${data}) format("woff2"); unicode-range: ${range}; }\n` : "";
}
/** The second file of each only comes along when a name or a note needs it. */
const faces = (text: string) => (["figtree", "newsreader"] as const).map((font) =>
  face(font, "latin", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD") +
  (/[\u0100-\u02ba\u1d00-\u1eff]/.test(text) ? face(font, "latin-ext", "U+0100-02BA,U+1D00-1EFF") : "")).join("");

/** The blue edge along the top of every page inside. Only a line of colour, so a page printed without it loses nothing. */
const EDGE = "background: linear-gradient(#04427a, #04427a) top / 100% 0.11in no-repeat;";

export const reportStyle = (where: string, what: string, text: string) => `
${faces(text)}
@page {
  size: letter; margin: 0.8in 0.75in 0.65in;
  @top-left { content: ${cssText(where)}; font: 600 8pt ${FONT}; color: #000; }
  @top-right { content: ${cssText(what)}; font: 8pt ${FONT}; color: #4a4f57; }
  @bottom-right { content: counter(page) " of " counter(pages); font: 8pt ${FONT}; color: #4a4f57; }
  @top-left-corner { content: ""; ${EDGE} } @top-left { ${EDGE} } @top-right { ${EDGE} } @top-right-corner { content: ""; ${EDGE} }
}
@page cover { margin: 0; @top-left-corner { content: none; } @top-left { content: none; } @top-right { content: none; } @top-right-corner { content: none; } @bottom-right { content: none; } }

:root {
  color-scheme: only light;
  --ink: #0b1825; --ink-2: #465a6c; --hair: #d5dde6; --rule: #8296a8; --ice: #bfe3ff;
  --wear: ${FILL.wear}; --damage: ${FILL.damage}; --maintenance: ${FILL.maintenance}; /* the room map's */
  --unsafe: #b01e10; --unsafe-in: #fdeae7; --ground: #f3f4f6;
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; background: #fff; }
body { margin: 0; color: var(--ink); font: 10pt/14pt ${FONT}; font-optical-sizing: auto; overflow-wrap: anywhere; }
h1, h2, h3, p, dl, dd, dt, ul, figure { margin: 0; padding: 0; font: inherit; }
h1, h2, h3, h4 { break-after: avoid; }
h1, h2, h3, .cover .big b, .cover .tiles dd, .meanings .n { font-family: ${BIG}; }
a { color: inherit; text-decoration: none; }
b { font-weight: 650; }
.quiet { color: var(--ink-2); }
.said { white-space: pre-line; }
.nowrap { white-space: nowrap; }
.i { width: 1.15em; height: 1.15em; flex: none; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }

/* ---- Cover: the building, and one panel with the count, the rooms and where to look first */
.night { position: absolute; inset: 0; width: 100%; height: 100%; }
.cover { page: cover; margin: 0; position: relative; overflow: hidden; width: 8.5in; height: 11in; padding: 0.7in 0.65in 0.6in; color: #fff; break-after: page; break-inside: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact;
  display: grid; grid-template-columns: minmax(0, 1fr) 2.95in; grid-template-rows: auto minmax(0, 1fr) auto; gap: 0.3in 0.1in; }
.cover > :not(.night) { position: relative; }
.cover .head { grid-column: 1 / -1; }
.cover .kind-of { font-size: 12pt; line-height: 16pt; color: #b4cbdd; }
.cover h1 { margin-top: 10pt; font-weight: 600; letter-spacing: -0.025em; line-height: 1; font-size: 66pt; }
.cover h1.long { font-size: 46pt; line-height: 1.04; }
.cover h1.longer { font-size: 30pt; line-height: 1.1; letter-spacing: -0.025em; }
.cover .building { margin-top: 8pt; font-size: 24pt; line-height: 29pt; color: #b4cbdd; letter-spacing: -0.015em; }
.cover .building.long { font-size: 17pt; line-height: 22pt; }
.cover .home { grid-column: 1; grid-row: 2; width: calc(100% + 0.4in); height: 100%; margin-left: -0.3in; min-height: 0; }
.cover .panel { grid-column: 2; grid-row: 2; align-self: center; padding: 15pt 15pt 13pt; border: 0.75pt solid #24405c; border-radius: 14pt; background: #102233; }
.cover .draft { width: fit-content; margin-top: 11pt; padding: 6pt 11pt; border: 1pt solid #7fb2dc; border-radius: 8pt; font-size: 9.5pt; line-height: 13pt; }
.cover .big { font-size: 13pt; line-height: 36pt; color: #b4cbdd; white-space: nowrap; }
.cover .big b { margin-right: 2pt; font-size: 42pt; font-weight: 600; letter-spacing: -0.02em; color: #fff; }
.cover .bar { display: block; width: 100%; height: 3pt; margin-top: 9pt; border-radius: 3pt; }
.cover .say { font-size: 15pt; line-height: 20pt; font-weight: 600; }
.cover .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 5pt; margin-top: 12pt; }
.cover .tiles div { display: flex; flex-direction: column; padding: 6pt 9pt; border-radius: 7pt; background: #13283c; }
.cover .tiles div:last-child:nth-child(odd) { grid-column: 1 / -1; }
.cover .tiles dt { order: 2; font-size: 9pt; line-height: 12pt; color: #b4cbdd; }
.cover .tiles dd { font-size: 16pt; line-height: 19pt; font-weight: 650; letter-spacing: -0.02em; }
.cover .tiles .red dt, .cover .tiles .red dd { color: #ffb4a2; }
.cover .over-rooms { display: flex; justify-content: space-between; margin: 12pt 9pt 4pt; font-size: 8.5pt; line-height: 11pt; color: #b4cbdd; }
.cover .rooms { overflow: hidden; border-radius: 7pt; background: #13283c; }
.cover .rooms div { display: flex; align-items: center; justify-content: space-between; gap: 8pt; padding: 5.5pt 9pt; }
.cover .rooms div + div { border-top: 0.5pt solid #1f3b56; }
.cover .rooms dt { font-size: 11pt; line-height: 14pt; font-weight: 600; }
.cover .rooms dt span { display: block; font-size: 9pt; line-height: 12pt; font-weight: 500; color: #ffb4a2; }
.cover .rooms dd { font-size: 11pt; line-height: 14pt; font-weight: 600; font-variant-numeric: tabular-nums; }
.cover .rooms .first { background: #04427a; }
.cover .rooms .calm { color: #86a2b9; }
.cover .tight { padding: 11pt 13pt; } .cover .tight .big { font-size: 11pt; } .cover .tight .big b { font-size: 38pt; }
.cover .tight .tiles { grid-template-columns: repeat(3, 1fr); gap: 4pt; margin-top: 9pt; }
.cover .tight .tiles div { padding: 4pt 6pt; } .cover .tight .tiles div:last-child:nth-child(odd) { grid-column: auto; }
.cover .tight .tiles dt { font-size: 8pt; line-height: 10pt; overflow-wrap: normal; } .cover .tight .tiles dd { font-size: 14pt; line-height: 17pt; }
.cover .tight .over-rooms { margin-top: 8pt; }
.cover .tight .rooms div { padding: 3.2pt 9pt; }
.cover .tight .rooms dt { display: flex; gap: 6pt; min-width: 0; font-size: 10pt; white-space: nowrap; } .cover .tight .rooms dt span { flex: none; line-height: 14pt; }
.cover .tight .rooms dt b { overflow: hidden; text-overflow: ellipsis; }
.cover .rooms dt b { font-weight: inherit; }
.cover .more { margin: 5pt 9pt 0; font-size: 9pt; line-height: 12pt; color: #b4cbdd; }
.cover .facts { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 14pt; padding-top: 12pt; border-top: 0.75pt solid #24405c; }
.cover .facts dt { font-size: 9pt; line-height: 12pt; color: #b4cbdd; }
.cover .facts dd { font-size: 12pt; line-height: 16pt; font-weight: 600; }
.cover .facts dd.by { font-size: 9pt; line-height: 12pt; font-weight: 400; color: #b4cbdd; }

/* ---- Inside */
section { margin-top: 21pt; }
.new-page { break-before: page; margin-top: 0; }
h2 { font-size: 26pt; line-height: 30pt; font-weight: 600; letter-spacing: -0.015em; }
h2 span { font-weight: 400; color: var(--ink-2); }
.plate { position: relative; overflow: hidden; padding: 11pt 15pt 12pt; border-radius: 14pt; color: #fff; break-inside: avoid; break-after: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
.plate > :not(.night) { position: relative; }
.plate h2 span { color: #7fb2dc; }
.plate .lead { margin-top: 3pt; font-size: 10pt; line-height: 14pt; color: #b4cbdd; }
.plate + .item { border-top: 0; }
h2.small { font-size: 20pt; line-height: 24pt; letter-spacing: -0.02em; }
.lead { margin-top: 5pt; font-size: 11.5pt; line-height: 16.5pt; color: var(--ink-2); text-wrap: pretty; break-after: avoid; }

.tag { display: inline-flex; align-items: center; gap: 4pt; padding: 1.5pt 8pt 1.5pt 6pt; border: 0.75pt solid currentColor; border-radius: 20pt; font-size: 10pt; line-height: 13pt; font-weight: 650; white-space: nowrap; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
/* The fill says which label, as on the room map. The words on it stay dark, because yellow or orange words can't be read on white. */
.wear { --label: var(--wear); } .damage { --label: var(--damage); } .maintenance { --label: var(--maintenance); }
.tag:is(.wear, .damage, .maintenance) { color: var(--ink); background: var(--label); }
:is(.all .is, .meanings) :is(.wear, .damage, .maintenance) .i { width: 1.5em; height: 1.5em; padding: 0.2em; border-radius: 50%; color: var(--ink); background: var(--label); print-color-adjust: exact; -webkit-print-color-adjust: exact; }
.all .is .in .i { border: 0.5pt solid var(--ink); }
.tag.unsafe { color: var(--unsafe); background: var(--unsafe-in); border-width: 1.25pt; }
.tag.none { color: var(--ink-2); border-color: var(--rule); font-weight: 500; padding-left: 8pt; }

/* ---- At a glance */
.keys { display: flex; flex-wrap: wrap; align-items: center; gap: 3pt 14pt; margin-top: 10pt; font-size: 9pt; line-height: 13pt; color: var(--ink-2); }
.keys span { display: inline-flex; align-items: center; gap: 5pt; }
.keys svg { width: 13pt; height: 8pt; }
/* ---- The room map */
.map { display: block; width: 100%; max-height: 7.6in; margin-top: 12pt; font-family: ${FONT}; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
.spots { margin: 11pt 0 0; padding: 0; list-style: none; columns: 3; column-gap: 14pt; font-size: 9pt; line-height: 12pt; }
.sizes-name { margin: 13pt 0 3pt; font-size: 10pt; }
.sizes { margin: 0; padding: 0; list-style: none; columns: 3; column-gap: 14pt; font-size: 9pt; line-height: 13pt; color: var(--ink-2); }
.sizes b { color: var(--ink); }
.spots li { break-inside: avoid; padding: 2.5pt 0; }
.spots a { display: flex; align-items: center; gap: 6pt; color: inherit; text-decoration: none; }
.spots i { flex: none; width: 16pt; height: 16pt; border-radius: 50%; box-sizing: border-box; border: 0.5pt solid var(--ink); font: 700 8pt/15pt ${FONT}; font-style: normal; text-align: center; color: #0b1825; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
.spots i.first { border: 1.5pt solid #b01e10; line-height: 13pt; }
.spots span { color: var(--ink-2); }
.spots b { color: var(--ink); }
.keys svg[viewBox="0 0 12 12"] { width: 12pt; height: 12pt; }
.all { width: 100%; margin-top: 9pt; border-collapse: collapse; font-size: 10.5pt; line-height: 14pt; }
.all th, .all td { padding: 2.6pt 8pt 2.6pt 0; text-align: left; vertical-align: middle; font-weight: 400; border-top: 0.5pt solid var(--hair); }
.all tbody { break-inside: avoid; }
.all tbody tr:first-child > * { border-top: 0.75pt solid var(--rule); }
.all tr { break-inside: avoid; }
.all th.room { vertical-align: top; width: 1.35in; padding-top: 2.9pt; font-weight: 650; border-top: 0.75pt solid var(--rule); }
.all .scale-in { width: 1.24in; padding-right: 12pt; }
.all .scale-in svg { display: block; width: 75pt; height: 8pt; }
.all .was { width: 0.62in; white-space: nowrap; color: var(--ink-2); }
.all .was b { color: var(--ink); }
.all .is { width: 1.42in; padding-right: 0; font-size: 9.5pt; }
.all .is .in { display: flex; align-items: center; gap: 4.5pt; font-weight: 600; }
.all .red { color: var(--unsafe); font-weight: 650; }
.all.dense { font-size: 9pt; line-height: 12pt; }
.all.dense th, .all.dense td { padding-top: 1.8pt; padding-bottom: 1.8pt; }
.all.dense .is { font-size: 8.5pt; }

/* ---- One item */
.item { display: grid; grid-template-columns: 1.43in 1fr; gap: 0 14pt; margin-top: 8.5pt; padding-top: 7pt; border-top: 0.75pt solid var(--rule); break-inside: avoid; }
.item.long { break-inside: auto; }
.item > header { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1.6in; gap: 0 10pt; align-items: start; break-after: avoid; }
.item .name { display: flex; flex-wrap: wrap; align-items: center; gap: 3pt 7pt; }
h3 { font-size: 16pt; line-height: 20pt; font-weight: 650; letter-spacing: -0.018em; }
h3.longname { font-size: 12.5pt; line-height: 16pt; letter-spacing: -0.01em; }
.item .where { margin-top: 5pt; color: var(--ink-2); font-size: 9pt; line-height: 12.5pt; }
.item .where p:first-child { color: var(--ink); font-weight: 600; }
.item > header .scale { display: block; width: 112pt; height: 24pt; margin: 4pt 0 0 auto; }
.sides { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14pt; margin-top: 5pt; }
.sides.stack { grid-template-columns: 1fr; gap: 8pt; }
.sides .date { font-size: 9pt; line-height: 12pt; color: var(--ink-2); break-after: avoid; }
.sides .date b { color: var(--ink); }
.sides .rate { display: inline; font-weight: 650; }
.sides .rate.red { color: var(--unsafe); }
.shots { display: grid; grid-template-columns: 1fr 1fr; gap: 6pt 14pt; margin-top: 7pt; align-items: start; }
.shots.spread { grid-column: 1 / -1; grid-template-columns: repeat(3, 1fr); gap: 8pt 9pt; margin-top: 9pt; }
.shot { break-inside: avoid; }
.shot > img, .shot > .none { display: block; width: 100%; aspect-ratio: var(--box); object-fit: contain; background: var(--ground); border: 0.5pt solid #b9bdc4; border-radius: 7pt; }
.shot > .none { display: flex; align-items: center; justify-content: center; padding: 8pt; text-align: center; color: var(--ink-2); background: none; border: 0.75pt dashed var(--rule); }
.shot figcaption { margin-top: 3pt; font-size: 8pt; line-height: 11pt; color: var(--ink-2); }
.shot .ai { display: block; color: var(--ink); }
.who { margin-top: 5pt; font-size: 9.5pt; line-height: 13.5pt; color: var(--ink-2); }
.who p + p { margin-top: 2pt; }
.who .own { font-size: 13.5pt; line-height: 18pt; font-weight: 650; letter-spacing: -0.01em; color: var(--ink); }
.who .said, .who b { color: var(--ink); }

/* ---- What the labels mean */
.meanings { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7pt; margin-top: 8pt; break-inside: avoid; }
.meanings div { padding: 4pt 10pt 6pt; border-radius: 8pt; background: #13283c; }
.meanings dt { display: flex; align-items: center; gap: 6pt; font-size: 10.5pt; line-height: 24pt; font-weight: 600; }
.meanings .n { margin-right: 2pt; font-size: 20pt; line-height: 24pt; font-weight: 650; letter-spacing: -0.02em; }
.meanings dd { margin-top: 1pt; font-size: 9pt; line-height: 12.5pt; color: #b4cbdd; }

/* ---- Items without a label: then and now on one line */
.pairs { display: table; width: 100%; table-layout: fixed; margin-top: 6pt; }
.over { display: table-header-group; break-inside: avoid; }
.under { display: table-row-group; }
.pair { display: grid; grid-template-columns: 1.43in 1fr 1fr; gap: 0 14pt; padding: 5pt 0 6pt; border-top: 0.5pt solid var(--hair); break-inside: avoid; }
.pair.long { break-inside: auto; }
.over .pair { padding: 2pt 0 3pt; border: 0; }
.under .pair:first-child { border-top: 0.75pt solid var(--rule); }
.pair h3 { font-size: 11pt; line-height: 14pt; letter-spacing: -0.005em; }
.pair .where { font-size: 9pt; line-height: 12pt; color: var(--ink-2); }
.pair .foot { grid-column: 2 / -1; margin-top: 4pt; color: var(--ink-2); }
.pair .foot b { color: var(--ink); }
.pair .shots { grid-column: 2 / -1; } .pair .shots.spread { grid-column: 1 / -1; }
.pair .side-of { font-size: 9pt; color: var(--ink-2); }

.still { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 14pt; margin-top: 7pt; border-top: 0.75pt solid var(--rule); }
.still article { padding: 5pt 0; border-bottom: 0.5pt solid var(--hair); font-size: 9pt; line-height: 12pt; color: var(--ink-2); break-inside: avoid; }
.still h3 { font-size: 11pt; line-height: 14pt; letter-spacing: -0.005em; color: var(--ink); }
.lead.step { margin-top: 10pt; font-size: 10pt; line-height: 14pt; color: var(--ink); font-weight: 600; }
.pairs + .lead { margin-top: 9pt; font-size: 10pt; line-height: 14pt; }


/* ---- Fix list: one page to pull out and take along */
.jobs { width: 100%; margin-top: 12pt; border-collapse: collapse; font-size: 10pt; line-height: 13pt; }
.jobs th, .jobs td { padding: 3.8pt 10pt 3.8pt 0; text-align: left; vertical-align: top; font-weight: 400; border-top: 0.5pt solid var(--hair); }
.jobs thead { display: table-header-group; }
.jobs thead th { padding: 0 10pt 4pt 0; border: 0; font-size: 8.5pt; line-height: 11pt; color: var(--ink-2); }
.jobs tr { break-inside: avoid; }
.jobs tbody.group th { padding: 9pt 0 3pt; border: 0; font-size: 12.5pt; line-height: 16pt; font-weight: 650; break-after: avoid; }
.jobs tbody.group:first-of-type th { padding-top: 4pt; }
.jobs tbody.group { break-after: avoid; }
.jobs .red { color: var(--unsafe); }
.jobs .red .i { vertical-align: -0.2em; margin-right: 4pt; }
.jobs tbody:not(.group) tr:first-child td { border-top: 0.75pt solid var(--rule); }
.jobs .tick { width: 22pt; }
.jobs .what { width: 1.75in; }
.jobs .what span { display: block; }
.jobs.dense .what span { display: inline; } .jobs.dense .what span::before { content: ", "; }
.jobs .trade { width: 1.3in; }
.jobs .done { width: 0.95in; padding-right: 0; }
.jobs td.done { border-bottom: 0.75pt solid var(--rule); }
.box { display: block; width: 10.5pt; height: 10.5pt; margin-top: 1.5pt; border: 1pt solid var(--ink); border-radius: 2.5pt; }
.jobs.dense { font-size: 9pt; line-height: 12pt; }
.jobs.dense td { padding-top: 2.7pt; padding-bottom: 2.7pt; }
.fix-page { page: fix; }

/* ---- With a little less air, for when that saves a page. pdf.ts tries it. */
.snug section:not(.new-page, .cover) { margin-top: 14pt; }
.snug .item { margin-top: 6pt; padding-top: 5pt; }
.snug .item .shots:not(.spread) { width: 88%; }
.snug .pair { padding: 3pt 0 4pt; }
.snug .pairs, .snug .still { margin-top: 4pt; }

@media screen {
  article, h2 { scroll-margin-top: 18px; }
  body { max-width: 8.5in; margin: 0 auto; }
  main { padding: 0 0.75in 0.8in; }
  html { overflow-x: clip; }
  .cover { width: 100vw; margin: 0 calc(50% - 50vw); padding-inline: max(24px, 50vw - 3.6in); }
  .new-page { margin-top: 56pt; padding-top: 0; }
}
@media screen and (max-width: 700px) {
  body { font-size: 12pt; line-height: 17pt; }
  main { padding: 0 20px 48px; overflow-x: clip; }
  .cover { display: flex; flex-direction: column; gap: 0; width: auto; height: auto; min-height: 100vh; margin: 0 -20px; padding: 26px 20px 30px; }
  .cover h1 { margin-top: 8pt; font-size: clamp(30pt, 10.6vw, 60pt); }
  .cover h1.long { font-size: 27pt; } .cover h1.longer { font-size: 21pt; }
  .cover .building { margin-top: 4pt; font-size: 17pt; line-height: 22pt; }
  .cover .home { width: 100%; height: auto; max-height: 50vh; margin: 14pt 0; }
  .cover .panel { align-self: stretch; padding: 16px; }
  .cover .tiles dt, .cover .facts dt, .cover .over-rooms, .cover .more { font-size: 10.5pt; line-height: 14pt; }
  .cover .rooms dt, .cover .rooms dd { font-size: 12.5pt; line-height: 17pt; } .cover .rooms dt span { font-size: 10.5pt; line-height: 14pt; }
  .cover .rooms div { min-height: 44px; }
  .cover .facts { grid-template-columns: 1fr 1fr; gap: 9pt 12pt; margin-top: 18pt; }
  .plate { margin: 0 -6px; padding: 16px; }
  h2 { font-size: 22pt; line-height: 26pt; }
  .lead { font-size: 12.5pt; line-height: 18pt; }
  .all, .all tbody, .all tr { display: block; }
  .all tr { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 0 10px; padding: 8px 0; border-top: 1px solid var(--hair); font-size: 12pt; line-height: 16pt; }
  .all th, .all td, .all tbody tr:first-child > *, .all th.room { display: block; width: auto; padding: 0; border: 0; }
  .all thead { display: none; }
  .all tbody { margin-top: 14pt; }
  .all tbody tr:first-child { border-top: 0; padding-top: 0; }
  .all th.room { grid-column: 1 / -1; padding: 0 0 7px; font-size: 14pt; line-height: 18pt; border-bottom: 1px solid var(--rule); margin-bottom: 8px; }
  .all tbody .scale-in { display: none !important; }
  .all tbody .is { width: 128px !important; font-size: 10.5pt; }
  .item { grid-template-columns: 1fr; } .item > header { position: relative; display: block; } .item > header { padding-bottom: 34px; }
  .item > header .scale { position: absolute; left: 0; bottom: 0; width: 140px; height: auto; margin: 0; }
  .shots.spread { grid-template-columns: 1fr 1fr; } .shots.spread .shot:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .item .where p { display: inline; } .item .where p + p::before { content: " · "; }
  .sides .date b, .pair.side-of b { display: block; }
  .item .where, .sides .date, .who { font-size: 10.5pt; line-height: 15pt; }
  .meanings { grid-template-columns: 1fr; }
  .still { grid-template-columns: 1fr 1fr; }
  .meanings dd { font-size: 10.5pt; line-height: 15pt; }
  .pair { grid-template-columns: 1fr 1fr; gap: 4pt 12pt; }
  .pair > div:first-child, .pair .foot, .pair .shots { grid-column: 1 / -1; }
  .shot figcaption { font-size: 10pt; line-height: 13pt; }
    .jobs, .jobs tbody, .jobs tr, .jobs td, .jobs tbody.group th { display: block; width: auto; }
  .jobs thead, .jobs td.done { display: none; }
  .jobs tbody:not(.group) tr { position: relative; padding: 10px 0 10px 30px; border-top: 1px solid var(--hair); }
  .jobs td, .jobs tbody:not(.group) tr:first-child td { padding: 0; border: 0; }
  .jobs td.tick { position: absolute; left: 0; top: 11px; width: auto; }
  .jobs td.trade { width: auto; color: var(--ink-2); }
}
`;
