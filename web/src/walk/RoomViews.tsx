import { useEffect, useState } from "react";
import { canEditMoveIn } from "../../../shared/byhand.ts";
import { plural, worthALook } from "../../../shared/compare.ts";
import type { Inspection, Item, Rating } from "../../../shared/types.ts";
import { lightOf } from "../art/index.tsx";
import { Dock, Glyph, GoButton, RatingBar, RatingDot, RoundButton, Sheet, SheetRow } from "../kit/index.tsx";
import { enter } from "../store.ts";
import { Link } from "../ui.tsx";
import { getExtra, setExtra } from "./db.ts";
import { useKept } from "./kept.ts";
import { Finished, RoomCard, TextBox, WalkScreen } from "./parts.tsx";
import { saidSize } from "../floor/layout.ts";
import { RoomFloor, RoomShots } from "./RoomFloor.tsx";
import { ApartmentPanel, useWayOn } from "./Rooms.tsx";
import { isDone, isLit, isStarted, moveOn, nextRoom, paths, roomsOf, type RoomInfo } from "./where.ts";

const restKey = (id: string, room: string) => `rest/${id}/${room}`;
/** Nothing entered yet, so marking it can't overwrite anything. */
const untouched = (i: Item) => !isDone(i) && !isStarted(i);
const markable = (i: Item) => untouched(i) && i.moveIn.rating !== null;

/** One room: its picture, and every item in it with its rating. */
export function RoomScreen({ inspection, room, home }: { inspection: Inspection; room: RoomInfo; /** It stands beside the building because nothing else is open. */ home?: boolean }) {
  const { id } = inspection;
  const locked = Boolean(inspection.finishedAt);
  const [more, setMore] = useState(false);
  const left = room.items.find((i) => !isDone(i));
  const rooms = roomsOf(inspection);
  const on = useWayOn(inspection, nextRoom(rooms, room.name));
  const twins = new Set(room.items.map((i) => i.name).filter((name, n, all) => all.indexOf(name) !== n));
  return (
    <WalkScreen
      id={id} side={<ApartmentPanel inspection={inspection} current={room.name} />} back={home ? undefined : { name: "Back to the building", to: paths.home(id) }}
      right={!locked && <RoundButton name="More for this room" icon="more" onPress={() => setMore(true)} />}
      light={lightOf(room.name, isLit(room))}
      dock={<Dock>{locked ? <Finished inspection={inspection} /> : <>{left && <RoundButton big name="Talk through the room" icon="mic" to={paths.room(id, room.name, "talk")} />}{left ? <GoButton to={paths.item(id, left)}>{`Next: ${left.name}`}</GoButton> : <GoButton to={on.path}>{on.label}</GoButton>}</>}</Dock>}
    >
      <RoomCard
        id={id} room={room} title={room.name} line={locked ? saidSize(inspection, room.name) || undefined : `${[saidSize(inspection, room.name), "Tap an item to rate it."].filter(Boolean).join(" · ")}${canEditMoveIn(inspection) ? " Your first rating here locks the move-in record." : ""}`} float={!locked && <UndoRest inspection={inspection} room={room} />} stage={<RoomFloor inspection={inspection} room={room} />}
      >
        <RoomShots inspection={inspection} room={room} />
        <ul className="w-items">
          {room.items.map((i) => (
            <li key={i.id}>
              <Link to={paths.item(id, i)} className="w-row">
                <span>{i.name}{twins.has(i.name) && i.moveIn.note && <small>{i.moveIn.note}</small>}{i.moveOut.status === "not_checked" && <small>{i.moveOut.notCheckedReason}</small>}</span>
                {worthALook(i) && <i className="w-look"><span aria-hidden>Look</span><span className="sr-only">AI suggests a look</span></i>}
                <Answer item={i} />
              </Link>
            </li>
          ))}
        </ul>
      </RoomCard>
      {more && (
        <Sheet title={room.name} onClose={() => setMore(false)}>
          <div className="g-rows">
            {room.items.some(markable) && <SheetRow icon="check" to={paths.room(id, room.name, "rest")}>Rest of this room: same as move-in</SheetRow>}
            <SheetRow icon="plus" to={paths.room(id, room.name, "add")}>Add an item</SheetRow>
            <SheetRow icon="mic" to={paths.room(id, room.name, "talk")}>Talk through the room</SheetRow>
          </div>
        </Sheet>
      )}
    </WalkScreen>
  );
}

/** Rated, couldn't be checked, started, or still empty. */
export function Answer({ item }: { item: Item }) {
  if (item.moveOut.status === "not_checked") return <span className="g-dot" data-rating="none" data-not-checked><Glyph name="close" /><span className="sr-only">Couldn’t check</span></span>;
  if (isStarted(item)) return <span className="g-dot" data-rating="none" data-started><i /><span className="sr-only">Started, not rated</span></span>;
  return <RatingDot rating={item.moveOut.rating} />;
}

