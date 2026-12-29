import { useState } from "react";
import { fixList, isUnsafe, needsDecision, plural, summarize } from "../../../shared/compare.ts";
import { labelName, TRADES, type Inspection, type Item, type Trade } from "../../../shared/types.ts";
import { day, ratingText } from "../desk/format.ts";
import { DeskPage, Problem, useAct } from "../desk/Page.tsx";
import { PhotoViewer, Thumb } from "../desk/Photos.tsx";
import { actions } from "../store.ts";
import { Link } from "../ui.tsx";

export default function FixList({ id }: { id: string; room?: string }) {
  return <DeskPage id={id} current="fix" title="Fix list">{(inspection) => <Fixes inspection={inspection} />}</DeskPage>;
}

type Who = Trade | "nobody";
const whoOf = (i: Item): Who => i.trade ?? "nobody";
const whoName = (w: Who) => TRADES.find((t) => t.value === w)?.name ?? "Nobody chosen yet";

function Fixes({ inspection }: { inspection: Inspection }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [by, setBy] = useState<"trade" | "order">("trade");
  const s = summarize(inspection.items);
  const all = fixList(inspection.items);
  const emergency = all.filter(isUnsafe);
  const standard = all.filter((i) => !isUnsafe(i));
  const viewed = photo && inspection.items.find((i) => i.id === photo);

  // Emergencies stay on top whichever way the standard jobs are shown.
  const trades = [...TRADES.map((t) => t.value as Who), "nobody" as Who].map((w) => ({ title: whoName(w), items: standard.filter((i) => whoOf(i) === w) })).filter((g) => g.items.length > 0);

  if (s.entered === 0) return (
    <div className="blank">
      <h1>Nothing to fix yet</h1>
      <p className="muted">This list fills in as the apartment is walked. Anything rated poor or unsafe lands here.</p>
      <Link to={`/i/${inspection.id}/walk`} className="btn primary">Start the walk</Link>
    </div>
  );

  return (
    <div className="fix">
      <div className="lead">
        <div>
          <h1>Fix before the next tenant</h1>
          <p className="lead-line print-only">{[inspection.unit, inspection.building, inspection.moveOutDate && `move-out ${day(inspection.moveOutDate)}`].filter(Boolean).join(" · ")}</p>
          <p className="lead-line">{all.length} {plural(all.length, "job")} · {emergency.length} {emergency.length === 1 ? "emergency" : "emergencies"} · {standard.length} standard</p>
          <p className="lead-line">Everything rated 1 or 2 is here whatever its label, plus everything labelled Maintenance.</p>
        </div>
        <div className="lead-actions no-print">
          <a className="btn primary" href={`/api/inspections/${inspection.id}/fix-list.csv`} download>Download for work orders (CSV)</a>
          <button type="button" className="btn" onClick={() => print()}>Print</button>
        </div>
      </div>

      {s.entered < s.total && <p className="notice"><b>This list is partial.</b> {s.entered} of {s.total} items are walked, so more may be added.</p>}
      {s.entered === s.total && s.decided < s.toDecide && <p className="notice">{s.toDecide - s.decided} {plural(s.toDecide - s.decided, "change")} still {s.toDecide - s.decided === 1 ? "needs" : "need"} a decision. Labelling something Maintenance can add it here.</p>}

      {all.length === 0 ? <p className="blank muted">Nothing is rated poor or unsafe, and nothing is labelled Maintenance.</p> : (
        <>
          {emergency.length > 0 && (
            <section className="fix-group" aria-labelledby="fix-emergency">
              <div className="sec-head"><h2 id="fix-emergency">Emergency <span className="muted">{emergency.length}</span></h2><p className="muted">Rated 1, unsafe. Do these first.</p></div>
              <Jobs items={emergency} inspectionId={inspection.id} onPhoto={setPhoto} />
            </section>
          )}
          {standard.length > 0 && (
            <section className="fix-group" aria-labelledby="fix-standard">
              <div className="sec-head with-seg">
                <h2 id="fix-standard">Standard <span className="muted">{standard.length}</span></h2>
                <div className="seg no-print" role="group" aria-label="How to show the standard jobs">
                  <button type="button" aria-pressed={by === "trade"} onClick={() => setBy("trade")}>By trade</button>
                  <button type="button" aria-pressed={by === "order"} onClick={() => setBy("order")}>In order</button>
                </div>
              </div>
              {by === "order" ? <Jobs items={standard} inspectionId={inspection.id} onPhoto={setPhoto} /> : (
                <div className="card">
                  {trades.map((g) => (
                    <div key={g.title} className="fix-trade">
                      <h3>{g.title} <span className="muted">{g.items.length}</span></h3>
                      <Jobs items={g.items} inspectionId={inspection.id} onPhoto={setPhoto} bare />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
      {photo && viewed && <PhotoViewer item={viewed} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: "moveOut" }} onClose={() => setPhoto(null)} />}
    </div>
  );
}

function Jobs({ items, inspectionId, onPhoto, bare }: { items: Item[]; inspectionId: string; onPhoto: (id: string) => void; bare?: boolean }) {
  return <ul className={bare ? undefined : "card"}>{items.map((i) => <Job key={i.id} item={i} inspectionId={inspectionId} onPhoto={() => onPhoto(i.id)} />)}</ul>;
}

function Job({ item, inspectionId, onPhoto }: { item: Item; inspectionId: string; onPhoto: () => void }) {
  const { act, busy, problem } = useAct();
  const photo = item.moveOut.photos[0];
  return (
    <li className="job">
      <div className="job-photo">{photo ? <Thumb photo={photo} label={`Open the photos of ${item.name}`} onOpen={onPhoto} /> : <span className="thumb none">No photo</span>}</div>
      <div className="job-what">
        <b>{item.name}</b>
        <span className="small muted">{item.room}</span>
      </div>
      <p className="job-note">{item.moveOut.note || <span className="muted">No note was written</span>}</p>
      <div className="job-state">
        <span className={isUnsafe(item) ? "job-rate unsafe" : "job-rate"}>{ratingText(item.moveOut.rating)}</span>
        <span className="small muted">{item.decision?.label ? labelName(item.decision.label) : needsDecision(item) && !item.decision ? "No label yet" : "No label"}</span>
      </div>
      <div className="job-who">
        <select className="field" aria-label={`Who should do ${item.name}, ${item.room}`} value={item.trade ?? ""} disabled={busy} onChange={(e) => act(() => actions.setTrade(inspectionId, item.id, e.target.value as Trade))}>
          {!item.trade && <option value="" disabled>Choose who</option>}
          {TRADES.map((t) => <option key={t.value} value={t.value}>{t.name}</option>)}
        </select>
        <Problem>{problem}</Problem>
      </div>
    </li>
  );
}
