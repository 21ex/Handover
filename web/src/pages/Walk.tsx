import { useEffect } from "react";
import { go } from "../router.ts";
import { actions, currentId, useInspection, useSignal } from "../store.ts";
import { Busy, Link } from "../ui.tsx";
import { ItemScreen } from "../walk/ItemScreen.tsx";
import { Leave } from "../walk/Leave.tsx";
import { Screen } from "../walk/parts.tsx";
import { Refusals } from "../walk/Refusals.tsx";
import { Rooms } from "../walk/Rooms.tsx";
import { AddItem, RestOfRoom, RoomList } from "../walk/RoomViews.tsx";
import { resumeTalks } from "../walk/talk.ts";
import { TalkScreen } from "../walk/TalkScreen.tsx";
import { isDone, paths, roomsOf, useWhere } from "../walk/where.ts";
import "../walk/walk.css";

/** The phone side: one apartment, room by room, one item at a time. */
export default function Walk({ id, room: roomName }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  const { view, item: itemId, fromLeave } = useWhere();
  const signal = useSignal();
  useEffect(() => {
    if (signal) void resumeTalks(id);
  }, [id, signal]);

  const room = inspection && roomName ? roomsOf(inspection).find((r) => r.name === roomName) : undefined;
  const item = room && (room.items.find((i) => i.id === currentId(itemId)) ?? room.items.find((i) => !isDone(i)) ?? room.items[0]);

  // Opening a room goes to the first item not done. Naming it in the address keeps it open once it has a rating.
  const settled = !room || Boolean(view) || item?.id === currentId(itemId);
  useEffect(() => {
    if (!settled && item) go(paths.item(id, item), { replace: true });
  }, [settled, id, item?.id]);

  if (!inspection) return (
    <Screen id={id} back={{ label: "Back to the start", to: "/" }} title="Walk">
      <div className="w-lead">{error ? <><h1>This inspection can’t be opened</h1><p className="muted">{error}</p><Link to="/" className="btn">All inspections</Link></> : <Busy>Opening the inspection</Busy>}</div>
    </Screen>
  );

  const finished = inspection.finishedAt && (
    <div className="w-finished" role="note">
      <p>This report is finished. Reopen it to change anything.</p>
      <button type="button" className="btn" disabled={!signal} onClick={() => void actions.finish(id, false).catch(() => {})}>Reopen</button>
    </div>
  );
  if (view === "leave") return <>{finished}<Leave inspection={inspection} /></>;
  if (view === "refused") return <Refusals inspection={inspection} />;
  if (!room || !item) return <>{finished}<Rooms inspection={inspection} /></>;
  if (view === "list") return <>{finished}<RoomList inspection={inspection} room={room} /></>;
  if (!inspection.finishedAt) {
    if (view === "rest") return <RestOfRoom inspection={inspection} room={room} />;
    if (view === "talk") return <TalkScreen inspection={inspection} room={room} />;
    if (view === "add") return <AddItem inspection={inspection} room={room} />;
  }
  return <>{finished}<ItemScreen inspection={inspection} item={item} screenKey={itemId || item.id} fromLeave={fromLeave} /></>;
}
