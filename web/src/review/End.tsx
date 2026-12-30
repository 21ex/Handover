import { useEffect, useMemo, useState } from "react";
import { changeOf } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { Building, type BuildingRoom } from "../art/index.tsx";
import { Dock, GoldButton, RoundButton, tell } from "../kit/index.tsx";
import { go } from "../router.ts";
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

/** Sends the address of the report with the phone's own share sheet, or copies it where there is none. */
async function share(inspection: Inspection) {
  const url = `${location.origin}/i/${inspection.id}/report`;
  if (navigator.share) {
    try { return await navigator.share({ title: `${inspection.unit}, report`, url }); } catch (e) { if ((e as Error).name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    tell("Link copied", { show: true });
  } catch {
    tell(`Couldn’t copy it. The address is ${url}`, { show: true });
  }
}

/** The last screen: the whole apartment lit as far as it was checked, what came out of it, and the way on. */
export function End({ inspection }: { inspection: Inspection }) {
  const end = endOf(inspection);
  const rooms = useMemo(() => roomsOf(inspection), [inspection]);
  const shown = useLights(rooms);
  const many = rooms.length > 9; // then it scrolls instead of getting smaller
  const walk = `/i/${inspection.id}/walk`;
  return (
    <div className="rv-end" data-many={many || undefined}>
      <div className="rv-end-words">
        <h1 id="rv-name" tabIndex={-1} data-hero>{end.title}</h1>
        {end.lines.map((l) => <p key={l} dir="auto">{l}</p>)}
      </div>
      <div className="rv-end-place"><Building rooms={shown} fit={many ? undefined : "98cqh"} onOpen={(name) => go(`${walk}/${encodeURIComponent(name)}`)} /></div>
      <Dock>
        {end.go === "report"
          ? <><RoundButton big name="Share the report" icon="share" onPress={() => void share(inspection)} /><GoldButton icon={null} to={`/i/${inspection.id}/report`}>Open the report</GoldButton></>
          : <GoldButton to={walk}>{end.title === "Nothing walked yet" ? "Start the walk" : "Go on with the walk"}</GoldButton>}
      </Dock>
    </div>
  );
}
