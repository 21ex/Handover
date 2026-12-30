import { useEffect, useState } from "react";
import { changeOf, worthALook } from "../../../shared/compare.ts";
import type { Inspection, Item, Rating } from "../../../shared/types.ts";
import { ageText } from "../desk/format.ts";
import { AiTag, Dock, GoldButton, PhotoPair, RatingBar, RatingDot, RoundButton, Sheet, SheetRow, tell, UnsafeTag } from "../kit/index.tsx";
import { enter } from "../store.ts";
import { ratingWord } from "../ui.tsx";
import { Finished, RoomPicture, TextBox, useSettled, WalkScreen } from "./parts.tsx";
import { CameraPlace, usePhotos } from "./Photos.tsx";
import { ApartmentPanel } from "./Rooms.tsx";
import { isDone, moveOn, paths, roomsOf, stepAfter } from "./where.ts";

const QUICK_REASONS = ["Blocked or covered", "Locked", "Couldn’t reach it"];
const TITLES = { why: "Couldn’t check", before: "At move-in", look: "Worth a closer look" };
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
  const offerSame = was !== null && !isDone(item);

  return (
    <WalkScreen
      id={id} className="w-item" title={item.room} tone={out.rating === 1 ? "unsafe" : undefined} side={<ApartmentPanel inspection={inspection} current={room.name} />}
      back={fromLeave ? { name: "Back to the list", to: paths.leave(id) } : { name: "Back to the room", to: paths.room(id, item.room) }}
      right={!locked && <RoundButton name="More" icon="more" onPress={() => setOpen("more")} />}
      dock={
        <Dock>
          {locked ? <Finished inspection={inspection} /> : <>
            <RoundButton big name={photos.name} icon="camera" onPress={photos.shoot} />
            {offerSame
              ? <GoldButton onPress={same} icon={was === 1 ? null : "forward"}>Same as move-in{was !== 1 && !fromLeave && ", next"}</GoldButton>
              : <GoldButton quiet onPress={() => void next()} icon={step.label === "Done" ? "check" : "forward"}>{step.label}</GoldButton>}
          </>}
        </Dock>
      }
    >
      <div key={screenKey} className="w-pics w-slide" data-upright={upright || undefined}>
        <PhotoPair
          item={item} now="Now" missing={locked || !item.moveIn.photos.length ? undefined : { moveOut: <CameraPlace item={item} photos={photos} /> }}
          onRemove={locked ? undefined : async (when, photo) => void enter.removePhoto(id, item.id, photo.id)}
        >
          <RoomPicture id={id} room={room} unsafe={out.rating === 1} />
        </PhotoPair>
      </div>

      <div className="w-about">
        <div className="w-name">
          <h1 aria-live="polite"><span key={screenKey} className="w-slide">{item.name}</span></h1>
          <div role="status">{look && <AiTag onPress={() => setOpen("look")}>AI suggests a look</AiTag>}</div>
        </div>
        {out.rating === 1 ? <p className="w-alarm" role="alert"><UnsafeTag>Unsafe. Get this fixed today.</UnsafeTag></p>
          : out.status === "not_checked" ? <button type="button" className="w-chosen" aria-pressed="true" disabled={locked} onClick={() => setOpen("why")}><b>Couldn’t check</b><span>{out.notCheckedReason}</span></button>
          : <button type="button" className="w-before" aria-haspopup="dialog" onClick={() => setOpen("before")}>{was === null ? "Not rated at move-in" : <><b>{was}</b> at move-in</>}{item.moveIn.note && <> · {item.moveIn.note}</>}</button>}
      </div>

      <div className="w-hands">
        <TextBox
          key={screenKey} id="note" bare label={changeOf(item) === "worse" ? "What changed?" : "Add a note"} placeholder={changeOf(item) === "worse" ? "What changed?" : "Add a note"}
          value={out.note} disabled={locked} onChange={(note) => enter.moveOut(id, item.id, { note })}
        />
        <RatingBar value={out.rating} before={was} onPick={rate} disabled={locked} name={`Move-out rating for ${item.name}`} />
      </div>
      {photos.parts}

      {/* One sheet that changes what it shows, so Back closes it in one step wherever it was opened. */}
      {open && (
        <Sheet title={open === "more" ? item.name : TITLES[open]} onClose={close}>
          {(shut) => open === "why" ? <WhyNot inspectionId={id} item={item} onDone={shut} />
            : open === "before" ? <Before item={item} />
            : open === "look" ? <div className="w-then"><p>{look || "This was settled in the meantime."}</p><AiTag>From AI, not checked by a person</AiTag></div>
            : (
              <div className="g-rows">
                <SheetRow icon="close" state={out.status === "not_checked" ? "Chosen" : undefined} onPress={() => setOpen("why")}>Couldn’t check</SheetRow>
                <SheetRow icon="picture" onPress={() => { photos.choose(); shut(); }}>Choose photo</SheetRow>
                {photos.guided && <SheetRow icon="camera" onPress={() => { photos.take(); shut(); }}>Just take one</SheetRow>}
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
      <GoldButton icon={null} disabled={out.status !== "not_checked"} onPress={onDone}>Done</GoldButton>
    </div>
  );
}
