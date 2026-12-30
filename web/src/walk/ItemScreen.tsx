import { useState } from "react";
import { changeOf, worthALook } from "../../../shared/compare.ts";
import type { Inspection, Item, Rating } from "../../../shared/types.ts";
import { ageText } from "../desk/format.ts";
import { enter, photoUrl, useSaveState } from "../store.ts";
import { Link, ratingWord } from "../ui.tsx";
import { Back, Forward, Mic } from "./icons.tsx";
import { RatingButtons, Screen, TextBox } from "./parts.tsx";
import { PhotoField, PhotoView } from "./Photos.tsx";
import { Refusal } from "./Refusals.tsx";
import { isDone, moveOn, paths, roomsOf, stepAfter } from "./where.ts";

const QUICK_REASONS = ["Blocked or covered", "Locked", "Couldn’t reach it"];

export function ItemScreen({ inspection, item, screenKey, fromLeave }: { inspection: Inspection; item: Item; screenKey: string; fromLeave: boolean }) {
  const rooms = roomsOf(inspection);
  const room = rooms.find((r) => r.name === item.room)!;
  const index = room.items.findIndex((i) => i.id === item.id);
  const before = room.items[index - 1];
  const step = fromLeave ? { label: "Back to the list", path: paths.leave(inspection.id) } : stepAfter(inspection, rooms, room, index);
  // Moving within a room replaces the address, so the phone's own Back button leaves the room in one step.
  const next = () => moveOn(step.path, { replace: Boolean(room.items[index + 1]) && !fromLeave });

  return (
    <Screen
      id={inspection.id}
      back={fromLeave ? { label: "Back to the list", to: paths.leave(inspection.id) } : { label: "Back to the rooms", to: paths.rooms(inspection.id) }}
      title={item.room}
      under={<Link to={paths.room(inspection.id, item.room, "list")} className="w-count">{index + 1} of {room.items.length} · All items</Link>}
      right={<Link to={paths.room(inspection.id, item.room, "talk")} className="btn w-talk" aria-label="Talk through the room"><Mic />Talk</Link>}
      bar={<>
        {!fromLeave && <button type="button" className="btn w-prev" disabled={!before} onClick={() => before && void moveOn(paths.item(inspection.id, before), { replace: true })}><Back /><span>Previous</span></button>}
        <button type="button" className="btn primary w-next" onClick={() => void next()}><span>{step.label}</span><Forward /></button>
      </>}
    >
      <ol className="w-steps" aria-hidden>{room.items.map((i, n) => <li key={i.id} data-done={isDone(i) || undefined} data-here={n === index || undefined} />)}</ol>
      <ItemForm key={screenKey} inspection={inspection} item={item} fromLeave={fromLeave} onNext={next} />
    </Screen>
  );
}

function ItemForm({ inspection, item, fromLeave, onNext }: { inspection: Inspection; item: Item; fromLeave: boolean; onNext: () => Promise<void> }) {
  const { id } = inspection;
  const out = item.moveOut;
  const was = item.moveIn.rating;
  const [explaining, setExplaining] = useState(out.status === "not_checked");
  const refused = useSaveState().refused.filter((c) => c.inspectionId === id && c.itemId === item.id);
  const worse = changeOf(item) === "worse";
  // Known when the screen opened: shown near the top and left there. Arrived since: shown last, where it moves nothing.
  const look = worthALook(item);
  const [lookAtOpen] = useState(look);
  const save = (edit: Parameters<typeof enter.moveOut>[2]) => enter.moveOut(id, item.id, edit);
  const rate = (rating: Rating) => {
    setExplaining(false);
    save({ rating, via: "tap" });
  };
  // An unsafe item stays on screen, so the warning is seen.
  const same = () => {
    setExplaining(false);
    enter.moveOut(id, item.id, { rating: was, via: "tap" }, { blind: true });
    if (was !== 1) void onNext();
  };

  return (
    <fieldset className="w-item" disabled={Boolean(inspection.finishedAt)}>
      <h1 aria-live="polite">{item.name}</h1>
      <MoveIn item={item} />

      {lookAtOpen && <p className="w-ask">Worth a closer look: {lookAtOpen}</p>}

      <h2 className="w-side">Move-out</h2>
      <RatingButtons value={out.rating} onPick={rate} label={`Move-out rating for ${item.name}`} />
      {out.rating === 1 && <p className="w-unsafe" role="alert">Unsafe. Get this fixed today.</p>}
      <div className="w-pair w-quickest">
        {was !== null && <button type="button" className="btn" onClick={same}>Same as move-in{was !== 1 && !fromLeave && ", next"}</button>}
        <button type="button" className="btn" aria-pressed={out.status === "not_checked"} aria-expanded={explaining} onClick={() => setExplaining(!explaining || out.status === "not_checked")}>Couldn’t check</button>
      </div>
      {explaining && (
        <div className="w-why card">
          <TextBox id="why" label="Why couldn’t you check it?" value={out.notCheckedReason} maxLength={500}
            onChange={(text) => save(text.trim() ? { status: "not_checked", notCheckedReason: text, via: "tap" } : { status: "todo" })} />
          <div className="w-quick">
            {QUICK_REASONS.map((r) => <button key={r} type="button" className="btn" aria-pressed={out.notCheckedReason === r} onClick={() => save({ status: "not_checked", notCheckedReason: r, via: "tap" })}>{r}</button>)}
          </div>
          {out.status !== "not_checked" && <p className="small muted">{out.rating ? `Adding a reason replaces the ${out.rating} ${ratingWord(out.rating)} rating.` : "It needs a reason, so the report can explain the gap."}</p>}
        </div>
      )}
      <TextBox id="note" label={worse ? "It got worse. What changed?" : "Note, if there’s something to say"} value={out.note} onChange={(note) => save({ note })} />
      <PhotoField inspectionId={id} item={item} ask={worse} />
      {out.status === "todo" && (out.note.trim() || out.photos.length > 0) && <p className="small muted">Saved. This one still needs a rating.</p>}
      {refused.map((c) => <Refusal key={c.key} change={c} inspection={inspection} />)}
      <div role="status">{look && look !== lookAtOpen && <p className="w-ask">Worth a closer look: {look}</p>}</div>
    </fieldset>
  );
}

function MoveIn({ item }: { item: Item }) {
  const { rating, note, photos } = item.moveIn;
  const [open, setOpen] = useState<number | null>(null);
  const age = ageText(item.ageAtMoveIn);
  return (
    <section className="w-movein card" aria-label="At move-in">
      <div>
        <h2 className="w-side">Move-in</h2>
        <p className="w-was">
          {rating === null ? "Not rated at move-in, so it can’t be compared" : <><b>{rating} {ratingWord(rating)}</b>{age && <span className="small muted"> · {age}</span>}</>}
        </p>
        {note && <p>{note}</p>}
        {rating === null && age && <p className="small muted">{age}</p>}
      </div>
      {photos.length > 0 && (
        <button type="button" className="w-thumb" onClick={() => setOpen(photos.length - 1)} aria-label="Enlarge the move-in photo">
          <img src={photoUrl(photos.at(-1)!)} alt={`${item.name} at move-in`} />
          {photos.length > 1 && <span>{photos.length}</span>}
        </button>
      )}
      {open !== null && <PhotoView photos={photos} start={open} title={`${item.name}, move-in`} onClose={() => setOpen(null)} />}
    </section>
  );
}
