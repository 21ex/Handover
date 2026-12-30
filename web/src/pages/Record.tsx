import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { plural, summarize } from "../../../shared/compare.ts";
import type { Health, Inspection, Item, Rating } from "../../../shared/types.ts";
import { Building, RoomArt } from "../art/index.tsx";
import { ageText, day, ratingText } from "../desk/format.ts";
import { LostScreen, Problem, useAct, useHealth } from "../desk/Page.tsx";
import { AddPhoto, PhotoViewer } from "../desk/Photos.tsx";
import { Dock, Glass, Glyph, GoldButton, MenuSheet, RatingBar, RatingDot, RoundButton, Screen, Sheet, SheetRow, tell, TopBar, WaitScreen } from "../kit/index.tsx";
import { actions, photoUrl, useInspection } from "../store.ts";
import { nameOf, PhoneAddress, phoneAddress, roomsOf } from "./Home.tsx";

export default function Record({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  const health = useHealth();
  if (inspection) return <MoveInRecord inspection={inspection} stale={error} health={health} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

type Open = { what: "menu" } | { what: "about" } | { what: "add"; room: string } | { what: "item"; id: string } | null;
const show = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });

/** The way on, the same as on the apartment's own screen. */
function wayOn(inspection: Inspection): { words: string; to: string } {
  const s = summarize(inspection.items);
  const at = `/i/${inspection.id}`;
  if (s.entered === 0) return { words: "Start the walk", to: `${at}/walk` };
  if (s.entered < s.total) return { words: "Carry on with the walk", to: `${at}/walk` };
  return s.decided < s.toDecide ? { words: "See what changed", to: `${at}/review` } : { words: "Open the report", to: `${at}/report` };
}

function MoveInRecord({ inspection, stale, health }: { inspection: Inspection; stale: string; health: Health | null }) {
  const [open, setOpen] = useState<Open>(null);
  const [added, setAdded] = useState("");
  const rooms = roomsOf(inspection);
  const unrated = inspection.items.filter((i) => i.moveIn.rating === null);
  const next = wayOn(inspection);
  const item = open?.what === "item" && inspection.items.find((i) => i.id === open.id);
  const close = () => setOpen(null);
  const facts = `${inspection.items.length} ${plural(inspection.items.length, "item")} in ${rooms.length} ${plural(rooms.length, "room")}`;
  const gold = <GoldButton to={next.to}>{next.words}</GoldButton>;
  const address = phoneAddress(health);

  return (
    <Screen
      className="rec" title={`Move-in · ${nameOf(inspection)}`}
      top={<TopBar left={<RoundButton name="Back to the apartment" icon="back" to={`/i/${inspection.id}/walk`} />} right={<RoundButton name="More" icon="more" onPress={() => setOpen({ what: "menu" })} />} />}
      dock={<Dock>{gold}</Dock>}
      sideName="Rooms"
      side={
        <div className="rec-side">
          <Building rooms={rooms} onOpen={(room) => show(`room-${rooms.findIndex((r) => r.name === room)}`)} />
          {address && summarize(inspection.items).entered === 0 && <PhoneAddress address={`${address}/i/${inspection.id}/walk`} />}
        </div>
      }
    >
      <header className="rec-head">
        <p className="g-dim">What was here at move-in</p>
        <h1 data-hero>{nameOf(inspection)}</h1>
        <div className="rec-facts">
          <p>{facts}</p>
          <button type="button" className="rec-about" aria-haspopup="dialog" onClick={() => setOpen({ what: "about" })}><Glyph name="info" />About this file</button>
        </div>
      </header>
      {stale && <p className="rec-line" role="status"><Glyph name="info" />{stale} What you see here may be out of date.</p>}
      {unrated.length > 0 && (
        <button type="button" className="rec-gap g-glass flat" onClick={() => show(`item-${unrated[0]!.id}`)}>
          <RatingDot rating={null} />
          <span>{unrated.length <= 2 ? `${unrated.map((i) => `${i.name} (${i.room})`).join(" and ")} ${unrated.length === 1 ? "has" : "have"} no ` : `${unrated.length} items have no `}<span className="rec-keep">move-in rating</span></span>
          <Glyph name="down" />
        </button>
      )}
      {rooms.map((r, n) => (
        <section key={r.name} className="rec-room" id={`room-${n}`} aria-label={r.name}>
          <header>
            <div className="rec-art"><RoomArt name={r.name} lit={r.lit} /></div>
            <h2>{r.name}</h2>
          </header>
          <Glass flat>
            <ul>{inspection.items.filter((i) => i.room === r.name).sort((a, b) => a.number - b.number).map((i) => <Row key={i.id} item={i} fresh={i.id === added} onOpen={() => setOpen({ what: "item", id: i.id })} />)}</ul>
            <button type="button" className="rec-add" aria-label={`Add an item to ${r.name}`} aria-haspopup="dialog" onClick={() => setOpen({ what: "add", room: r.name })}><Glyph name="plus" />Add an item</button>
          </Glass>
        </section>
      ))}
      {open?.what === "menu" && <MenuSheet inspection={inspection} current="record" onClose={close} />}
      {open?.what === "about" && <About inspection={inspection} unrated={unrated} onClose={close} />}
      {open?.what === "add" && <AddItem room={open.room} inspection={inspection} onClose={close} onAdded={setAdded} />}
      {item && <ItemSheet item={item} inspection={inspection} onClose={close} />}
    </Screen>
  );
}

