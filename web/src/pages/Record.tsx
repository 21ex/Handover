import { useEffect, useRef, useState, type FormEvent } from "react";
import { BY_HAND, canEditMoveIn, ratedAtMoveIn } from "../../../shared/byhand.ts";
import { plural, summarize } from "../../../shared/compare.ts";
import type { Health, Inspection, Item, Rating } from "../../../shared/types.ts";
import { lightOfAll, RoomArt } from "../art/index.tsx";
import { drawnOf } from "../floor/layout.ts";
import { FloorMap } from "../floor/FloorMap.tsx";
import { DetailsSheet, Field } from "../desk/Details.tsx";
import { ageText, day, ratingText } from "../desk/format.ts";
import { LostScreen, Problem, useAct, useHealth } from "../desk/Page.tsx";
import { PhotoViewer, TakeOrChoose } from "../desk/Photos.tsx";
import { Dock, Glyph, GoButton, MenuSheet, RatingBar, RatingDot, RoundButton, Screen, Sheet, SheetRow, tell, TopBar, WaitScreen } from "../kit/index.tsx";
import { countPhotos } from "../dash/data.ts";
import { go } from "../router.ts";
import { nextStep, STEPS } from "../steps.tsx";
import { actions, photoUrl, useInspection } from "../store.ts";
import { nameOf, PhoneAddress, phoneAddress, roomsOf } from "./Home.tsx";
import { inOrder, moveInPath, nextUnrated } from "./MoveIn.tsx";

export default function Record({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  const health = useHealth();
  if (inspection) return <MoveInRecord inspection={inspection} stale={error} health={health} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

type Open = { what: "menu" } | { what: "details" } | { what: "about" } | { what: "add"; room: string } | { what: "item"; id: string } | null;
const show = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });

/** The way on, the same as on the apartment's own screen. */
function wayOn(inspection: Inspection): { words: string; to: string } {
  const step = nextStep(inspection);
  if (step.key === "record") return { words: ratedAtMoveIn(inspection) ? "Carry on rating" : "Rate the items", to: moveInPath(inspection.id, (nextUnrated(inspection) ?? inOrder(inspection)[0]!).id) };
  return { words: step.name, to: step.to };
}

function MoveInRecord({ inspection, stale, health }: { inspection: Inspection; stale: string; health: Health | null }) {
  const [open, setOpen] = useState<Open>(() => (location.search === "?edit=details" && !inspection.finishedAt ? { what: "details" } : null));
  const typing = canEditMoveIn(inspection);
  const [added, setAdded] = useState("");
  const rooms = roomsOf(inspection);
  const unrated = inspection.items.filter((i) => i.moveIn.rating === null);
  const next = wayOn(inspection);
  const photos = countPhotos(inspection.items);
  const item = open?.what === "item" && inspection.items.find((i) => i.id === open.id);
  const close = () => setOpen(null);
  const facts = `${inspection.items.length} ${plural(inspection.items.length, "item")} in ${rooms.length} ${plural(rooms.length, "room")}`;
  const onward = <GoButton to={next.to}>{next.words}</GoButton>;
  const address = phoneAddress(health);

  return (
    <Screen
      className="rec" title={`${STEPS.record} · ${nameOf(inspection)}`}
      top={<TopBar left={<RoundButton name="Back to the apartment" icon="back" to={`/i/${inspection.id}/walk`} />} title={nameOf(inspection)} right={<RoundButton name="Menu" icon="more" onPress={() => setOpen({ what: "menu" })} />} />}
      dock={<Dock>{onward}</Dock>} light={lightOfAll(rooms)}
      sideName="Rooms"
      side={
        <div className="rec-side">
          <div className="rec-map"><FloorMap rooms={rooms} drawn={drawnOf(inspection)} onRoom={(room) => show(`room-${rooms.findIndex((r) => r.name === room)}`)} /></div>
          {address && summarize(inspection.items).entered === 0 && <PhoneAddress address={`${address}/i/${inspection.id}/walk`} />}
        </div>
      }
    >
      <header className="g-head">
        <h1>{STEPS.record}</h1>
        <p>{typing ? "Press an item to rate it, add a note or a photo." : "Look it over. Add anything that is missing."}</p>
        <p>{facts}{inspection.byHand && `, ${ratedAtMoveIn(inspection)} rated`}</p>
        {inspection.byHand && !inspection.finishedAt && <p className="g-note">{typing ? "You can change this until the first move-out rating is saved." : "The move-out has started, so these ratings can’t be changed any more."}</p>}
      </header>
      {stale && <p className="rec-line" role="status"><Glyph name="info" />{stale} What you see here may be out of date.</p>}
      {(!inspection.finishedAt || photos > 0) && <div className="rec-many g-glass flat"><SheetRow icon="picture" to={`/i/${inspection.id}/photos`} state={photos ? `${photos} ${plural(photos, "photo")}` : "Many at once"}>{inspection.finishedAt ? "Photos" : "Add photos"}</SheetRow></div>}
      {rooms.map((r, n) => (
        <section key={r.name} className="rec-room g-group" id={`room-${n}`} aria-label={r.name}>
          <header>
            <span className="rec-art"><RoomArt name={r.name} lit /></span>
            <h2>{r.name}</h2>
            <button type="button" className="g-round rec-add" aria-label={`Add an item to ${r.name}`} aria-haspopup="dialog" onClick={() => setOpen({ what: "add", room: r.name })}><Glyph name="plus" /><span>Add item</span></button>
          </header>
          <ul>{inspection.items.filter((i) => i.room === r.name).sort((a, b) => a.number - b.number).map((i) => <Row key={i.id} item={i} fresh={i.id === added} onOpen={() => (typing ? go(moveInPath(inspection.id, i.id)) : setOpen({ what: "item", id: i.id }))} />)}</ul>
        </section>
      ))}
      {typing && <button type="button" className="g-go g-glass flat rec-room-add" aria-haspopup="dialog" onClick={() => setOpen({ what: "add", room: "" })}><Glyph name="plus" /><span>Add another room</span></button>}
      {open?.what === "details" && <DetailsSheet inspection={inspection} onClose={() => { close(); if (location.search) go(`/i/${inspection.id}/record`, { replace: true, keepScroll: true }); }} />}
      {open?.what === "menu" && <MenuSheet inspection={inspection} current="record" onEdit={() => setOpen({ what: "details" })} onClose={() => setOpen((now) => (now?.what === "menu" ? null : now))}><SheetRow icon="info" onPress={() => setOpen({ what: "about" })}>{inspection.byHand ? "About this record" : "About this file"}</SheetRow></MenuSheet>}
      {open?.what === "about" && <About inspection={inspection} unrated={unrated} onClose={close} />}
      {open?.what === "add" && <AddItem room={open.room} inspection={inspection} onClose={close} onAdded={setAdded} />}
      {item && <ItemSheet item={item} inspection={inspection} onClose={close} />}
    </Screen>
  );
}

