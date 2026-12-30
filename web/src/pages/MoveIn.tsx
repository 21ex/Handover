import { useEffect, useState } from "react";
import { canEditMoveIn, ratedAtMoveIn } from "../../../shared/byhand.ts";
import type { Inspection, Item, Rating } from "../../../shared/types.ts";
import { lightOf } from "../art/index.tsx";
import { Field } from "../desk/Details.tsx";
import { LostScreen, Problem, useAct } from "../desk/Page.tsx";
import { drawnOf } from "../floor/layout.ts";
import { FloorMap } from "../floor/FloorMap.tsx";
import { Bar, Dock, GoButton, Panel, PhotoPair, RatingBar, RoundButton, Sheet, SheetRow, tell, WaitScreen } from "../kit/index.tsx";
import { go } from "../router.ts";
import { STEPS } from "../steps.tsx";
import { actions, currentId, enter, photoUrl, useInspection } from "../store.ts";
import { TextBox, useSettled, WalkScreen } from "../walk/parts.tsx";
import { usePhotos } from "../walk/Photos.tsx";
import { RoomArt } from "../art/index.tsx";
import { moveOn, useWhere } from "../walk/where.ts";

export const moveInPath = (id: string, itemId: string) => `/i/${id}/movein?item=${itemId}`;
const recordPath = (id: string) => `/i/${id}/record`;

/** In the order they are walked: room by room. */
export const inOrder = (i: Inspection): Item[] => {
  const rooms = [...new Set([...i.rooms, ...i.items.map((x) => x.room)])];
  return [...i.items].sort((a, b) => rooms.indexOf(a.room) - rooms.indexOf(b.room) || a.number - b.number);
};
/** The next item with no move-in rating, walking on from this one. */
export const nextUnrated = (i: Inspection, from?: Item): Item | undefined => {
  const all = inOrder(i);
  return all.slice(from ? all.findIndex((x) => x.id === from.id) + 1 : 0).find((x) => x.moveIn.rating === null);
};