function Row({ item, fresh, onOpen }: { item: Item; fresh: boolean; onOpen: () => void }) {
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (fresh) row.current?.scrollIntoView({ block: "center" }); }, [fresh]);
  const { rating, note, photos } = item.moveIn;
  return (
    <li ref={row} id={`item-${item.id}`} data-fresh={fresh || undefined}>
      <button type="button" className="g-row rec-row" aria-haspopup="dialog" onClick={onOpen}>
        <span>
          <b>{item.name}</b>
          {rating === null && <em>Not rated at move-in</em>}
          {note && <small>{note}</small>}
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
        : <AddPhoto inspectionId={inspection.id} item={item} when="moveIn" className="g-go g-glass flat"><Glyph name="camera" />Add a move-in photo</AddPhoto>}
    >
      <p className="g-dim">{about}</p>
      <p className="rec-rate"><RatingDot rating={rating} /><b>{rating === null ? "Not rated at move-in" : ratingText(rating).slice(2)}</b></p>
      {note && <p className="rec-note">{note}</p>}
      {item.addedLater && <p className="rec-line"><Glyph name="pencil" />Added by hand, not in the move-in file</p>}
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
    <Sheet title="About this file" onClose={onClose}>
      <dl className="rec-file">
        <div><dt>File</dt><dd>{inspection.sourceFile}</dd></div>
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

function Field({ label, ...rest }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="rec-field"><label htmlFor={id}>{label}</label><input id={id} {...rest} /></div>;
}

function AddItem({ room, inspection, onClose, onAdded }: { room: string; inspection: Inspection; onClose: () => void; onAdded: (itemId: string) => void }) {
  const [entry, setEntry] = useState({ name: "", ageAtMoveIn: "", rating: null as Rating | null, note: "" });
  const { act, busy, problem } = useAct();
  const set = (part: Partial<typeof entry>) => setEntry({ ...entry, ...part });
  const name = entry.name.trim();
  const save = (close: () => void) => (e: FormEvent) => {
    e.preventDefault();
    if (!name || busy) return;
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
    <Sheet title={`New in ${room}`} onClose={onClose}>
      {(close) => (
        <form className="rec-new" onSubmit={save(close)}>
          <Field label="What to check" required autoFocus maxLength={80} value={entry.name} onChange={(e) => set({ name: e.target.value })} />
          <div>
            <p className="rec-ask">Move-in rating, if you know it</p>
            <RatingBar name="Move-in rating" value={entry.rating} onPick={(r) => set({ rating: r === entry.rating ? null : r })} />
          </div>
          <Field label="Move-in note" maxLength={300} value={entry.note} onChange={(e) => set({ note: e.target.value })} />
          <Field label="Age at move-in" maxLength={60} value={entry.ageAtMoveIn} onChange={(e) => set({ ageAtMoveIn: e.target.value })} />
          {inspection.finishedAt && <p className="rec-line"><Glyph name="lock" />This reopens the finished report</p>}
          <Problem>{problem}</Problem>
          <GoldButton submit icon={null} busy={busy} disabled={!name}>{`Add to ${room}`}</GoldButton>
        </form>
      )}
    </Sheet>
  );
}
