import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { canFinish, plural } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { Building, lightOfAll, roomKind } from "../art/index.tsx";
import { rowsOf } from "../art/kind.ts";
import { Bar, Dock, Figure, GoButton, MenuSheet, Panel, RoundButton, SheetRow, tell } from "../kit/index.tsx";
import { go } from "../router.ts";
import { actions, useSignal } from "../store.ts";
import { extraKeys } from "./db.ts";
import { useLights, WalkScreen } from "./parts.tsx";
import { talkKey } from "./talk.ts";
import { forBuilding, isDone, isLit, leaveCount, nextRoom, paths, roomsOf, type RoomInfo } from "./where.ts";

/** The apartment as a small building. A room is dark until everything in it has an answer, and then its light comes on. */
export function Rooms({ inspection }: { inspection: Inspection }) {
  const { id } = inspection;
  const rooms = roomsOf(inspection);
  const next = nextRoom(rooms);
  const asks = leaveCount(inspection);
  const on = useWayOn(inspection, next);
  return (
    <WalkScreen
      id={id} className="w-home" back={{ name: "All apartments", to: "/" }} right={<MenuButton inspection={inspection} />}
      dock={<Dock><GoButton to={on.path}>{on.label}</GoButton></Dock>} light={buildingLight(rooms)}
    >
      <Lights inspection={inspection} rooms={rooms} current={next?.name} />
      <Panel title={nameOf(inspection)}>
        <Checked inspection={inspection} />
        <Bar {...checked(inspection)} />
        {!next && asks > 0 && <div className="w-asks"><SheetRow to={paths.leave(id)} state={String(asks)}>Before you leave</SheetRow></div>}
      </Panel>
    </WalkScreen>
  );
}

const nameOf = (i: Inspection) => i.unit || i.sourceFile || "This apartment";
/** What nobody could check has an answer, so its room is lit, but it is never counted as checked. */
function checked({ items }: Inspection) {
  const missed = items.filter((i) => i.moveOut.status === "not_checked").length;
  const answered = items.filter(isDone).length;
  return { done: answered === items.length ? items.length - missed : answered, total: items.length };
}
const Checked = ({ inspection }: { inspection: Inspection }) => { const { done, total } = checked(inspection); return <Figure n={done}>of {total} {plural(total, "item")} checked</Figure>; };
/** What the screen around an apartment is lit by. */
export const buildingLight = (rooms: RoomInfo[]) => lightOfAll(rooms.map((r) => ({ name: r.name, lit: isLit(r) })));

/** The one main button: the next room, then the changes to decide, then the report. */
export function useWayOn(inspection: Inspection, next: RoomInfo | null): { label: string; path: string } {
  const { id } = inspection;
  if (next && !inspection.finishedAt) return { label: next.name, path: paths.room(id, next.name) };
  if (inspection.finishedAt || canFinish(inspection).ok) return { label: "Open the report", path: `/i/${id}/report` };
  return { label: "See what changed", path: paths.changed(id) };
}

/** The apartment on the left of a wide screen, beside the room or the item that is open. */
export function ApartmentPanel({ inspection, current }: { inspection: Inspection; current?: string }) {
  const rooms = roomsOf(inspection);
  return (
    <div className="w-panel">
      <div className="w-panel-top"><RoundButton name="All apartments" icon="back" to="/" /><MenuButton inspection={inspection} /></div>
      <Lights beside inspection={inspection} rooms={rooms} current={current} />
      <div><p className="w-unit">{nameOf(inspection)}</p><Checked inspection={inspection} /><Bar {...checked(inspection)} /></div>
    </div>
  );
}

/** The room that was open last, so the building can be stepped back to from there. */
let cameFrom = "";
export const noteRoom = (id: string, room: string) => void (cameFrom = `${id}/${room}`);