/** Rating the move-in side of an apartment entered by hand, one item at a time, on the same screen as the walk. */
export default function MoveIn({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  const { item: itemId } = useWhere();
  const item = inspection && (inspection.items.find((i) => i.id === currentId(itemId)) ?? nextUnrated(inspection));
  // Finished, from a file, or the move-out has started: the record page shows it, and says why it can't change.
  const leave = inspection !== null && (!item || !canEditMoveIn(inspection));
  useEffect(() => { if (leave) go(recordPath(id), { replace: true }); }, [leave, id]);
  if (!inspection) return error ? <LostScreen why={error} /> : <WaitScreen />;
  return leave ? <WaitScreen /> : <RateItem inspection={inspection} item={item!} screenKey={itemId || item!.id} />;
}

function RateItem({ inspection, item, screenKey }: { inspection: Inspection; item: Item; screenKey: string }) {
  const { id } = inspection;
  const { rating, note, photos: shots } = item.moveIn;
  const [open, setOpen] = useState<"" | "more" | "name" | "remove">("");
  useEffect(() => setOpen(""), [screenKey]);
  const settled = useSettled(screenKey);
  const photos = usePhotos(id, item, "moveIn");
  const all = inOrder(inspection), at = all.indexOf(item), done = ratedAtMoveIn(inspection);
  const next = nextUnrated(inspection, item);
  const rooms = [...new Set(all.map((i) => i.room))].map((name) => {
    const own = all.filter((i) => i.room === name), rated = own.filter((i) => i.moveIn.rating !== null).length;
    return { name, lit: rated === own.length, done: rated, total: own.length };
  });
  const lit = Boolean(rooms.find((r) => r.name === item.room)?.lit);
  const onward = next ? moveInPath(id, next.id) : recordPath(id);

  const rate = (r: Rating) => {
    if (!settled()) return;
    navigator.vibrate?.(8);
    enter.moveIn(id, item.id, { rating: r });
  };

  return (
    <WalkScreen
      id={id} className="w-item" title={item.room} back={{ name: "Back to the move-in record", to: recordPath(id) }}
      right={<RoundButton name="Menu" icon="more" onPress={() => setOpen("more")} />}
      side={
        <div className="rec-side">
          <div className="rec-map"><FloorMap rooms={rooms} drawn={drawnOf(inspection)} current={item.room} onRoom={(name) => go(moveInPath(id, all.find((i) => i.room === name)!.id), { replace: true })} /></div>
          <div><p className="w-unit">{STEPS.record}</p><p className="g-dim">{done} of {all.length} rated</p><Bar done={done} total={all.length} /></div>
        </div>
      }
      light={shots[0] ? photoUrl(shots[0]) : lightOf(item.room, lit)}
      dock={<Dock>
        <GoButton quiet first="camera" icon={null} onPress={photos.shoot}>Take photo</GoButton>
        <GoButton icon={next ? "forward" : "check"} onPress={() => void moveOn(onward, { replace: true })}>{rating === null ? "Skip for now" : next ? "Next" : "Done"}</GoButton>
      </Dock>}
    >
      <div key={screenKey} className="g-stage w-pics w-slide">
        <PhotoPair item={{ ...item, moveOut: { ...item.moveOut, photos: [] } }} alone onRemove={async (_, photo) => void enter.removePhoto(id, item.id, photo.id)}>
          <div className="w-hero" data-lit={lit || undefined}><RoomArt name={item.room} lit={lit} big /></div>
        </PhotoPair>
      </div>
      <Panel
        live title={<span key={screenKey} className="w-slide">{item.name}</span>}
        line={<><p>{rating === null ? "How was it at move-in?" : "Saved. You can still change it."} {done} of {all.length} rated.</p>{rating === 1 && <p role="alert" className="w-alarm">Unsafe. Get this fixed today.</p>}</>}
      >
        <RatingBar value={rating} onPick={rate} name={`Move-in rating for ${item.name}`} />
        <div className="w-also"><button type="button" className="w-cant w-pick" onClick={photos.choose}><span>Choose from phone</span></button></div>
        <TextBox key={screenKey} id="note" bare label="Add a note" placeholder="Add a note" value={note} onChange={(words) => enter.moveIn(id, item.id, { note: words })} />
      </Panel>
      {photos.parts}
      {open === "more" && (
        <Sheet title={item.name} onClose={() => setOpen((now) => (now === "more" ? "" : now))}>
          {(shut) => (
            <div className="g-rows">
              <SheetRow icon="pencil" onPress={() => setOpen("name")}>Change the name or age</SheetRow>
              {rating !== null && <SheetRow icon="undo" onPress={() => { enter.moveIn(id, item.id, { rating: null }); shut(); }}>Clear the rating</SheetRow>}
              {all[at - 1] && <SheetRow icon="back" to={moveInPath(id, all[at - 1]!.id)}>{`${all[at - 1]!.name}, ${all[at - 1]!.room}`}</SheetRow>}
              {all[at + 1] && <SheetRow icon="forward" to={moveInPath(id, all[at + 1]!.id)}>{`${all[at + 1]!.name}, ${all[at + 1]!.room}`}</SheetRow>}
              <SheetRow icon="record" to={recordPath(id)}>See every item</SheetRow>
              {all.length > 1 && <SheetRow icon="trash" onPress={() => setOpen("remove")}>Remove this item</SheetRow>}
            </div>
          )}
        </Sheet>
      )}
      {open === "name" && <NameSheet id={id} item={item} onClose={() => setOpen("")} />}
      {open === "remove" && <RemoveSheet id={id} item={item} to={onward} onClose={() => setOpen("")} />}
    </WalkScreen>
  );
}

function NameSheet({ id, item, onClose }: { id: string; item: Item; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [age, setAge] = useState(item.ageAtMoveIn);
  return (
    <Sheet title="Name and age" onClose={onClose}>
      {(close) => (
        <form className="rec-new" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; enter.moveIn(id, item.id, { name: name.trim(), ageAtMoveIn: age.trim() }); close(); }}>
          <Field label="What to check" maxLength={120} autoComplete="off" value={name} wrong={name.trim() ? "" : "Type a name."} onChange={(e) => setName(e.target.value)} />
          <Field label="Age at move-in" hint="Such as 3 years. Leave it empty if you don’t know." maxLength={80} autoComplete="off" value={age} onChange={(e) => setAge(e.target.value)} />
          <GoButton submit icon={null} disabled={!name.trim()}>Save</GoButton>
        </form>
      )}
    </Sheet>
  );
}

function RemoveSheet({ id, item, to, onClose }: { id: string; item: Item; to: string; onClose: () => void }) {
  const { act, busy, problem } = useAct();
  return (
    <Sheet title={`Remove ${item.name}?`} onClose={onClose}>
      {(close) => (
        <div className="home-ask">
          <p>Its rating, note and photos will be gone for good.</p>
          <Problem>{problem}</Problem>
          <GoButton icon={null} onPress={close}>Keep it</GoButton>
          <GoButton quiet icon={null} first="trash" busy={busy} onPress={() => void act(() => actions.removeItem(id, item.id)).then((ok) => { if (ok) { tell(`${item.name} removed`, { show: true }); go(to, { replace: true }); } })}>Remove</GoButton>
        </div>
      )}
    </Sheet>
  );
}
