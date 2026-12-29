import { useState, type FormEvent } from "react";
import { plural, summarize } from "../../../shared/compare.ts";
import { RATINGS, type Health, type Inspection, type Item } from "../../../shared/types.ts";
import { ageText, day, ratingText } from "../desk/format.ts";
import { DeskPage, Problem, useAct, useHealth } from "../desk/Page.tsx";
import { AddPhoto, PhotoViewer, Thumb } from "../desk/Photos.tsx";
import { actions } from "../store.ts";
import { Link } from "../ui.tsx";

export default function Record({ id }: { id: string; room?: string }) {
  const health = useHealth();
  return <DeskPage id={id} current="record" title="Record">{(inspection) => <MoveInRecord inspection={inspection} health={health} />}</DeskPage>;
}

function MoveInRecord({ inspection, health }: { inspection: Inspection; health: Health | null }) {
  const [photo, setPhoto] = useState<{ itemId: string; index: number } | null>(null);
  const rooms = [...new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)])];
  const unrated = inspection.items.filter((i) => i.moveIn.rating === null);
  const viewed = photo && inspection.items.find((i) => i.id === photo.itemId);
  const facts = [
    inspection.moveInDate && `Moved in ${day(inspection.moveInDate)}`,
    inspection.moveOutDate && `Moved out ${day(inspection.moveOutDate)}`,
    `${inspection.items.length} ${plural(inspection.items.length, "item")} in ${rooms.length} ${plural(rooms.length, "room")}`,
  ].filter(Boolean);

  return (
    <>
      <div className="lead">
        <div>
          <h1>{inspection.unit}{inspection.building && <span>, {inspection.building}</span>}</h1>
          <p className="lead-line">{facts.join(" · ")}</p>
        </div>
      </div>
      <div className="record">
        <aside className="record-side">
          <WalkCard inspection={inspection} health={health} />
          {(inspection.importNotes.length > 0 || unrated.length > 0) && (
            <section className="panel" aria-labelledby="import-head">
              <h2 id="import-head">Worth knowing about the file</h2>
              <ul className="plain">
                {inspection.importNotes.map((n, k) => <li key={k}>{n}</li>)}
                {unrated.length > 0 && <li>{unrated.map((i) => `${i.name} (${i.room})`).join(", ")} {unrated.length === 1 ? "has" : "have"} no move-in rating, so {unrated.length === 1 ? "it" : "they"} can’t be compared later.</li>}
              </ul>
              <p className="small muted">From {inspection.sourceFile}</p>
            </section>
          )}
        </aside>
        <div className="rooms">
          {rooms.map((room) => <Room key={room} room={room} inspection={inspection} onPhoto={(itemId, index) => setPhoto({ itemId, index })} />)}
        </div>
      </div>
      {photo && viewed && (
        <PhotoViewer item={viewed} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: "moveIn", index: photo.index }} onClose={() => setPhoto(null)}
          onRemove={(_, p) => actions.removePhoto(inspection.id, viewed.id, p.id)} />
      )}
    </>
  );
}

