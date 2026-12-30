import { useEffect, useState } from "react";
import { changeOf, worthALook } from "../../../shared/compare.ts";
import type { Inspection, Item, Rating } from "../../../shared/types.ts";
import { lightOf } from "../art/index.tsx";
import { ageText } from "../desk/format.ts";
import { AiTag, Dock, GoButton, Panel, PhotoPair, RatingBar, RatingDot, ReadAloud, RoundButton, Sheet, SheetRow, tell } from "../kit/index.tsx";
import { enter, photoUrl } from "../store.ts";
import { ratingWord } from "../ui.tsx";
import { Finished, RoomPicture, TextBox, useSettled, WalkScreen } from "./parts.tsx";
import { CameraPlace, usePhotos } from "./Photos.tsx";
import { ApartmentPanel } from "./Rooms.tsx";
import { isDone, isLit, moveOn, paths, roomsOf, stepAfter, wantsPhoto } from "./where.ts";

const QUICK_REASONS = ["Blocked or covered", "Locked", "Couldn’t reach it"];
const TITLES = { why: "Couldn’t check", before: "At move-in", look: "Worth a closer look", note: "Add a note" };
type Open = "" | "more" | keyof typeof TITLES;

/** One item: its photos, five ratings, a note and the way on. The buttons stay where they are, whatever is above them. */
export function ItemScreen({ inspection, item, screenKey, fromLeave }: { inspection: Inspection; item: Item; screenKey: string; fromLeave: boolean }) {
  const { id } = inspection;
  const out = item.moveOut;
  const was = item.moveIn.rating;
  const room = roomsOf(inspection).find((r) => r.name === item.room)!;
  const locked = Boolean(inspection.finishedAt);
  const [open, setOpen] = useState<Open>("");
  const close = () => setOpen("");
  useEffect(close, [screenKey]);
  const settled = useSettled(screenKey);
  const photos = usePhotos(id, item);
  const look = worthALook(item);

  const step = fromLeave ? { label: "Back to the list", path: paths.leave(id) } : stepAfter(id, room, item);
  // Moving within a room replaces the address, so the phone's own Back button leaves the item in one step.
  const next = () => moveOn(step.path, { replace: true });
  const at = room.items.indexOf(item);
  const [earlier, later] = [room.items[at - 1], room.items[at + 1]];

  const rate = (rating: Rating) => {
    if (!settled()) return;
    navigator.vibrate?.(8);
    enter.moveOut(id, item.id, { rating, via: "tap" });
  };
  // An unsafe item stays on screen, so the warning is seen.
  const same = () => {
    if (!settled()) return;
    navigator.vibrate?.(8);
    enter.moveOut(id, item.id, { rating: was, via: "tap" }, { blind: true });
    tell(`${item.name} saved: ${was} ${ratingWord(was)}`);
    if (was !== 1) void moveOn(fromLeave ? paths.leave(id) : stepAfter(id, room, item, true).path, { replace: true });
  };
  // Upright photos stand side by side, where stacked they would lose their top and bottom.
  const shots = [item.moveIn.photos[0], out.photos[0] ?? item.moveIn.photos[0]];
  const upright = shots.every((p) => p && p.height > p.width * 1.15);
  const worse = changeOf(item) === "worse";
  const offerSame = was !== null && !isDone(item);

  return (
    <WalkScreen
      id={id} className="w-item" title={item.room} side={<ApartmentPanel inspection={inspection} current={room.name} />}
      back={fromLeave ? { name: "Back to the list", to: paths.leave(id) } : { name: "Back to the room", to: paths.room(id, item.room) }}
      right={<><ReadAloud id={`before ${item.id}`} text={spoken(item)} name="Read the move-in note aloud" />{!locked && <RoundButton name="More" icon="more" onPress={() => setOpen("more")} />}</>}
      light={shots[1] ? photoUrl(shots[1]) : lightOf(room.name, isLit(room))}
      dock={
        <Dock>
          {locked ? <Finished inspection={inspection} /> : wantsPhoto(item) ? <>
            <GoButton quiet onPress={() => void next()}>Skip photo</GoButton>
            <GoButton first="camera" icon={null} onPress={photos.shoot}>Take photo</GoButton>
          </> : <>
            <RoundButton big name={photos.name} icon="camera" onPress={photos.shoot} />
            {offerSame
              ? <GoButton onPress={same} icon={was === 1 ? null : "forward"}>Same as move-in</GoButton>
              : <GoButton onPress={() => void next()} icon={step.label === "Done" ? "check" : "forward"}>{step.label}</GoButton>}
          </>}
        </Dock>
      }
    >
      <div key={screenKey} className="g-stage w-pics w-slide" data-upright={upright || undefined}>
        <PhotoPair
          item={item} now="Now" missing={locked || !item.moveIn.photos.length ? undefined : { moveOut: <CameraPlace item={item} photos={photos} /> }}
          onRemove={locked ? undefined : async (when, photo) => void enter.removePhoto(id, item.id, photo.id)}
        >
          <RoomPicture id={id} room={room} />
        </PhotoPair>
      </div>

      <Panel
        live title={<span key={screenKey} className="w-slide">{item.name}</span>} aside={<div role="status">{look && <AiTag onPress={() => setOpen("look")}>AI suggests a look</AiTag>}</div>}
        line={out.rating === 1 ? <p role="alert" className="w-alarm">Unsafe. Get this fixed today.</p>
          : out.status === "not_checked" ? <button type="button" className="w-chosen" aria-pressed="true" disabled={locked} onClick={() => setOpen("why")}><b>Couldn’t check</b> {out.notCheckedReason}</button>
          : <button type="button" className="w-before" aria-haspopup="dialog" onClick={() => setOpen("before")}>{was === null ? "Not rated at move-in" : item.moveIn.note || "At move-in"}</button>}
      >
        <RatingBar value={out.rating} before={was} onPick={rate} disabled={locked} name={`Move-out rating for ${item.name}`} />
        {(out.rating !== null || out.note) && (
          <TextBox
            key={screenKey} id="note" bare label={worse ? "What changed?" : "Add a note"} placeholder={worse ? "What changed?" : "Add a note"}
            value={out.note} disabled={locked} onChange={(note) => enter.moveOut(id, item.id, { note })}
          />
        )}
      </Panel>
      {photos.parts}

      {/* One sheet that changes what it shows, so Back closes it in one step wherever it was opened. */}
      {open && (
        <Sheet title={open === "more" ? item.name : TITLES[open]} onClose={close}>
          {(shut) => open === "why" ? <WhyNot inspectionId={id} item={item} onDone={shut} />
            : open === "note" ? <div className="w-why"><TextBox id="early-note" bare rows={3} autoFocus label="Add a note" value={out.note} onChange={(note) => enter.moveOut(id, item.id, { note })} /><GoButton icon={null} onPress={shut}>Done</GoButton></div>
            : open === "before" ? <Before item={item} />
            : open === "look" ? <div className="w-then"><p>{look || "This was settled in the meantime."}</p><AiTag>From AI, not checked by a person</AiTag></div>
            : (
              <div className="g-rows">
                <SheetRow icon="close" state={out.status === "not_checked" ? "Chosen" : undefined} onPress={() => setOpen("why")}>Couldn’t check</SheetRow>
                <SheetRow icon="picture" onPress={() => { photos.choose(); shut(); }}>Choose photo</SheetRow>
                {photos.guided && <SheetRow icon="camera" onPress={() => { photos.take(); shut(); }}>Just take one</SheetRow>}
                {out.rating === null && !out.note && <SheetRow icon="pencil" onPress={() => setOpen("note")}>Add a note</SheetRow>}
                <SheetRow icon="record" onPress={() => setOpen("before")}>At move-in</SheetRow>
                {earlier && <SheetRow icon="back" to={paths.item(id, earlier)}>{earlier.name}</SheetRow>}
                {later && <SheetRow icon="forward" to={paths.item(id, later)}>{later.name}</SheetRow>}
                <SheetRow icon="mic" to={paths.room(id, room.name, "talk")}>Talk through the room</SheetRow>
              </div>
            )}
        </Sheet>
      )}
    </WalkScreen>
  );
}

