import { useState, type ReactNode } from "react";
import { fixList, isUnsafe, plural, summarize } from "../../../shared/compare.ts";
import { TRADES, type Inspection, type Item, type Trade } from "../../../shared/types.ts";
import { day, ratingText } from "../desk/format.ts";
import { LostScreen, Problem, useAct } from "../desk/Page.tsx";
import { PhotoViewer } from "../desk/Photos.tsx";
import { lightOfAll } from "../art/index.tsx";
import { drawnOf } from "../floor/layout.ts";
import { FloorMap } from "../floor/FloorMap.tsx";
import { Dock, Glass, Glyph, GoButton, MenuSheet, Panel, RoundButton, Screen, Sheet, SheetRow, tell, TopBar, UnsafeTag, useWide, WaitScreen } from "../kit/index.tsx";
import { actions, photoUrl, useInspection } from "../store.ts";
import { STEPS } from "../steps.tsx";
import { asText, tradeName } from "./fixText.ts";
import { nameOf, roomsOf } from "./Home.tsx";
import { Locked } from "./Record.tsx";

export default function FixList({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Fixes inspection={inspection} stale={error} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

/* One line drawing for each trade, in the same weight as the shared icons. */
const DRAWN: Record<Trade, ReactNode> = {
  general: <path d="M13.8 6.6 17.4 3l3.6 3.6-3.6 3.6zM15.4 8.6 5.6 18.4a2 2 0 0 1-2.8-2.8l9.8-9.8M13 5 9.5 3 6 6.5" />,
  electrician: <path d="M9 3.5v5M15 3.5v5M6.5 8.5h11v3a5.5 5.5 0 0 1-11 0zM12 17v4" />,
  hvac: <path d="M10 13.8V5.5a2.2 2.2 0 0 1 4.4 0v8.3a4 4 0 1 1-4.4 0zM12.2 9v7.5M17.5 6H20M17.5 9.5H20" />,
  plumber: <path d="M12 3.5c3.6 4.3 6 7.3 6 10.4a6 6 0 0 1-12 0c0-3.1 2.4-6.1 6-10.4zM9.3 14.3a2.8 2.8 0 0 0 2.7 2.7" />,
  flooring: <path d="M3.5 5.5h17v13h-17zM3.5 9.8h17M3.5 14.2h17M9 5.5v4.3M15 9.8v4.4M8 14.2v4.3" />,
  painter: <path d="M4.5 4.5h13v5h-13zM17.5 7H20v5.5h-8V15M10.5 15h3v6h-3z" />,
  appliance: <path d="M5 3.5h14v17H5zM5 7.8h14M8 5.7h.1M11 5.7h.1M12 10.2a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8z" />,
  windows: <path d="M5 3.5h14v17H5zM12 3.5v17M5 12h14" />,
  cleaner: <path d="M14.5 3.5 11 11M7.5 10.5l7.2 3.3-2.2 6.7H4c2-2.5 3.2-5.5 3.5-10zM8 20.5l1.2-3.5" />,
};
export const TradeIcon = ({ trade }: { trade: Trade }) => <svg className="g-i" viewBox="0 0 24 24" aria-hidden>{DRAWN[trade]}</svg>;

/* The record keeps the trade but not who chose it. So this device remembers what was chosen on it, and the rest is AI's. */
const key = (id: string, item: Item) => `trade/${id}/${item.id}`;
const choseHere = (id: string, item: Item) => { try { return localStorage.getItem(key(id, item)) === item.trade; } catch { return false; } };
const remember = (id: string, item: Item, trade: Trade) => { try { localStorage.setItem(key(id, item), trade); } catch { /* private window: it stays AI's */ } };
const byAi = (id: string, item: Item) => item.trade !== null && !choseHere(id, item);

const notChecked = (i: Item) => i.moveOut.status !== "rated" && i.moveOut.rating === null;
const MOST_NAMED = 6;

type Open = { what: "menu" | "trades" } | { what: "trade" | "photo"; id: string } | null;

function Fixes({ inspection, stale }: { inspection: Inspection; stale: string }) {
  const [open, setOpen] = useState<Open>(null);
  const [only, setOnly] = useState<Trade | null>(null);
  const wide = useWide();
  const s = summarize(inspection.items);
  const all = fixList(inspection.items);
  const unsafe = all.filter(isUnsafe).length;
  const left = s.toDecide - s.decided;
  const missed = inspection.items.filter(notChecked);
  const trades = TRADES.filter((t) => all.some((i) => i.trade === t.value));
  const shown = only && trades.some((t) => t.value === only) ? all.filter((i) => i.trade === only) : all;
  const item = open && "id" in open ? inspection.items.find((i) => i.id === open.id) : undefined;
  const close = () => setOpen(null);
  const at = `/i/${inspection.id}`;

  const top = <TopBar left={<RoundButton name="Back to the apartment" icon="back" to={`${at}/walk`} />} title={nameOf(inspection)} right={<RoundButton name="Menu" icon="more" onPress={() => setOpen({ what: "menu" })} />} />;
  const menu = open?.what === "menu" && <MenuSheet inspection={inspection} current="fix" onClose={close} />;
  const title = `Fix list · ${nameOf(inspection)}`;

  if (s.entered === 0) return (
    <Screen className="fix" title={title} top={top} light={lightOfAll(roomsOf(inspection))} dock={<Dock><GoButton to={`${at}/walk`}>{STEPS.walk}</GoButton></Dock>}>
      <div className="g-stage fix-dark"><FloorMap mini rooms={roomsOf(inspection)} drawn={drawnOf(inspection)} /></div>
      <Panel title="Nothing to fix yet" line="Jobs show up here as you walk the apartment." />
      {menu}
    </Screen>
  );

  const filter = trades.length > 1 && all.length > 3 && (
    <div className="fix-trades" role="group" aria-label="Show one trade">
      {trades.map((t) => {
        const n = all.filter((i) => i.trade === t.value).length;
        return (
          <button key={t.value} type="button" aria-pressed={only === t.value} aria-label={`${t.name}, ${n} ${plural(n, "job")}`} onClick={() => { setOnly(only === t.value ? null : t.value); document.querySelector("dialog.g-sheet")?.dispatchEvent(new Event("cancel", { cancelable: true })); }}>
            <TradeIcon trade={t.value} /><span>{t.name}</span><b>{n}</b>
          </button>
        );
      })}
    </div>
  );
  // Only where there is room for it. A phone on plain Wi-Fi isn't allowed to copy anyway. With one trade on show, only that trade's jobs are copied.
  const copy = wide && navigator.clipboard && (
    <RoundButton big name="Copy the list" icon="copy" onPress={() => void navigator.clipboard.writeText(asText(inspection, shown)).then(
      () => tell(`Copied ${shown.length} ${plural(shown.length, "job")}`, { show: true }), () => tell("This browser wouldn’t copy it", { show: true }),
    )} />
  );
  const head = (
    <header className="g-head">
      <h1>{all.length === 0 ? (missed.length || left ? "Nothing so far" : "Nothing to fix") : "Fix list"}</h1>
      {all.length > 0 && <p>Choose who does each job, then print or download the list.</p>}
      {all.length > 0 && <p>{all.length} {plural(all.length, "job")}{unsafe > 0 && `, ${unsafe} unsafe`}{only && `, ${tradeName(only).toLowerCase()}`}</p>}
    </header>
  );

  return (
    <Screen
      className="fix" title={title} top={top} light={lightOfAll(roomsOf(inspection))}
      dock={all.length > 0 ? <Dock>{filter && <RoundButton big name="Show one trade" icon="filter" on={only !== null} onPress={() => setOpen({ what: "trades" })} />}{copy}<RoundButton big name="Print" icon="print" onPress={() => print()} /><GoButton icon={null} href={`/api/inspections/${inspection.id}/fix-list.csv`}>Download for Excel</GoButton></Dock> : undefined}
    >
      {head}
      {all.length > 0 && <div className="fix-orders g-glass flat"><SheetRow to={`${at}/orders`} icon="share" state="Mock-up">See as work orders</SheetRow></div>}
      {stale && <p className="fix-line" role="status">{stale} What you see here may be out of date.</p>}
      {[shown.filter(isUnsafe), shown.filter((i) => !isUnsafe(i))].map((jobs, n) => jobs.length > 0 && <ul key={n} className="g-group">
        {jobs.map((i) => <Job key={i.id} item={i} ai={byAi(inspection.id, i)} onTrade={() => setOpen({ what: "trade", id: i.id })} onPhoto={() => setOpen({ what: "photo", id: i.id })} />)}
      </ul>)}
      {left > 0 && !only && <div className="fix-more g-glass flat"><SheetRow to={`${at}/review`} icon="compare" state="Decide">{`${left} ${plural(left, "change")} without a label`}</SheetRow></div>}
      {all.length === 0 && missed.length === 0 && <div className="g-stage fix-dark"><FloorMap mini rooms={roomsOf(inspection)} drawn={drawnOf(inspection)} /></div>}
      {missed.length > 0 && !only && <NotChecked items={missed} to={`${at}/walk`} />}
      {menu}
      {open?.what === "trades" && <Sheet title="Trades" onClose={close}>{filter}</Sheet>}
      {open?.what === "trade" && item && <TradeSheet item={item} inspection={inspection} onClose={close} />}
      {open?.what === "photo" && item && <PhotoViewer item={item} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: "moveOut" }} onClose={close} />}
      <Paper inspection={inspection} jobs={all} missed={missed} left={left} />
    </Screen>
  );
}