function Row({ item, fresh, onOpen }: { item: Item; fresh: boolean; onOpen: () => void }) {
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (fresh) row.current?.scrollIntoView({ block: "center" }); }, [fresh]);
  const { rating, photos } = item.moveIn;
  return (
    <li ref={row} id={`item-${item.id}`} data-fresh={fresh || undefined}>
      <button type="button" className="g-row rec-row" aria-haspopup="dialog" onClick={onOpen}>
        <span>
          <b>{item.name}</b>
          {rating === null && <small>Not rated</small>}
        </span>
        {photos[0] && <i className="rec-thumb"><img src={photoUrl(photos[0])} alt="" loading="lazy" />{photos.length > 1 && <b>{photos.length}</b>}</i>}
        <RatingDot rating={rating} />
      </button>
    </li>
  );
}

/** Everything written down about one item at move-in, and the place to add a photo. */
function ItemSheet({ item, inspection, onClose }: { item: Item; inspection: Inspection; onClose: () => void }) {
  const [photo, setPhoto] = useState<number | null>(null);
  const { photos, rating, note } = item.moveIn;
  const done = Boolean(inspection.finishedAt);
  const about = [item.room, ageText(item.ageAtMoveIn)].filter(Boolean).join(" · ");
  return (
    <Sheet
      title={item.name} onClose={onClose}
      actions={done
        ? <Locked id={inspection.id}>Reopen the report to add a photo</Locked>
        : <div className="rec-put"><p className="rec-ask">Add a move-in photo</p><TakeOrChoose inspectionId={inspection.id} item={item} when="moveIn" /></div>}
    >
      <p className="g-dim">{about}</p>
      <p className="rec-rate"><RatingDot rating={rating} /><b>{rating === null ? "Not rated at move-in" : ratingText(rating).slice(2)}</b></p>
      {note && <p className="rec-note">{note}</p>}
      {item.addedLater && <p className="rec-line"><Glyph name="pencil" />{inspection.byHand ? "Added after the move-in record" : "Added by hand, not in the move-in file"}</p>}
      {photos.length > 0 && (
        <div className="rec-photos" data-count={Math.min(2, photos.length)}>
          {photos.map((p, n) => <button key={p.id} type="button" className="g-photo" aria-label={`Open move-in photo ${n + 1} of ${item.name}`} onClick={() => setPhoto(n)}><img src={photoUrl(p)} alt="" width={p.width} height={p.height} /></button>)}
        </div>
      )}
      {photo !== null && (
        <PhotoViewer item={item} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: "moveIn", index: photo }} onClose={() => setPhoto(null)}
          onRemove={done ? undefined : (_, p) => actions.removePhoto(inspection.id, item.id, p.id)} />
      )}
    </Sheet>
  );
}