export function Lights({ inspection, rooms, current, beside }: { inspection: Inspection; rooms: RoomInfo[]; current?: string; beside?: boolean }) {
  const { id } = inspection;
  const box = useRef<HTMLDivElement>(null);
  const { shown, fresh } = useLights("building", id, rooms.filter(isLit).map((r) => r.name));
  // Two rooms with the same picture, or one we have no picture for, need their names on them.
  const kinds = rooms.map((r) => roomKind(r.name));
  const names = kinds.includes("room") || new Set(kinds).size < kinds.length;
  const rows = rowsOf(rooms).length;
  const placeOf = (name: string) => {
    const button = [...box.current!.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith(`${name}, `));
    if (!button) return null;
    const [r, all] = [button.getBoundingClientRect(), box.current!.getBoundingClientRect()];
    const grown = all.width / box.current!.offsetWidth || 1; // it may still be stepping back
    return { x: (r.left - all.left + r.width / 2) / grown, y: (r.top - all.top + r.height / 2) / grown, size: r.width / grown };
  };
  // Stepping back out of a room, to where it is in the building. Every button works from the first moment.
  useLayoutEffect(() => {
    const left = cameFrom.startsWith(`${id}/`) ? placeOf(cameFrom.slice(id.length + 1)) : null;
    cameFrom = "";
    if (!left || beside || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    box.current!.style.transformOrigin = `${left.x}px ${left.y}px`;
    box.current!.animate([{ transform: "scale(2.05)", opacity: 0.35 }, { transform: "none", opacity: 1 }], { duration: 460, easing: "cubic-bezier(.32,.72,0,1)" });
  }, []);
  const bloom = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const at = fresh && placeOf(fresh);
    if (at) Object.assign(bloom.current!.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.size}px` });
  }, [fresh]);
  useEffect(() => {
    if (fresh) tell(`${fresh} is done`);
  }, [fresh]);
  // A tall building opens at the room that comes next.
  useEffect(() => {
    const room = box.current?.querySelector<HTMLElement>("button[aria-current]");
    if (room && room.getBoundingClientRect().bottom > innerHeight - 110) room.scrollIntoView({ block: "center", behavior: "instant" });
  }, []);
  return (
    <div className="g-stage w-stand" data-tall={rows > 7 || undefined}><div ref={box} className="w-building">
      <Building rooms={forBuilding(rooms).map((r) => ({ ...r, lit: shown.includes(r.name) }))} current={current} names={names} fit={rows > 7 ? undefined : "100cqh"} onOpen={(name) => go(paths.room(id, name))} />
      {fresh && <i key={fresh} ref={bloom} className="w-bloom" aria-hidden />}
    </div></div>
  );
}

/** Everything about this apartment that isn't the next step. */
function MenuButton({ inspection }: { inspection: Inspection }) {
  const { id } = inspection;
  const [open, setOpen] = useState(false);
  const signal = useSignal();
  const spoken = useSpokenRooms(id);
  const asks = leaveCount(inspection);
  const close = () => setOpen(false);
  return (
    <>
      <RoundButton name="More" icon="more" onPress={() => setOpen(true)} />
      {open && (
        <MenuSheet inspection={inspection} onClose={close}>
          <SheetRow icon="list" to={paths.leave(id)} state={asks ? String(asks) : undefined}>Before you leave</SheetRow>
          {spoken.map((room) => <SheetRow key={room} icon="mic" to={paths.room(id, room, "talk")} state="Not saved yet">{room}</SheetRow>)}
          {inspection.finishedAt && signal && <SheetRow icon="lock" onPress={() => { close(); void actions.finish(id, false).catch((e: Error) => tell(e.message, { show: true })); }}>Reopen</SheetRow>}
        </MenuSheet>
      )}
    </>
  );
}

/** Rooms where someone talked, but the list was never saved. */
function useSpokenRooms(id: string) {
  const [rooms, setRooms] = useState<string[]>([]);
  useEffect(() => {
    const prefix = talkKey(id, "");
    void extraKeys(prefix).then((keys) => setRooms(keys.map((k) => k.slice(prefix.length))));
  }, [id]);
  return rooms;
}
