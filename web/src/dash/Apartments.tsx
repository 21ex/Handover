import { useMemo, useState } from "react";
import { summarize } from "../../../shared/compare.ts";
import { countTones, legendOf, markOf, marksOf } from "../../../shared/map.ts";
import type { Inspection } from "../../../shared/types.ts";
import { AddWays } from "../desk/AddWays.tsx";
import { day } from "../desk/format.ts";
import { Dot, FloorMap } from "../floor/FloorMap.tsx";
import { Key } from "../floor/Key.tsx";
import { Glyph, UnsafeTag } from "../kit/index.tsx";
import { DeleteSheet, EMPTY, nameOf, roomsOf, useLoadFile } from "../pages/Home.tsx";
import { go } from "../router.ts";
import { checkedWords } from "../steps.tsx";
import { photoUrl } from "../store.ts";
import { Link } from "../ui.tsx";
import { Split } from "./charts.tsx";
import { attention, stageOf, STAGES, totals, type Stage } from "./data.ts";
import { spotPath } from "./Overview.tsx";
import { DashPage } from "./Shell.tsx";
import { Pick, SearchBox } from "./tools.tsx";
import { useApartments } from "./useApartments.ts";

const MOST = 7;

/** The first page on a computer: the newest apartment's floor, what needs someone, and every apartment in a table. */
export default function Apartments() {
  const { all, problem, load } = useApartments();
  const file = useLoadFile();
  const [text, setText] = useState("");
  const [stage, setStage] = useState<Stage | "">("");
  const [shownId, setShownId] = useState("");
  const [adding, setAdding] = useState(false);
  const [gone, setGone] = useState<Inspection | null>(null);
  const list = all ?? [];
  const main = list.find((i) => i.id === shownId) ?? list[0];
  const needs = useMemo(() => attention(list), [all]);
  const t = totals(list);
  const found = list.filter((i) => (!stage || stageOf(i) === stage) && [i.unit, i.building, i.sourceFile].join(" ").toLowerCase().includes(text.trim().toLowerCase()));
  const load1 = <button type="button" className="d-btn main" aria-busy={Boolean(file.loading) || undefined} aria-haspopup="dialog" onClick={() => setAdding(true)}><Glyph name="plus" />{file.loading ? `Reading ${file.loading}` : "Add an apartment"}</button>;
  const trouble = file.problem || problem;

  return (
    <div {...file.drop}>
      <DashPage title={all && !all.length ? "What changed since move-in?" : "Apartments"} name="Handover" todo={all && !all.length ? "Add an apartment, or try the sample first." : "Open an apartment to carry on, or add a new one."} actions={all?.length ? load1 : undefined} className="d-home">
        {trouble && <p className="d-line" role="alert"><Glyph name="info" />{trouble}</p>}
        {all && !main && <section className="d-card d-first"><div className="d-map-stage"><FloorMap mini rooms={EMPTY} /></div><p>Drag an Excel file here, or</p><div className="d-actions">{load1}<button type="button" className="d-btn" aria-busy={Boolean(file.loading) || undefined} onClick={() => void file.sample()}>Try the sample apartment</button></div></section>}
        {main && (
          <>
            <ul className="d-tiles">
              <Tile name="Apartments" n={t.apartments} more={t.finished ? `${t.finished} finished` : ""} />
              <Tile name="To decide" n={t.left} />
              <Tile name="Unsafe" n={t.unsafe} alarm={t.unsafe > 0} />
              <Tile name="To fix" n={t.jobs} />
            </ul>
            <div className="d-front">
              <FrontMap key={main.id} inspection={main} />
              <section className="d-card d-marks" aria-label="Needs attention">
                <header><h2>Needs attention</h2><b>{needs.length}</b></header>
                {needs.length ? <ul>{needs.slice(0, MOST).map(({ inspection, item, why }) => {
                  const photo = item.moveOut.photos[0] ?? item.moveIn.photos[0], mark = markOf(item);
                  return (
                    <li key={item.id}><Link to={spotPath(inspection.id, item.id)} className="d-hit">
                      {photo ? <img src={photoUrl(photo)} alt="" loading="lazy" /> : mark && <i className="d-hit-dot"><Dot mark={mark} /></i>}
                      <span><b>{item.name}</b><small>{list.length > 1 ? `${nameOf(inspection)} · ` : ""}{item.room}</small></span>
                      {why === "unsafe" ? <UnsafeTag /> : <small>To decide</small>}
                    </Link></li>
                  );
                })}</ul> : <p className="d-empty">Nothing is waiting.</p>}
                {needs.length > MOST && <p className="d-dim">{needs.length - MOST} more</p>}
              </section>
            </div>
            <section className="d-card d-all" aria-label="All apartments">
              <div className="d-tools">
                <h2>All apartments</h2>
                <SearchBox value={text} onChange={setText} name="Search apartments" />
                <Pick name="Stage" value={stage} onChange={(v) => setStage(v as Stage | "")} all="Any stage" options={STAGES} />
              </div>
              <div className="d-scroll">
                <table className="d-table">
                  <thead><tr><th scope="col">Apartment</th><th scope="col">Stage</th><th scope="col">Checked</th><th scope="col">Labels</th><th scope="col">Moved out</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>{found.map((i) => <Line key={i.id} inspection={i} shown={i.id === main.id} onShow={() => { setShownId(i.id); document.querySelector(".d-front")?.scrollIntoView({ block: "center" }); }} onDelete={() => setGone(i)} />)}</tbody>
                </table>
                {found.length === 0 && <p className="d-empty big">No apartments like that.</p>}
              </div>
            </section>
          </>
        )}
        <input ref={file.input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { const box = e.target; void file.load(box.files).then(() => { box.value = ""; }); }} />
        {file.over && <div className="home-over"><p>Let go to load it</p></div>}
      </DashPage>
      {adding && <AddWays onLoad={file.choose} onClose={() => setAdding(false)} />}
      {gone && <DeleteSheet inspection={gone} onClose={() => setGone(null)} onGone={load} />}
    </div>
  );
}