function Job({ item, ai, onTrade, onPhoto }: { item: Item; ai: boolean; onTrade: () => void; onPhoto: () => void }) {
  const photos = item.moveOut.photos;
  return (
    <li className={isUnsafe(item) ? "fix-job unsafe" : "fix-job"}>
      <div className="fix-what">
        <h2>{item.name}</h2>
        <p className="fix-where">{item.room}</p>
        {isUnsafe(item) ? <UnsafeTag>{item.moveOut.note || "Unsafe"}</UnsafeTag> : item.moveOut.note && <p>{item.moveOut.note}</p>}
      </div>
      {photos[0] && <button type="button" className="fix-photo" aria-label={`Open the photos of ${item.name}`} onClick={onPhoto}><img src={photoUrl(photos[0])} alt="" loading="lazy" /></button>}
      <button type="button" className="fix-trade" data-set={item.trade ? "" : undefined} aria-haspopup="dialog" aria-label={`Who should do ${item.name}, ${item.room}: ${tradeName(item.trade)}${ai ? ", AI suggests" : ""}`} onClick={onTrade}>
        {item.trade ? <TradeIcon trade={item.trade} /> : <Glyph name="plus" />}
        <span>{item.trade ? tradeName(item.trade) : "Choose trade"}{ai && <small>AI suggests</small>}</span>
      </button>
    </li>
  );
}

