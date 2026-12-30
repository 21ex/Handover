import { useEffect, useLayoutEffect } from "react";
import { GoldButton, Screen, RoundButton, TopBar, useWide, WaitScreen } from "../kit/index.tsx";
import { currentId, useInspection, useSignal } from "../store.ts";
import { ItemScreen } from "../walk/ItemScreen.tsx";
import { Leave } from "../walk/Leave.tsx";
import { noteLights } from "../walk/parts.tsx";
import { Refusals } from "../walk/Refusals.tsx";
import { noteRoom, Rooms } from "../walk/Rooms.tsx";
import { AddItem, RestOfRoom, RoomScreen } from "../walk/RoomViews.tsx";
import { resumeTalks } from "../walk/talk.ts";
import { TalkScreen } from "../walk/TalkScreen.tsx";
import { isLit, nextRoom, roomsOf, useWhere } from "../walk/where.ts";

/** The walk: the building, one room, one item. */
export default function Walk({ id, room: roomName }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  const { view, item: itemId, fromLeave } = useWhere();
  const signal = useSignal();
  const wide = useWide();
  useEffect(() => {
    if (signal) void resumeTalks(id);
  }, [id, signal]);

  const opened = inspection !== null;
  useEffect(() => {
    if (inspection) noteLights(id, roomsOf(inspection).filter(isLit).map((r) => r.name));
  }, [id, opened]);

  // Told on the way out, when the building isn't drawn yet.
  useLayoutEffect(() => {
    if (roomName) noteRoom(id, roomName);
  }, [id, roomName]);

  if (!inspection) return error ? (
    <Screen center top={<TopBar left={<RoundButton name="All apartments" icon="back" to="/" />} />}>
      <div className="w-lost"><h1>This inspection can’t be opened</h1><p className="g-dim">{error}</p><GoldButton to="/" icon={null}>All apartments</GoldButton></div>
    </Screen>
  ) : <WaitScreen />;

  if (view === "leave") return <Leave inspection={inspection} />;
  if (view === "refused") return <Refusals inspection={inspection} />;

  const rooms = roomsOf(inspection);
  const room = rooms.find((r) => r.name === roomName);
  if (!room) {
    // With room to spare, the next room stands beside the building.
    const next = wide && !inspection.finishedAt && nextRoom(rooms);
    return next ? <RoomScreen inspection={inspection} room={next} home /> : <Rooms inspection={inspection} />;
  }
  if (!inspection.finishedAt) {
    if (view === "rest") return <RestOfRoom inspection={inspection} room={room} />;
    if (view === "talk") return <TalkScreen inspection={inspection} room={room} />;
    if (view === "add") return <AddItem inspection={inspection} room={room} />;
  }
  const item = itemId && room.items.find((i) => i.id === currentId(itemId));
  if (!item) return <RoomScreen inspection={inspection} room={room} />;
  return <ItemScreen inspection={inspection} item={item} screenKey={itemId} fromLeave={fromLeave} />;
}
