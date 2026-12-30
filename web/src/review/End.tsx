import { useEffect, useMemo, useState } from "react";
import { changeOf, needsDecision } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { legendOf, marksOf } from "../../../shared/map.ts";
import type { BuildingRoom } from "../art/index.tsx";
import { drawnOf } from "../floor/layout.ts";
import { FloorMap } from "../floor/FloorMap.tsx";
import { Key } from "../floor/Key.tsx";
import { Dock, GoButton, Panel } from "../kit/index.tsx";
import { go, reviewPath } from "../router.ts";
import { STEPS } from "../steps.tsx";
import { endOf } from "./words.ts";

/** Every room in walking order, and whether each of its items has an answer. */
export function roomsOf(inspection: Inspection): BuildingRoom[] {
  const names = [...new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)])];
  return names.map((name) => {
    const items = inspection.items.filter((i) => i.room === name);
    const done = items.filter((i) => changeOf(i) !== "to_do").length;
    return { name, done, total: items.length, lit: done === items.length };
  }).filter((r) => r.total > 0);
}

const STEP = 110;
/** The lights come on one room after another, from the top. */
function useLights(rooms: BuildingRoom[]): BuildingRoom[] {
  const [on, setOn] = useState(() => (matchMedia("(prefers-reduced-motion: reduce)").matches ? rooms.length : 0));
  useEffect(() => {
    if (on >= rooms.length) return;
    const t = setTimeout(() => setOn(on + 1), on === 0 ? 260 : STEP);
    return () => clearTimeout(t);
  }, [on, rooms.length]);
  return rooms.map((r, n) => ({ ...r, lit: r.lit && n < on }));
}

/** The last screen: the whole apartment lit as far as it was checked, what came out of it, and the way on. */
export function End({ inspection }: { inspection: Inspection }) {
  const end = endOf(inspection);
  const rooms = useMemo(() => roomsOf(inspection), [inspection]);
  const shown = useLights(rooms);
  const marks = useMemo(() => marksOf(inspection.items), [inspection]);
  const walk = `/i/${inspection.id}/walk`;
  return (
    <>
      <div className="g-stage rv-end"><FloorMap turns rooms={shown} marks={marks} drawn={drawnOf(inspection)} onRoom={(name) => go(`${walk}/${encodeURIComponent(name)}`)} onMark={(m) => go(needsDecision(m.item) ? reviewPath(inspection.id, m.item.id) : `${walk}/${encodeURIComponent(m.item.room)}?item=${m.item.id}`)} /></div>
      <Panel title={end.title} line={end.lines.length > 0 && end.lines.map((l) => <p key={l} dir="auto">{l}</p>)}>
        <Key tones={legendOf(marks)} />
        <Dock>
        {end.go === "report"
          ? <GoButton to={`/i/${inspection.id}/report`}>{STEPS.report}</GoButton>
          : <GoButton to={walk}>{STEPS.walk}</GoButton>}
        </Dock>
      </Panel>
    </>
  );
}
