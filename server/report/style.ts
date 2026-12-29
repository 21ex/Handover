/** Letters and digits only pass through; everything else becomes a CSS code, so a unit name can't break out. */
const cssText = (s: string) => `"${Array.from(s, (c) => (/[A-Za-z0-9 ]/.test(c) ? c : `\\${c.codePointAt(0)!.toString(16)} `)).join("")}"`;

export const reportStyle = (where: string, what: string) => `
@page {
  size: letter; margin: 0.8in 0.75in 0.75in;
  @top-left { content: ${cssText(where)}; font: 8pt Helvetica, Arial, sans-serif; color: #444; }
  @top-right { content: ${cssText(what)}; font: 8pt Helvetica, Arial, sans-serif; color: #444; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt Helvetica, Arial, sans-serif; color: #444; }
}
@page :first { margin-top: 0.7in; @top-left { content: none; } @top-right { content: none; } }
* { box-sizing: border-box; }
html { font-size: 15px; -webkit-text-size-adjust: 100%; background: #e9ebed; }
body { margin: 0 auto; max-width: 8.5in; padding: 0.7in 0.75in; background: #fff; color: #000; font: 1rem/1.42 "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif; overflow-wrap: anywhere; }
h1, h2, h3, h4, p, dl, dd, ul, figure { margin: 0; padding: 0; }
h1 { font-size: 2rem; line-height: 1.12; font-weight: 700; letter-spacing: -0.02em; }
h2 { font-size: 1.35rem; line-height: 1.2; font-weight: 700; letter-spacing: -0.01em; margin-bottom: 0.5rem; }
h3 { font-size: 1.1rem; line-height: 1.25; font-weight: 700; }
h4 { font-size: 0.86rem; font-weight: 700; }
h1, h2, h3, h4 { break-after: avoid; }
a { color: inherit; text-decoration-color: #999; text-underline-offset: 2px; }
section { margin-top: 2rem; }
.quiet { color: #444; }
.lead { max-width: 60em; margin-bottom: 0.9rem; break-after: avoid; }
.said { white-space: pre-line; }

.kind-of { font-size: 1rem; color: #444; margin-bottom: 0.3rem; }
.facts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0 1.2rem; margin-top: 1.3rem; padding: 0.75rem 0; border-top: 2px solid #000; border-bottom: 1px solid #000; }
.facts dt { font-size: 0.82rem; color: #444; }
.facts dd { font-weight: 700; }
.draft { margin-bottom: 1.2rem; padding: 0.6rem 0.8rem; border: 2px solid #000; }

.counts { display: grid; grid-template-columns: repeat(auto-fit, minmax(5.6rem, 1fr)); margin-top: 0.7rem; border: 1px solid #999; }
.counts div { padding: 0.55rem 0.7rem 0.6rem; border-left: 1px solid #bbb; margin-left: -1px; }
.counts dt { font-size: 0.82rem; line-height: 1.25; color: #333; }
.counts dd { font-size: 1.55rem; line-height: 1.2; font-weight: 700; font-variant-numeric: tabular-nums; }
.counts div { display: flex; flex-direction: column-reverse; justify-content: flex-end; }

.urgent { border: 2px solid #000; padding: 0.9rem 1rem 0.2rem; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.urgent article { padding: 0.65rem 0; border-top: 1px solid #999; break-inside: avoid; }

table { width: 100%; border-collapse: collapse; font-size: 0.92rem; line-height: 1.3; }
caption { text-align: left; }
th, td { padding: 0.3rem 0.7rem 0.3rem 0; text-align: left; vertical-align: top; font-weight: 400; overflow-wrap: break-word; }
.any { overflow-wrap: anywhere; }
thead { display: table-header-group; }
thead th { font-size: 0.82rem; font-weight: 700; vertical-align: bottom; border-bottom: 1.5px solid #000; }
tbody tr { break-inside: avoid; }
tbody td, tbody th { border-bottom: 1px solid #ddd; }
.all tbody { break-inside: avoid; }
.all tbody tr:last-child td, .all tbody tr:last-child th, .all tbody th[scope="rowgroup"] { border-bottom-color: #888; }
.all tbody th[scope="rowgroup"] { font-weight: 700; }
td:last-child, th:last-child { padding-right: 0; }
.num { width: 2.6rem; font-variant-numeric: tabular-nums; }
.strong { font-weight: 700; }
.nowrap { white-space: nowrap; }
h3.then { margin-top: 1.2rem; font-size: 1rem; }
p.then { margin-top: 0.8rem; }
.unsafe { display: inline-block; font-weight: 700; line-height: 1.15; padding: 0.02rem 0.32rem; border: 1.5px solid #000; white-space: nowrap; }
.key { margin-top: 0.8rem; font-size: 0.82rem; line-height: 1.4; color: #333; break-inside: avoid; }
.key p + p { margin-top: 0.2rem; }
.fix th:nth-child(3) { width: 23%; }
.box { display: inline-block; width: 0.8rem; height: 0.8rem; border: 1px solid #000; vertical-align: -0.1rem; }

.item { padding: 0.65rem 0 0.85rem; border-top: 1.5px solid #000; break-inside: avoid; }
.item.long { break-inside: auto; }
.item > header { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; break-after: avoid; }
.item .chosen { font-size: 1.1rem; font-weight: 700; text-align: right; white-space: nowrap; }
.item .where { font-size: 0.88rem; color: #444; margin-top: 0.1rem; }
.sides { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1.4rem; margin-top: 0.45rem; }
.sides.stack { grid-template-columns: 1fr; gap: 0.6rem; }
.sides .rate { font-size: 1.05rem; font-weight: 700; margin: 0.05rem 0 0.15rem; break-after: avoid; }
.shots { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem 1.4rem; margin-top: 0.6rem; align-items: start; }
.shots .side { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; align-items: start; }
.shot { break-inside: avoid; grid-column: 1 / -1; --tall: 2.3in; }
.shot.half { grid-column: auto; --tall: 2.2in; }
.shot > img, .shot > .none { display: block; width: min(100%, calc(var(--tall) * var(--r))); aspect-ratio: var(--r); object-fit: contain; border: 1px solid #999; }
.shot > .none { display: flex; align-items: center; justify-content: center; padding: 0.6rem; text-align: center; color: #333; border-style: dashed; }
.shot figcaption { margin-top: 0.2rem; font-size: 0.8rem; line-height: 1.3; color: #333; }
.verdict { margin-top: 0.5rem; font-size: 0.94rem; }
.verdict p + p { margin-top: 0.2rem; }
.thumbs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.7rem; margin-top: 0.8rem; align-items: start; }
.thumbs .shot { grid-column: auto; --tall: 1.5in; }
.how, .together { break-inside: avoid; }
.how li { margin: 0 0 0.35rem 1.1rem; }

@media print {
  html { font-size: 10pt; background: #fff; }
  body { max-width: none; padding: 0; }
  a { text-decoration: none; }
  .new-page { break-before: page; margin-top: 0; }
  section:not(.new-page) { margin-top: 1.7rem; }
  .dense { font-size: 0.86rem; line-height: 1.22; }
  .dense th, .dense td { padding-top: 0.17rem; padding-bottom: 0.17rem; }
  .urgent, .unsafe, .box, .draft { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}
@media screen and (max-width: 640px) {
  body { padding: 1.4rem 1rem 2rem; }
  .facts { grid-template-columns: 1fr 1fr; gap: 0.7rem 1rem; }
  .all .change, .all .word { display: none; }
  table { font-size: 0.8rem; }
  th, td { padding-right: 0.4rem; }
  .num { width: auto; white-space: nowrap; }
  .all .num { display: none; }
  .all .nowrap { white-space: normal; }
  .item > header { display: block; }
  .item .chosen { text-align: left; font-size: 1rem; }
  .sides, .shots { gap: 0.6rem 0.8rem; }
  .fix, .fix tbody, .fix tr, .fix td { display: block; border: 0; padding: 0; }
  .fix thead, .fix .tick { display: none; }
  .fix tr { padding: 0.6rem 0; border-bottom: 1px solid #bbb; }
  .fix td br { display: none; }
  .fix td b::after { content: ", "; }
  .fix td::before { content: attr(data-name) ": "; color: #444; }
  .thumbs { grid-template-columns: 1fr 1fr; }
}
`;
