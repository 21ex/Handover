import { useId, useState, type ReactNode } from "react";
import { TONES } from "../../../shared/map.ts";
import { Glyph } from "../kit/index.tsx";
import type { Bar, byRating } from "./data.ts";

/* The dashboard's charts, as plain HTML. Bars start at one line, are never thicker than 14 px, and touch with a 2 px gap.
   Words are never in a bar's colour. Every chart can be read as a table too. */

/** A card with a chart in it, and the same numbers as a table one press away. */
export function ChartCard({ title, aside, legend, table, empty, children }: { title: string; aside?: ReactNode; legend?: { key: string; name: string }[]; table: { head: string[]; rows: (string | number)[][] }; empty?: string; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  return (
    <section className="d-card d-chart" aria-labelledby={id}>
      <header>
        <h2 id={id}>{title}</h2>{aside}
        {!empty && <button type="button" className="d-icon" aria-pressed={asTable} aria-label={`${title} as a table`} title="As a table" onClick={() => setAsTable(!asTable)}><Glyph name="list" />Table</button>}
      </header>
      {empty ? <p className="d-empty">{empty}</p> : asTable ? (
        <div className="d-scroll"><table className="d-mini"><thead><tr>{table.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{table.rows.map((r, n) => <tr key={n}>{r.map((c, k) => (k ? <td key={k}>{c}</td> : <th key={k} scope="row">{c}</th>))}</tr>)}</tbody></table></div>
      ) : <>{legend && legend.length > 1 && <ul className="d-legend">{legend.map((l) => <li key={l.key}><i data-fill={l.key} />{l.name}</li>)}</ul>}{children}</>}
    </section>
  );
}

/** Sideways bars, one for each name, split by kind. The number at the end is the whole bar, and a part says its own when it is pointed at. */
export function Bars({ bars, onOpen, openName }: { bars: Bar[]; onOpen?: (name: string) => void; openName?: string }) {
  const most = Math.max(1, ...bars.map((b) => b.total));
  const says = (b: Bar) => `${b.name}: ${b.total === 0 ? "none" : b.parts.length > 1 ? b.parts.map((p) => `${p.n} ${p.name.toLowerCase()}`).join(", ") : b.total}`;
  return (
    <ul className="d-bars">
      {bars.map((b) => {
        const inside = (
          <>
            <span className="d-bar-name" aria-hidden>{b.name}</span>
            <span className="d-bar-line" aria-hidden>
              <span style={{ width: `${(b.total / most) * 100}%` }}>{b.parts.map((p) => <i key={p.key} data-fill={p.key} data-tip={`${p.n} ${p.name}`} style={{ flexGrow: p.n }} />)}</span>
              <b>{b.total}</b>
            </span>
          </>
        );
        return <li key={b.name}>{onOpen ? <button type="button" aria-label={says(b)} aria-pressed={openName === undefined ? undefined : openName === b.name} onClick={() => onOpen(b.name)}>{inside}</button> : <div role="img" aria-label={says(b)}>{inside}</div>}</li>;
      })}
    </ul>
  );
}
/** The kinds in these bars, always in the same order, whichever bar has them first. */
export const kindsIn = (bars: Bar[]) => [...new Map(bars.flatMap((b) => b.parts).map((p) => [p.key, { key: p.key, name: p.name }])).values()].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
const ORDER = [...TONES.map((t) => t.tone as string), "kept", "changed"];
export const barsTable = (bars: Bar[], head: string) => {
  const kinds = kindsIn(bars).map((k) => [k.key, k.name] as const);
  return { head: [head, ...kinds.map(([, n]) => n), ...(kinds.length > 1 ? ["Total"] : [])], rows: bars.map((b) => [b.name, ...kinds.map(([k]) => b.parts.find((p) => p.key === k)?.n ?? 0), ...(kinds.length > 1 ? [b.total] : [])]) };
};
/** Upright bars in pairs: how many things had each rating at move-in, and now. */
export const NO_PAIR = "No item has a rating from both dates yet.";
export const ratedWords = (n: number) => `${n} ${n === 1 ? "item" : "items"} rated on both dates`;
export function RatingColumns({ ratings }: { ratings: ReturnType<typeof byRating> }) {
  const most = Math.max(1, ...ratings.flatMap((r) => [r.moveIn, r.moveOut]));
  return (
    <ul className="d-cols">
      {ratings.map((r) => (
        <li key={r.rating} role="img" aria-label={`${r.rating} ${r.word}: ${r.moveIn} at move-in, ${r.moveOut} at move-out`}>
          <span aria-hidden>
            {([["before", r.moveIn, "at move-in"], ["after", r.moveOut, "at move-out"]] as const).map(([k, n, w]) => <i key={k} data-fill={k} data-tip={`${n} ${w}`} style={{ height: `${(n / most) * 100}%` }} data-zero={n === 0 || undefined}>{n > 0 && <b>{n}</b>}</i>)}
          </span>
          <small aria-hidden><b>{r.rating}</b> {r.word}</small>
        </li>
      ))}
    </ul>
  );
}

/** One whole in parts, as a thin line in a table row. */
export const Split = ({ parts, says }: { parts: { key: string; n: number }[]; says: string }) => (
  <span className="d-split" role="img" aria-label={says}>{parts.filter((p) => p.n > 0).map((p) => <i key={p.key} data-fill={p.key} style={{ flexGrow: p.n }} />)}</span>
);