function WalkCard({ inspection, health }: { inspection: Inspection; health: Health | null }) {
  const [copied, setCopied] = useState(false);
  const s = summarize(inspection.items);
  const address = phoneAddress(health);
  const path = `/i/${inspection.id}/walk`;
  const words = s.entered === 0 ? { title: "Next, walk the apartment", button: "Start the walk" }
    : s.entered < s.total ? { title: `${s.entered} of ${s.total} items walked`, button: "Carry on with the walk" }
    : { title: "Every item has been walked", button: "Go through what changed" };
  return (
    <section className="panel" aria-labelledby="walk-head">
      <h2 id="walk-head">{words.title}</h2>
      <Link to={s.entered > 0 && s.entered === s.total ? `/i/${inspection.id}/review` : path} className="btn primary big">{words.button}</Link>
      {address ? (
        <div className="phone">
          <p className="small muted">To use a phone, open this address on the same Wi-Fi before you set off, and keep the page open. It saves there and sends when you’re back.</p>
          <p className="address">{address}{path}</p>
          {navigator.clipboard && <button type="button" className="btn quiet" onClick={() => navigator.clipboard.writeText(address + path).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy the address"}</button>}
        </div>
      ) : <p className="small muted">To use a phone, connect it to the same Wi-Fi and open the phone address shown in the window where you started this tool.</p>}
    </section>
  );
}

/** The address a phone can reach. "localhost" only works on this computer, so it is never shown. */
function phoneAddress(health: Health | null): string {
  const told = health?.phoneUrl;
  if (told) return told.replace(/\/$/, "");
  return /^(localhost|127\.|\[?::1)/.test(location.hostname) ? "" : location.origin;
}

function Room({ room, inspection, onPhoto }: { room: string; inspection: Inspection; onPhoto: (itemId: string, index: number) => void }) {
  const items = inspection.items.filter((i) => i.room === room).sort((a, b) => a.number - b.number);
  const [adding, setAdding] = useState(false);
  return (
    <section className="room card" aria-label={room}>
      <header><h2>{room}</h2><span className="small muted">{items.length} {plural(items.length, "item")}</span></header>
      <ul>
        {items.map((i) => (
          <li key={i.id} className="row">
            <span className="row-no" aria-label={`Item ${i.number}`}>{i.number}</span>
            <div className="row-name"><b>{i.name}</b><span className="small muted">{[ageText(i.ageAtMoveIn), i.addedLater && "added here, not in the file"].filter(Boolean).join(" · ")}</span></div>
            <span className={`row-rate${i.moveIn.rating === 1 ? " unsafe" : ""}`}>{i.moveIn.rating === null ? <b>Not rated at move-in</b> : ratingText(i.moveIn.rating)}</span>
            <span className="row-note">{i.moveIn.note}</span>
            <RowPhotos item={i} inspectionId={inspection.id} onPhoto={(n) => onPhoto(i.id, n)} />
          </li>
        ))}
      </ul>
      {adding ? <AddItem room={room} inspectionId={inspection.id} onDone={() => setAdding(false)} />
        : <button type="button" className="btn quiet room-add" onClick={() => setAdding(true)} aria-label={`Add an item to ${room}`}>Add an item</button>}
    </section>
  );
}

function RowPhotos({ item, inspectionId, onPhoto }: { item: Item; inspectionId: string; onPhoto: (index: number) => void }) {
  const photos = item.moveIn.photos;
  return (
    <div className="row-photos">
      {photos.map((p, n) => <Thumb key={p.id} photo={p} label={`Open move-in photo ${n + 1} of ${item.name}`} onOpen={() => onPhoto(n)} />)}
      <AddPhoto inspectionId={inspectionId} item={item} when="moveIn">{photos.length > 0 ? "Add" : "Add photo"}</AddPhoto>
    </div>
  );
}

function AddItem({ room, inspectionId, onDone }: { room: string; inspectionId: string; onDone: () => void }) {
  const [entry, setEntry] = useState({ name: "", ageAtMoveIn: "", rating: "", note: "" });
  const { act, busy, problem } = useAct();
  const set = (part: Partial<typeof entry>) => setEntry({ ...entry, ...part });
  const save = (e: FormEvent) => {
    e.preventDefault();
    void act(() => actions.addItem(inspectionId, { room, name: entry.name.trim(), ageAtMoveIn: entry.ageAtMoveIn.trim(), rating: entry.rating ? Number(entry.rating) : null, note: entry.note.trim() })).then((ok) => ok && onDone());
  };
  const key = room.replace(/\W+/g, "-");
  return (
    <form className="add-item" onSubmit={save} aria-label={`New item in ${room}`} onKeyDown={(e) => { if (e.key === "Escape") onDone(); }}>
      <label htmlFor={`${key}-name`}>What to check<input id={`${key}-name`} className="field" required autoFocus maxLength={80} value={entry.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label htmlFor={`${key}-age`}>Age at move-in<input id={`${key}-age`} className="field" maxLength={60} placeholder="Leave empty if unknown" value={entry.ageAtMoveIn} onChange={(e) => set({ ageAtMoveIn: e.target.value })} /></label>
      <label htmlFor={`${key}-rating`}>Move-in rating
        <select id={`${key}-rating`} className="field" value={entry.rating} onChange={(e) => set({ rating: e.target.value })}>
          <option value="">Not rated</option>
          {RATINGS.map((r) => <option key={r.value} value={r.value}>{r.value} {r.word}</option>)}
        </select>
      </label>
      <label htmlFor={`${key}-note`}>Move-in note<input id={`${key}-note`} className="field" maxLength={300} value={entry.note} onChange={(e) => set({ note: e.target.value })} /></label>
      <p className="small muted">Only rate it if you know how it was at move-in. Without a move-in rating it can’t be compared.</p>
      <div>
        <button type="submit" className="btn primary" disabled={busy || !entry.name.trim()}>{busy ? "Adding" : `Add to ${room}`}</button>
        <button type="button" className="btn quiet" onClick={onDone}>Cancel</button>
      </div>
      <Problem>{problem}</Problem>
    </form>
  );
}