const Tile = ({ name, n, more, alarm }: { name: string; n: number; more?: string; alarm?: boolean }) => (
  <li className="d-card d-tile"><span>{name}</span><b>{alarm && <Glyph name="unsafe" />}{n}{more && <small> {more}</small>}</b></li>
);

/** The floor of one apartment, large. A room opens its page, and a mark opens that thing. */
function FrontMap({ inspection }: { inspection: Inspection }) {
  const rooms = roomsOf(inspection);
  const marks = useMemo(() => marksOf(inspection.items), [inspection]);
  const placed = inspection.floorPlan && Object.keys(inspection.floorPlan.rooms).length > 0;
  return (
    <section className="d-card d-map" aria-label={`Room map of ${nameOf(inspection)}`}>
      <div className="d-map-top"><Link to={spotPath(inspection.id)} className="d-map-name">{nameOf(inspection)}<Glyph name="forward" /></Link><span className="d-dim">{placed ? "Your layout" : "Example layout"}</span></div>
      <div className="d-map-stage"><FloorMap turns names="always" rooms={rooms} marks={marks} drawn={placed ? inspection.floorPlan!.rooms : null} onRoom={() => go(spotPath(inspection.id))} onMark={(m) => go(spotPath(inspection.id, m.item.id))} /></div>
      <Key tones={legendOf(marks)} />
    </section>
  );
}

function Line({ inspection, shown, onShow, onDelete }: { inspection: Inspection; shown: boolean; onShow: () => void; onDelete: () => void }) {
  const s = summarize(inspection.items);
  const stage = stageOf(inspection);
  const tones = countTones(marksOf(inspection.items));
  const open = () => go(spotPath(inspection.id));
  return (
    <tr onClick={(e) => { if (!(e.target as Element).closest("button, a")) open(); }}>
      <th scope="row"><Link to={spotPath(inspection.id)}>{nameOf(inspection)}</Link><small>{inspection.building}</small></th>
      <td><span className="d-stage" data-stage={stage}>{STAGES.find((x) => x.value === stage)!.name}{stage === "decide" && ` ${s.toDecide - s.decided}`}</span></td>
      <td><span className="d-prog"><i className="d-meter" aria-hidden><i style={{ scale: `${s.total ? s.entered / s.total : 0} 1` }} /></i>{checkedWords(inspection.items)}</span></td>
      <td>{tones.length > 0 ? <Split parts={tones.map((t) => ({ key: t.tone, n: t.count }))} says={tones.map((t) => `${t.count} ${t.name.toLowerCase()}`).join(", ")} /> : <span className="d-dim">None yet</span>}</td>
      <td>{day(inspection.moveOutDate)}</td>
      <td className="d-row-do">
        {!shown && <button type="button" className="d-icon" aria-label={`Show ${nameOf(inspection)} on the map`} title="Show on the map" onClick={onShow}><Glyph name="map" />Map</button>}
        <button type="button" className="d-icon" aria-label={`Delete ${nameOf(inspection)}`} title="Delete" onClick={onDelete}><Glyph name="trash" />Delete</button>
      </td>
    </tr>
  );
}
