import { useEffect, useState } from "react";
import { plural, worthALook } from "../../../shared/compare.ts";
import type { Inspection, Item, Rating } from "../../../shared/types.ts";
import { enter } from "../store.ts";
import { Link, RatingBadge, ratingWord } from "../ui.tsx";
import { getExtra, setExtra } from "./db.ts";
import { useKept } from "./kept.ts";
import { Check, Forward, Mic } from "./icons.tsx";
import { RatingButtons, Screen, TextBox } from "./parts.tsx";
import { isDone, moveOn, paths, roomsOf, stepAfterRoom, type RoomInfo } from "./where.ts";

const restKey = (id: string, room: string) => `rest/${id}/${room}`;
/** Nothing entered yet, so marking it can't overwrite anything. */
const untouched = (i: Item) => !isDone(i) && !i.moveOut.note.trim() && i.moveOut.photos.length === 0;

/** Every item in a room, with the ways to do several at once. */
export function RoomList({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const { id } = inspection;
  const locked = Boolean(inspection.finishedAt);
  const left = room.items.filter((i) => !isDone(i));
  const markable = room.items.filter((i) => untouched(i) && i.moveIn.rating !== null);
  const [marked, setMarked] = useState<string[]>([]);
  useEffect(() => void getExtra<string[]>(restKey(id, room.name)).then((ids) => setMarked(ids ?? [])), [id, room.name]);
  // Only what is still exactly as it was marked. Anything changed since is the person's own entry.
  const undoable = room.items.filter((i) => marked.includes(i.id) && isDone(i) && i.moveOut.rating === i.moveIn.rating && !i.moveOut.note.trim() && i.moveOut.photos.length === 0);
  const undo = () => {
    for (const i of undoable) enter.moveOut(id, i.id, { status: "todo" }, { blind: true });
    setMarked([]);
    void setExtra(restKey(id, room.name), null);
  };
  // A line that arrives while the list is open stays on one line, inside space the row already has, so no row moves under a thumb.
  const [looksAtOpen] = useState(() => new Set(room.items.filter(worthALook).map((i) => i.id)));
  const after = stepAfterRoom(inspection, roomsOf(inspection), room.name);

  return (
    <Screen
      id={id}
      back={{ label: "Back to the rooms", to: paths.rooms(id) }}
      title={room.name}
      under={<span>{room.done} of {room.items.length} done</span>}
      bar={left[0]
        ? <Link to={paths.item(id, left[0])} className="btn primary big">{room.done ? "Carry on" : "Start"}: {left[0].name}</Link>
        : <Link to={after.path} className="btn primary big">{after.label}</Link>}
    >
      <ul className="w-list card">
        {room.items.map((i) => (
          <li key={i.id}>
            <Link to={paths.item(id, i)} className="w-row" data-done={isDone(i) || undefined}>
              <span className="w-tick">{isDone(i) && <Check />}</span>
              <span className="w-row-main"><b>{i.name}</b>{i.moveOut.status === "not_checked" && <span className="small muted">{i.moveOut.notCheckedReason}</span>}
                {worthALook(i) && <span className={looksAtOpen.has(i.id) ? "small muted" : "small muted w-one-line"}>Worth a closer look: {worthALook(i)}</span>}</span>
              <span className="w-row-end">{i.moveOut.rating !== null ? <RatingBadge rating={i.moveOut.rating} /> : i.moveOut.status === "not_checked" ? "Not checked" : "To do"}</span>
              <Forward />
            </Link>
          </li>
        ))}
      </ul>
      {undoable.length > 0 && !locked && (
        <div className="w-undo card" role="status">
          <p>{undoable.length} {plural(undoable.length, "item")} marked the same as move-in.</p>
          <button type="button" className="btn" onClick={undo}>Undo</button>
        </div>
      )}
      {!locked && (
        <div className="w-stack">
          <Link to={paths.room(id, room.name, "talk")} className="btn big"><Mic />Talk through the room</Link>
          {markable.length > 0 && <Link to={paths.room(id, room.name, "rest")} className="btn big">Rest of this room: same as move-in</Link>}
          <Link to={paths.room(id, room.name, "add")} className="btn big">Add an item</Link>
        </div>
      )}
    </Screen>
  );
}

/** "Everything else is fine", said once. Shows exactly what it will mark before it marks anything. */
export function RestOfRoom({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const { id } = inspection;
  const list = paths.room(id, room.name, "list");
  const mark = room.items.filter((i) => untouched(i) && i.moveIn.rating !== null);
  const skip = room.items.filter((i) => !isDone(i) && !mark.includes(i));
  const confirm = async () => {
    for (const i of mark) enter.moveOut(id, i.id, { rating: i.moveIn.rating, via: "tap" }, { blind: true });
    const earlier = (await getExtra<string[]>(restKey(id, room.name))) ?? [];
    await setExtra(restKey(id, room.name), [...earlier, ...mark.map((i) => i.id)]).catch(() => {});
    await moveOn(list, { replace: true });
  };
  return (
    <Screen id={id} back={{ label: "Back to the room", to: list }} title={room.name} under={<span>Same as move-in</span>}
      bar={<>
        <Link to={list} className="btn w-prev">Cancel</Link>
        <button type="button" className="btn primary w-next" disabled={!mark.length} onClick={() => void confirm()}>Mark {mark.length} {plural(mark.length, "item")}</button>
      </>}>
      <div className="w-lead">
        <h1>Mark these the same as move-in?</h1>
        <p className="muted">Each one gets its move-in rating. Notes aren’t copied. You can undo it.</p>
      </div>
      <ul className="w-list card">
        {mark.map((i) => <li key={i.id} className="w-row"><span className="w-row-main"><b>{i.name}</b>{i.moveIn.note && <span className="small muted">Move-in note: {i.moveIn.note}</span>}</span><span className="w-row-end"><RatingBadge rating={i.moveIn.rating} /></span></li>)}
      </ul>
      {skip.length > 0 && (
        <section className="w-group">
          <h2>These stay as they are</h2>
          <ul className="w-list card">
            {skip.map((i) => <li key={i.id} className="w-row"><span className="w-row-main"><b>{i.name}</b><span className="small muted">{i.moveIn.rating === null ? "Not rated at move-in. Rate it yourself." : "You already started this one."}</span></span></li>)}
          </ul>
        </section>
      )}
    </Screen>
  );
}

export function AddItem({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const [entry, setEntry] = useKept(`new/${inspection.id}/${room.name}`, { name: "", ageAtMoveIn: "", note: "", rating: null as Rating | null });
  const { rating } = entry;
  const set = (part: Partial<typeof entry>) => setEntry({ ...entry, ...part });
  const name = entry.name.trim();
  const list = paths.room(inspection.id, room.name, "list");
  const add = () => {
    const { itemId } = enter.item(inspection.id, { room: room.name, name, ageAtMoveIn: entry.ageAtMoveIn.trim(), rating, note: entry.note.trim() });
    setEntry(null);
    return moveOn(`${paths.room(inspection.id, room.name)}?item=${itemId}`, { replace: true });
  };
  return (
    <Screen id={inspection.id} back={{ label: "Back to the room", to: list }} title={room.name} under={<span>New item</span>}
      bar={<><Link to={list} className="btn w-prev">Cancel</Link><button type="button" className="btn primary w-next" disabled={!name} onClick={() => void add()}>Add and check it</button></>}>
      <div className="w-lead"><h1>Add an item</h1></div>
      <TextBox id="new-name" label="What to check" value={entry.name} onChange={(v) => set({ name: v })} maxLength={120} autoFocus />
      <TextBox id="new-age" label="Age at move-in, if you know it" value={entry.ageAtMoveIn} onChange={(v) => set({ ageAtMoveIn: v })} maxLength={80} />
      <div className="w-field">
        <span className="w-label">Rating at move-in{rating ? `: ${rating} ${ratingWord(rating)}` : ", if you know it"}</span>
        <RatingButtons value={rating} onPick={(r) => set({ rating: r === rating ? null : r })} label="Rating at move-in" />
        <p className="small muted">Without one, it can’t be compared. You can still rate it now.</p>
      </div>
      <TextBox id="new-note" label="Note from move-in" value={entry.note} onChange={(v) => set({ note: v })} />
    </Screen>
  );
}
