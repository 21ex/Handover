import { useMemo, useState } from "react";
import { fixList, summarize } from "../../../shared/compare.ts";
import { countTones, marksOf, toneName, type Tone } from "../../../shared/map.ts";
import type { Inspection } from "../../../shared/types.ts";
import { day } from "../desk/format.ts";
import { LostScreen, Problem, useAct, useHealth } from "../desk/Page.tsx";
import { Dot, FloorMap } from "../floor/FloorMap.tsx";
import { Glyph, tell, UnsafeTag, useDesk, WaitScreen } from "../kit/index.tsx";
import { nameOf, roomsOf } from "../pages/Home.tsx";
import { go } from "../router.ts";
import { actions, useInspection } from "../store.ts";
import { Link } from "../ui.tsx";
import { Bars, barsTable, ChartCard, kindsIn, RatingColumns } from "./charts.tsx";
import { byRating, byRoom, byTrade, countPhotos } from "./data.ts";
import { Inspector } from "./Inspector.tsx";
import { PlanPicture, PlanSheet } from "./Plan.tsx";
import { DashPage } from "./Shell.tsx";

export const spotPath = (id: string, itemId = "") => `/i/${id}${itemId && `/map/${itemId}`}`;

/** One apartment: the floor with every problem on it, the thing that is open beside it, and the numbers under it. */
export default function Overview({ id, room: itemId = "" }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Apartment inspection={inspection} itemId={itemId} stale={error} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

type Seen = "3d" | "above" | "plan";

function Apartment({ inspection, itemId, stale }: { inspection: Inspection; itemId: string; stale: string }) {
  const { id, items } = inspection;
  const ai = useHealth()?.ai ?? null;
  const desk = useDesk();
  const [seen, setSeen] = useState<Seen>("3d");
  const [tone, setTone] = useState<Tone | "">("");
  const [room, setRoom] = useState("");
  const [planning, setPlanning] = useState(false);
  const { act, problem } = useAct();
  const rooms = roomsOf(inspection);
  const all = useMemo(() => marksOf(items), [items]);
  const tones = countTones(all);
  const toneNow = tones.some((t) => t.tone === tone) ? tone : "";
  const marks = useMemo(() => all.filter((m) => !toneNow || m.tone === toneNow), [all, toneNow]);
  const item = items.find((i) => i.id === itemId);
  const plan = inspection.floorPlan;
  const placed = Boolean(plan && Object.keys(plan.rooms).length);
  const view = seen === "plan" && !placed ? "3d" : seen;
  const open = (to = "") => go(spotPath(id, to), { replace: true, keepScroll: true });
  const listed = marks.filter((m) => !room || m.item.room === room);
  const s = summarize(items);
  const clean = rooms.filter((r) => r.lit && !all.some((m) => m.item.room === r.name)).length;
  const dates = [inspection.building, inspection.moveInDate && `in ${day(inspection.moveInDate)}`, inspection.moveOutDate && `out ${day(inspection.moveOutDate)}`].filter(Boolean).join(" · ");
  const roomBars = byRoom([inspection]), tradeBars = byTrade([inspection]), ratings = byRating(items);

  return (
    <DashPage
      title={nameOf(inspection)} inspection={inspection} line={dates}
      actions={<>
        <button type="button" className="d-btn" aria-haspopup="dialog" onClick={() => setPlanning(true)}><Glyph name="map" />{plan ? "Floor plan" : "Add a floor plan"}</button>
        <NextStep inspection={inspection} />
      </>}
    >
      {stale && <p className="d-line" role="status"><Glyph name="info" />{stale} What you see here may be out of date.</p>}
      <Problem>{problem}</Problem>
      <Steps inspection={inspection} />
      <div className="d-over" data-open={item ? "" : undefined}>
        <section className="d-card d-map" aria-label="Room map">
          <div className="d-map-top">
            <div className="d-seg" role="group" aria-label="How to see it">
              {([["3d", "3D"], ["above", "From above"], ...(placed ? [["plan", "Your plan"]] : [])] as [Seen, string][]).map(([v, name]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setSeen(v)}>{name}</button>)}
            </div>
            <span className="d-dim">{placed ? "Your layout" : "Example layout"}</span>
          </div>
          <div className="d-map-stage">
            {view === "plan" ? <PlanPicture plan={plan!} rooms={rooms} marks={marks} picked={item?.id} onMark={(m) => open(m.item.id)} /> : (
              <FloorMap
                turns above={view === "above"} names="always" rooms={rooms} marks={marks} drawn={placed ? plan!.rooms : null} only={room || null} picked={item?.id ?? null}
                onRoom={(name) => setRoom(name === room ? "" : name)} onMark={(m) => open(m.item.id === item?.id ? "" : m.item.id)}
                onMove={inspection.finishedAt ? undefined : (m, spot) => void act(() => actions.setSpot(id, m.item.id, spot)).then((ok) => ok && tell(`${m.item.name} moved`))}
              />
            )}
          </div>
          <div className="d-filter" role="group" aria-label="Show only">
            {tones.map((t) => <button key={t.tone} type="button" aria-pressed={toneNow === t.tone} onClick={() => setTone(toneNow === t.tone ? "" : t.tone)}><Dot tone={t.tone} />{t.name}<b>{t.count}</b></button>)}
            {room && <button type="button" aria-pressed="true" onClick={() => setRoom("")}>{room}<Glyph name="close" /></button>}
            {!tones.length && <span className="d-dim">{s.entered ? "Nothing marked" : "Nothing checked yet"}</span>}
          </div>
        </section>
        {item ? <Inspector key={item.id} inspection={inspection} item={item} ai={ai} onClose={() => open()} /> : (
          <section className="d-card d-marks" aria-label="Marked on the map">
            <header><h2>{room || (toneNow ? toneName(toneNow) : "Marked")}</h2><b>{listed.length}</b></header>
            {listed.length ? <ul>{listed.map((m) => (
              <li key={m.item.id}><button type="button" className="d-hit" onClick={() => open(m.item.id)}><Dot mark={m} /><span><b>{m.item.name}</b><small>{m.item.room}</small></span>{m.unsafe && <UnsafeTag />}<Glyph name="forward" /></button></li>
            ))}</ul> : <p className="d-empty">{s.entered < s.total ? "Problems show up here as the rooms are checked." : "Nothing here."}</p>}
          </section>
        )}
      </div>
      <div className="d-three">
        <ChartCard title="By room" legend={kindsIn(roomBars)} table={barsTable(roomBars, "Room")} empty={all.length ? "" : s.entered ? "Nothing marked in any room." : "Nothing checked yet."} aside={clean > 0 && all.length > 0 ? <span className="d-dim">{clean} clean</span> : undefined}>
          <Bars bars={roomBars} openName={room} onOpen={(name) => { setRoom(name === room ? "" : name); if (desk) document.querySelector(".d-map")?.scrollIntoView({ block: "center" }); }} />
        </ChartCard>
        <ChartCard title="Ratings" legend={[{ key: "before", name: "Move-in" }, { key: "after", name: "Move-out" }]} table={{ head: ["Rating", "Move-in", "Move-out"], rows: ratings.map((r) => [`${r.rating} ${r.word}`, r.moveIn, r.moveOut]) }}>
          <RatingColumns ratings={ratings} />
        </ChartCard>
        <ChartCard title="Jobs by trade" table={barsTable(tradeBars, "Trade")} empty={tradeBars.length ? "" : "Nothing to fix so far."} aside={tradeBars.length > 0 ? <Link to={`/i/${id}/fix`} className="d-text">Fix list</Link> : undefined}>
          <Bars bars={tradeBars} />
        </ChartCard>
      </div>
      {planning && <PlanSheet inspection={inspection} ai={ai} onClose={() => setPlanning(false)} />}
    </DashPage>
  );
}

/** The one main button: whatever this apartment is waiting for. */
function NextStep({ inspection }: { inspection: Inspection }) {
  const s = summarize(inspection.items);
  const at = `/i/${inspection.id}`;
  const [to, words] = inspection.finishedAt ? [`${at}/report`, "Open the report"] : s.entered < s.total ? [`${at}/walk`, s.entered ? "Carry on with the walk" : "Start the walk"] : s.decided < s.toDecide ? [`${at}/review`, "Decide what changed"] : [`${at}/report`, "Finish the report"];
  return <Link to={to} className="d-btn main">{words}<Glyph name="forward" /></Link>;
}

/** How far this apartment is, from the walk to the report. Each one leads there. */
function Steps({ inspection }: { inspection: Inspection }) {
  const s = summarize(inspection.items);
  const at = `/i/${inspection.id}`;
  const jobs = fixList(inspection.items).length;
  const steps = [
    { to: `${at}/walk`, name: "Checked", n: s.entered, of: s.total, unit: "items" },
    { to: `${at}/review`, name: "Decided", n: s.decided, of: s.toDecide, unit: "changes" },
    { to: `${at}/photos`, name: "Photos", n: countPhotos(inspection.items) },
    { to: `${at}/fix`, name: "To fix", n: jobs, unsafe: s.unsafe },
  ];
  return (
    <ul className="d-tiles">
      {steps.map((t) => (
        <li key={t.name}><Link to={t.to} className="d-card d-tile">
          <span>{t.name}</span>
          <b>{t.n}{t.of !== undefined && <small> of {t.of} {t.unit}</small>}{t.unsafe ? <small className="d-unsafe">{t.unsafe} unsafe</small> : null}</b>
          {t.of !== undefined && <i className="d-meter" aria-hidden><i style={{ scale: `${t.of ? t.n / t.of : 0} 1` }} /></i>}
        </Link></li>
      ))}
    </ul>
  );
}
