import { useEffect, useMemo, useState } from "react";
import { canEditMoveIn } from "../../../shared/byhand.ts";
import { needsDecision, plural } from "../../../shared/compare.ts";
import { legendOf, marksOf } from "../../../shared/map.ts";
import type { Inspection } from "../../../shared/types.ts";
import { lightOfAll } from "../art/index.tsx";
import { Key } from "../floor/Key.tsx";
import { drawnOf } from "../floor/layout.ts";
import { FloorMap } from "../floor/FloorMap.tsx";
import { Bar, Dock, Figure, Glyph, GoButton, MenuSheet, Panel, RoundButton, SheetRow, tell } from "../kit/index.tsx";
import { go, reviewPath } from "../router.ts";
import { nextStep, STEPS, Steps } from "../steps.tsx";
import { actions, useSignal } from "../store.ts";
import { extraKeys } from "./db.ts";
import { useLights, useReopens, WalkScreen } from "./parts.tsx";
import { talkKey } from "./talk.ts";
import { forBuilding, isDone, isLit, leaveCount, nextRoom, paths, roomsOf, type RoomInfo } from "./where.ts";

/** The apartment as a small building. A room is dark until everything in it has an answer, and then its light comes on. */
export function Rooms({ inspection }: { inspection: Inspection }) {
  const { id } = inspection;
  const rooms = roomsOf(inspection);
  const next = nextRoom(rooms);
  const asks = leaveCount(inspection);
  const on = useWayOn(inspection, next);
  const reopens = useReopens();
  const [into, setInto] = useState<string | null>(null);
  return (
    <WalkScreen
      id={id} floor className="w-home" title={STEPS.walk} back={{ name: "All apartments", to: "/" }} right={<MenuButton inspection={inspection} />}
      dock={<Dock>{next && !inspection.finishedAt ? <GoButton onPress={() => setInto(next.name)}>{on.label}</GoButton> : <GoButton to={on.path}>{on.label}</GoButton>}</Dock>} light={buildingLight(rooms)}
    >
      <Steps short inspection={inspection} />
      <Lights inspection={inspection} rooms={rooms} current={next?.name} into={into} onInto={setInto} />
      <Panel title={nameOf(inspection)} line={inspection.finishedAt ? "The report is finished." : next ? "Go room by room. Rate each item in it." : "Every room is done."}>
        {next && !inspection.finishedAt && reopens === false && <p className="w-keep"><Glyph name="info" /><span>Keep this page open until you’re back on Wi-Fi.</span></p>}
        {canEditMoveIn(inspection) && <p className="w-keep"><Glyph name="lock" /><span>Your first rating here locks the move-in record.</span></p>}
        {!next && <Key tones={legendOf(marksOf(inspection.items))} />}
        {!next && asks > 0 && <div className="w-asks"><SheetRow to={paths.leave(id)} state={String(asks)}>Before you leave</SheetRow></div>}
      </Panel>
    </WalkScreen>
  );
}

const nameOf = (i: Inspection) => i.unit || i.building || i.sourceFile || "This apartment";
/** What nobody could check has an answer, so its room is lit, but it is never counted as checked. */
function checked({ items }: Inspection) {
  const missed = items.filter((i) => i.moveOut.status === "not_checked").length;
  return { done: items.filter(isDone).length - missed, total: items.length };
}
const Checked = ({ inspection }: { inspection: Inspection }) => {
  const { done, total } = checked(inspection), missed = total - done;
  const all = inspection.items.every(isDone);
  return <Figure n={done}>{all ? `checked${missed ? `, ${missed} couldn’t be checked` : ""}` : `of ${total} ${plural(total, "item")} checked`}</Figure>;
};
/** What the screen around an apartment is lit by. */
export const buildingLight = (rooms: RoomInfo[]) => lightOfAll(rooms.map((r) => ({ name: r.name, lit: isLit(r) })));

/** The one main button: the next room, then the next step. */
export function useWayOn(inspection: Inspection, next: RoomInfo | null): { label: string; path: string } {
  const { id } = inspection;
  if (next && !inspection.finishedAt) return { label: `Next: ${next.name}`, path: paths.room(id, next.name) };
  const step = nextStep(inspection);
  return { label: step.name, path: step.to };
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

/** The floor of the apartment, with a mark on each thing that needs attention. */
export function Lights({ inspection, rooms, current, beside, into, onInto }: { inspection: Inspection; rooms: RoomInfo[]; current?: string; beside?: boolean; into?: string | null; /** Fly into the room first. Without it, its page opens at once. */ onInto?: (room: string) => void }) {
  const { id } = inspection;
  const { shown, fresh } = useLights("building", id, rooms.filter(isLit).map((r) => r.name));
  const marks = useMemo(() => marksOf(inspection.items), [inspection]);
  useEffect(() => {
    if (fresh) tell(`${fresh} is done`);
  }, [fresh]);
  return (
    <div className="g-stage w-stand">
      <FloorMap
        turns rooms={forBuilding(rooms).map((r) => ({ ...r, lit: shown.includes(r.name) }))} marks={marks} drawn={drawnOf(inspection)} current={beside ? current : null} hands={!beside} dive={into} onDived={(name) => go(paths.room(id, name))}
        onRoom={(name) => (onInto ? onInto(name) : go(paths.room(id, name)))} onMark={(m) => go(needsDecision(m.item) ? reviewPath(id, m.item.id) : paths.item(id, m.item))}
      />
      {!beside && !inspection.finishedAt && <div className="w-arrange"><RoundButton name="Move rooms on the floor plan" word="Move rooms" icon="move" to={`/i/${id}/layout`} /></div>}
    </div>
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
      <RoundButton name="Menu" icon="more" onPress={() => setOpen(true)} />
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