/** What was written at move-in, as somebody would say it, for a person with their hands full. */
export function spoken(item: Item): string {
  const { rating, note } = item.moveIn;
  return [`${item.name}.`, rating === null ? "Not rated at move-in." : `At move-in: ${ratingWord(rating)}.`, note.trim()].filter(Boolean).join(" ");
}

/** How it was at move-in, in full. The line on the screen has only what fits. */
function Before({ item }: { item: Item }) {
  const { rating, note } = item.moveIn;
  return (
    <div className="w-then">
      <p><RatingDot rating={rating} /><b>{rating === null ? "Not rated, so it can’t be compared" : ratingWord(rating)}</b></p>
      {note && <p>{note}</p>}
      {item.ageAtMoveIn && <p className="g-dim">{ageText(item.ageAtMoveIn)}</p>}
    </div>
  );
}

/** Why an item couldn't be checked. It needs a reason, so the report can explain the gap. */
function WhyNot({ inspectionId, item, onDone }: { inspectionId: string; item: Item; onDone: () => void }) {
  const out = item.moveOut;
  const save = (reason: string) => enter.moveOut(inspectionId, item.id, reason.trim() ? { status: "not_checked", notCheckedReason: reason, via: "tap" } : { status: "todo" });
  return (
    <div className="w-why">
      <div className="w-reasons">
        {QUICK_REASONS.map((r) => <button key={r} type="button" aria-pressed={out.notCheckedReason === r} onClick={() => { save(r); onDone(); }}>{r}</button>)}
      </div>
      <TextBox id="why" label="Why couldn’t you check it?" value={out.notCheckedReason} maxLength={500} onChange={save} />
      {out.rating !== null && <p className="g-dim">This replaces the {out.rating} {ratingWord(out.rating)}.</p>}
      <GoButton icon={null} disabled={out.status !== "not_checked"} onPress={onDone}>Done</GoButton>
    </div>
  );
}