/** Takes back "same as move-in" for a room. Only what is still exactly as it was marked: anything changed since is the person's own entry. */
function UndoRest({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const { id } = inspection;
  const [marked, setMarked] = useState<string[]>([]);
  useEffect(() => void getExtra<string[]>(restKey(id, room.name)).then((ids) => setMarked(ids ?? [])), [id, room.name]);
  const undoable = room.items.filter((i) => marked.includes(i.id) && isDone(i) && i.moveOut.rating === i.moveIn.rating && !i.moveOut.note.trim() && i.moveOut.photos.length === 0);
  if (!undoable.length) return null;
  const undo = () => {
    for (const i of undoable) enter.moveOut(id, i.id, { status: "todo" }, { blind: true });
    setMarked([]);
    void setExtra(restKey(id, room.name), null);
  };
  return <div className="w-pill g-glass w-undo" role="status"><span>{undoable.length} same as move-in</span><button type="button" onClick={undo}>Undo</button></div>;
}

/** "Everything else is fine", said once. Shows exactly what it will mark before it marks anything. */
export function RestOfRoom({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const { id } = inspection;
  const back = paths.room(id, room.name);
  const mark = room.items.filter(markable);
  const skip = room.items.filter((i) => !isDone(i) && !mark.includes(i));
  const confirm = async () => {
    for (const i of mark) enter.moveOut(id, i.id, { rating: i.moveIn.rating, via: "tap" }, { blind: true });
    const earlier = (await getExtra<string[]>(restKey(id, room.name))) ?? [];
    await setExtra(restKey(id, room.name), [...earlier, ...mark.map((i) => i.id)]).catch(() => {});
    await moveOn(back, { replace: true });
  };
  return (
    <WalkScreen
      id={id} side={<ApartmentPanel inspection={inspection} current={room.name} />} back={{ name: "Back to the room", to: back }} title={room.name}
      dock={<Dock><GoButton icon="check" disabled={!mark.length} onPress={() => void confirm()}>Mark {mark.length} {plural(mark.length, "item")}</GoButton></Dock>}
    >
      <RoomCard id={id} room={room} title="Same as move-in?" line="These get the same rating they had at move-in.">
        <ul className="w-items">
          {mark.map((i) => <li key={i.id} className="w-row"><span>{i.name}{i.moveIn.note && <small>{i.moveIn.note}</small>}</span><RatingDot rating={i.moveIn.rating} /></li>)}
        </ul>
        {skip.length > 0 && (
          <section className="w-group">
            <h2>Not these</h2>
            <ul className="w-items">{skip.map((i) => <li key={i.id} className="w-row"><span>{i.name}<small>{i.moveIn.rating === null ? "Not rated at move-in" : "Already started"}</small></span></li>)}</ul>
          </section>
        )}
      </RoomCard>
    </WalkScreen>
  );
}

export function AddItem({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const [entry, setEntry] = useKept(`new/${inspection.id}/${room.name}`, { name: "", ageAtMoveIn: "", note: "", rating: null as Rating | null });
  const set = (part: Partial<typeof entry>) => setEntry({ ...entry, ...part });
  const name = entry.name.trim();
  const add = () => {
    const { itemId } = enter.item(inspection.id, { room: room.name, name, ageAtMoveIn: entry.ageAtMoveIn.trim(), rating: entry.rating, note: entry.note.trim() });
    setEntry(null);
    return moveOn(`${paths.room(inspection.id, room.name)}?item=${itemId}`, { replace: true });
  };
  return (
    <WalkScreen
      id={inspection.id} side={<ApartmentPanel inspection={inspection} current={room.name} />} back={{ name: "Back to the room", to: paths.room(inspection.id, room.name) }} title={room.name}
      dock={<Dock><GoButton disabled={!name} onPress={() => void add()}>Add and check it</GoButton></Dock>}
    >
      <RoomCard id={inspection.id} room={room} title="Add an item" line="For something that isn’t on the list yet.">
        <TextBox id="new-name" label="What to check" value={entry.name} onChange={(v) => set({ name: v })} maxLength={120} autoFocus />
        <h2 className="w-if">At move-in, if you know</h2>
        <RatingBar value={entry.rating} onPick={(r) => set({ rating: r === entry.rating ? null : r })} name="Rating at move-in" />
        <TextBox id="new-age" label="Age" value={entry.ageAtMoveIn} onChange={(v) => set({ ageAtMoveIn: v })} maxLength={80} />
        <TextBox id="new-note" label="Note" value={entry.note} onChange={(v) => set({ note: v })} />
      </RoomCard>
    </WalkScreen>
  );
}