/** A finished report is a record: the server refuses changes until it is reopened. */
export const Locked = ({ id, children }: { id: string; children: string }) => (
  <div className="rec-locked"><SheetRow icon="lock" to={`/i/${id}/report`}>{children}</SheetRow></div>
);

function About({ inspection, unrated, onClose }: { inspection: Inspection; unrated: Item[]; onClose: () => void }) {
  const notes = [...inspection.importNotes, ...(inspection.recordOnlyNotes ?? [])];
  return (
    <Sheet title={inspection.byHand ? "About this record" : "About this file"} onClose={onClose}>
      <dl className="rec-file">
        {inspection.byHand ? <div><dt>Record</dt><dd>{BY_HAND}</dd></div> : <div><dt>File</dt><dd>{inspection.sourceFile}</dd></div>}
        {inspection.building && <div><dt>Building</dt><dd>{inspection.building}</dd></div>}
        {inspection.moveInDate && <div><dt>Moved in</dt><dd>{day(inspection.moveInDate)}</dd></div>}
        {inspection.moveOutDate && <div><dt>Moved out</dt><dd>{day(inspection.moveOutDate)}</dd></div>}
      </dl>
      <ul className="rec-notes">
        {unrated.length > 0 && <li>{unrated.map((i) => `${i.name} (${i.room})`).join(", ")} {unrated.length === 1 ? "has" : "have"} no move-in rating, so {unrated.length === 1 ? "it" : "they"} can’t be compared later.</li>}
        {notes.map((n, k) => <li key={k}>{n}</li>)}
      </ul>
    </Sheet>
  );
}

function AddItem({ room: known, inspection, onClose, onAdded }: { room: string; inspection: Inspection; onClose: () => void; onAdded: (itemId: string) => void }) {
  const [named, setNamed] = useState("");
  const room = known || named.trim().replace(/\s+/g, " ");
  const [entry, setEntry] = useState({ name: "", ageAtMoveIn: "", rating: null as Rating | null, note: "" });
  const { act, busy, problem } = useAct();
  const set = (part: Partial<typeof entry>) => setEntry({ ...entry, ...part });
  const name = entry.name.trim();
  const save = (close: () => void) => (e: FormEvent) => {
    e.preventDefault();
    if (!name || !room || busy) return;
    const had = new Set(inspection.items.map((i) => i.id));
    void act(async () => {
      const saved = await actions.addItem(inspection.id, { room, name, ageAtMoveIn: entry.ageAtMoveIn.trim(), rating: entry.rating, note: entry.note.trim() });
      onAdded(saved.items.find((i) => !had.has(i.id))?.id ?? "");
    }).then((ok) => {
      if (!ok) return;
      tell(`${name} added to ${room}`, { show: true });
      close();
    });
  };
  return (
    <Sheet title={known ? `New in ${known}` : "Another room"} onClose={onClose}>
      {(close) => (
        <form className="rec-new" onSubmit={save(close)}>
          {!known && <Field label="Room" hint="Such as Den, or Bedroom 2" required autoFocus maxLength={80} autoComplete="off" value={named} onChange={(e) => setNamed(e.target.value)} />}
          <Field label={known ? "What to check" : "The first thing to check in it"} required autoFocus={Boolean(known)} maxLength={80} value={entry.name} onChange={(e) => set({ name: e.target.value })} />
          <div>
            <p className="rec-ask">Move-in rating, if you know it</p>
            <RatingBar name="Move-in rating" value={entry.rating} onPick={(r) => set({ rating: r === entry.rating ? null : r })} />
          </div>
          <Field label="Move-in note" maxLength={300} value={entry.note} onChange={(e) => set({ note: e.target.value })} />
          <Field label="Age at move-in" maxLength={60} value={entry.ageAtMoveIn} onChange={(e) => set({ ageAtMoveIn: e.target.value })} />
          {inspection.finishedAt && <p className="rec-line"><Glyph name="lock" />This reopens the finished report</p>}
          <Problem>{problem}</Problem>
          <GoButton submit icon={null} busy={busy} disabled={!name || !room}>{room ? `Add to ${room}` : "Add the room"}</GoButton>
        </form>
      )}
    </Sheet>
  );
}