function TradeSheet({ item, inspection, onClose }: { item: Item; inspection: Inspection; onClose: () => void }) {
  const { act, busy, problem } = useAct();
  const [pressed, setPressed] = useState<Trade | null>(null);
  const ai = byAi(inspection.id, item);
  const done = Boolean(inspection.finishedAt);
  return (
    <Sheet title={item.name} onClose={onClose} actions={done && <Locked id={inspection.id}>Reopen the report to change this</Locked>}>
      {(close) => (
        <>
          <div className="fix-pick" role="group" aria-label="Trade">
            {TRADES.map((t) => {
              const now = item.trade === t.value;
              return (
                <button
                  key={t.value} type="button" className="g-tile g-glass flat" aria-label={t.name} aria-pressed={now && !ai} data-ai={(now && ai) || undefined} aria-disabled={busy || done || undefined}
                  onClick={() => {
                    if (busy || done) return;
                    setPressed(t.value);
                    void act(() => actions.setTrade(inspection.id, item.id, t.value)).then((ok) => { if (ok) { remember(inspection.id, item, t.value); close(); } });
                  }}
                >
                  {now && ai && <i className="g-says" aria-hidden>AI suggests</i>}
                  {busy && pressed === t.value ? <i className="g-spin" /> : <TradeIcon trade={t.value} />}
                  <span>{t.name}</span>
                </button>
              );
            })}
          </div>
          <Problem>{problem}</Problem>
        </>
      )}
    </Sheet>
  );
}

/** Nothing can be said about these, so they are named and never counted as fine. */
function NotChecked({ items, to }: { items: Item[]; to: string }) {
  const [every, setEvery] = useState(false);
  const shown = every || items.length <= MOST_NAMED + 1 ? items : items.slice(0, MOST_NAMED);
  return (
    <section className="fix-missed" aria-labelledby="fix-missed">
      <h2 id="fix-missed">{items.length} not checked</h2>
      <Glass flat>
        <ul>{shown.map((i) => <li key={i.id}><b>{i.name}</b> <span className="g-dim">{i.room}{i.moveOut.notCheckedReason && `. ${i.moveOut.notCheckedReason}`}</span></li>)}</ul>
        {shown.length < items.length && <button type="button" className="g-row" onClick={() => setEvery(true)}><span>{items.length - shown.length} more</span><Glyph name="down" /></button>}
        <SheetRow to={to} icon="again">Go back and check</SheetRow>
      </Glass>
    </section>
  );
}

/** What comes out of the printer. The head of the table repeats on every page, so a loose page still says which apartment it is. */
function Paper({ inspection, jobs, missed, left }: { inspection: Inspection; jobs: Item[]; missed: Item[]; left: number }) {
  const where = [inspection.unit, inspection.building].filter(Boolean).join(", ") || inspection.sourceFile;
  return (
    <div className="fix-paper">
      <table>
        <thead>
          <tr><th colSpan={4}><b>{where}</b> Fix before the next tenant · {jobs.length} {plural(jobs.length, "job")}{inspection.moveOutDate && ` · Move-out ${day(inspection.moveOutDate)}`}</th></tr>
          <tr><th>Item</th><th>What’s wrong</th><th>Rating</th><th>Trade</th></tr>
        </thead>
        <tbody>
          {jobs.map((i) => <tr key={i.id}><td><b>{i.name}</b><br />{i.room}</td><td>{i.moveOut.note || "No note was written"}</td><td>{isUnsafe(i) ? <b>{ratingText(i.moveOut.rating)}</b> : ratingText(i.moveOut.rating)}</td><td>{i.trade ? tradeName(i.trade) : "Not chosen"}</td></tr>)}
        </tbody>
      </table>
      {missed.length > 0 && <p><b>Not checked:</b> {missed.map((i) => `${i.name} (${i.room})`).join(", ")}.</p>}
      {left > 0 && <p>{left} {plural(left, "change")} without a label yet.</p>}
    </div>
  );
}
