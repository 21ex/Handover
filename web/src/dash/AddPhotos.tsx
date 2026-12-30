import { useEffect, useRef, useState } from "react";
import { plural } from "../../../shared/compare.ts";
import type { Inspection, Item, When } from "../../../shared/types.ts";
import { plainError } from "../desk/format.ts";
import { Problem } from "../desk/Page.tsx";
import { Bar, Glyph, GoButton, useDesk } from "../kit/index.tsx";
import { roomsOf } from "../pages/Home.tsx";
import { askBeforeLeaving } from "../router.ts";
import { actions, shrinkPhoto } from "../store.ts";
import { sortPhotos, type Placed } from "./data.ts";

/** A photo nobody has placed yet. The side and item are only filled in when its own file name said them. */
interface Loose { key: number; file: File; url: string; itemId: string; when: When | ""; problem: string }
let lastKey = 0;
const looseOf = (file: File, more: Partial<Loose> = {}): Loose => ({ key: ++lastKey, file, url: URL.createObjectURL(file), itemId: "", when: "", problem: "", ...more });

const SIDES: { when: When; name: string }[] = [{ when: "moveIn", name: "Move-in" }, { when: "moveOut", name: "Move-out" }];
const sideName = (when: When | "") => SIDES.find((s) => s.when === when)?.name ?? "";

/** Many photos at once. The file name says where each one goes. For the rest a person answers "Which item is this?", one picture at a time. */
export function AddPhotos({ inspection }: { inspection: Inspection }) {
  const { id } = inspection;
  const desk = useDesk();
  const input = useRef<HTMLInputElement>(null);
  const [tray, setTray] = useState<Loose[]>([]);
  const [over, setOver] = useState(false);
  const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);
  const [said, setSaid] = useState("");
  const [failed, setFailed] = useState<{ name: string; why: string }[]>([]);
  /** The side and room of the last photo, so the next one from the same place only needs its item. */
  const [last, setLast] = useState<{ when: When | ""; room: string }>({ when: "", room: "" });
  const line = useRef(Promise.resolve()); // a second batch waits for the first
  // Shrinking also reads what the file says about how it was made, before that record is gone.
  const save = async ({ file, itemId, when }: Placed) => actions.addPhoto(id, itemId, when, await shrinkPhoto(file));

  const take = (files: File[]) => {
    if (!files.length) return;
    const { placed, loose, other } = sortPhotos(files, inspection.items);
    setTray((now) => [...now, ...loose.map((f) => looseOf(f))]);
    setSaid("");
    setFailed(other.map((f) => ({ name: f.name, why: "This isn’t a picture, so it was left out." })));
    if (!placed.length) return;
    line.current = line.current.then(async () => {
      let done = 0;
      setSaving({ done, total: placed.length });
      for (const one of placed) {
        // One that fails never stops the rest. It goes to the tray, where its name has already said the item and side.
        try { await save(one); setSaving({ done: ++done, total: placed.length }); } catch (e) {
          const why = plainError(e);
          setFailed((now) => [...now, { name: one.file.name, why }]);
          setTray((now) => [...now, looseOf(one.file, { itemId: one.itemId, when: one.when, problem: why })]);
        }
      }
      setSaving(null);
      setSaid(`${done} of ${placed.length} saved.`);
    });
  };

  // The whole page takes a drop, so one that lands beside the box isn't lost. An item's own photos handle theirs first.
  const latest = useRef(take);
  latest.current = take;
  useEffect(() => {
    const holdsFile = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const onOver = (e: DragEvent) => {
      if (!holdsFile(e)) return;
      setOver(!e.defaultPrevented);
      e.preventDefault();
    };
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const onDrop = (e: DragEvent) => {
      setOver(false);
      if (!holdsFile(e) || e.defaultPrevented) return;
      e.preventDefault();
      latest.current([...e.dataTransfer!.files]);
    };
    addEventListener("dragover", onOver);
    addEventListener("dragleave", onLeave);
    addEventListener("drop", onDrop);
    return () => { removeEventListener("dragover", onOver); removeEventListener("dragleave", onLeave); removeEventListener("drop", onDrop); };
  }, []);

  const trayNow = useRef(tray);
  trayNow.current = tray;
  useEffect(() => () => trayNow.current.forEach((l) => URL.revokeObjectURL(l.url)), []);

  const unsaved = tray.length + (saving ? saving.total - saving.done : 0);
  useEffect(() => (unsaved ? askBeforeLeaving(`${unsaved} ${plural(unsaved, "photo")} ${unsaved === 1 ? "isn’t" : "aren’t"} saved yet. Leave anyway and lose ${unsaved === 1 ? "it" : "them"}?`) : undefined), [unsaved]);

  const remove = (l: Loose) => { URL.revokeObjectURL(l.url); setTray((now) => now.filter((x) => x.key !== l.key)); };
  const skip = () => setTray(([first, ...rest]) => (first ? [...rest, first] : rest));
  const place = async (l: Loose, item: Item, when: When) => {
    await save({ file: l.file, itemId: item.id, when });
    setLast({ when, room: item.room });
    setFailed((now) => now.filter((f) => f.name !== l.file.name));
    setSaid(`Saved: ${item.name}, ${item.room}, ${sideName(when).toLowerCase()}.`);
    remove(l);
  };

  return (
    <>
      <section className="d-drop" data-over={over || undefined} aria-label="Add photos">
        <button type="button" className="d-btn main" onClick={() => input.current?.click()}><Glyph name="plus" />Add photos</button>
        <p>{over ? <b>Let go to add them</b>
          : desk ? <>Or drop them here, as many as you like. Names like <b>item-16-move-in.jpg</b> go straight to their item. We’ll ask about the rest.</>
          : "Choose as many as you like. We’ll ask which item each one shows."}</p>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <div className="d-drop-said" role="status">{saving ? <><p>Saving. {saving.done} of {saving.total} saved</p><Bar done={saving.done} total={saving.total} /></> : said && <p>{said}</p>}</div>
        {failed.length > 0 && <div className="d-drop-failed" role="alert"><p><b>{failed.length} {failed.length === 1 ? "wasn’t" : "weren’t"} saved:</b></p><ul>{failed.map((f, n) => <li key={n}><b>{f.name}</b> {f.why}</li>)}</ul></div>}
      </section>
      {tray[0] && <Which key={tray[0].key} photo={tray[0]} left={tray.length} last={last} inspection={inspection} onSave={place} onSkip={tray.length > 1 ? skip : undefined} onRemove={remove} />}
    </>
  );
}

/** One large picture and one question at a time: the side, the room, the item. Nothing is saved until a person says so. */
function Which({ photo, left, last, inspection, onSave, onSkip, onRemove }: {
  photo: Loose; left: number; last: { when: When | ""; room: string }; inspection: Inspection;
  onSave: (photo: Loose, item: Item, when: When) => Promise<void>; onSkip?: () => void; onRemove: (photo: Loose) => void;
}) {
  const known = inspection.items.find((i) => i.id === photo.itemId);
  const [when, setWhen] = useState<When | "">(photo.when || last.when);
  const [room, setRoom] = useState(known?.room ?? last.room);
  const [itemId, setItemId] = useState(photo.itemId);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(photo.problem);
  const [unseen, setUnseen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const item = inspection.items.find((i) => i.id === itemId);
  // The picture and its question are what is on the screen, also for the next picture.
  useEffect(() => { void box.current?.scrollIntoView({ block: "start" }); }, []);

  const save = async () => {
    if (!item || !when || busy) return;
    setBusy(true);
    setProblem("");
    try { await onSave(photo, item, when); } catch (e) { setProblem(plainError(e)); setBusy(false); }
  };
  const [ask, answers] = !when ? ["Was it taken at move-in or move-out?", SIDES.map((s) => ({ key: s.when, name: s.name, pick: () => setWhen(s.when) }))]
    : !room ? ["Which room?", roomsOf(inspection).map((r) => ({ key: r.name, name: r.name, pick: () => setRoom(r.name) }))]
    : !item ? [`Which item in ${room}?`, inspection.items.filter((i) => i.room === room).sort((a, b) => a.number - b.number).map((i) => ({ key: i.id, name: i.name, pick: () => setItemId(i.id) }))]
    : ["Is this right?", []] as const;
  const again = (clear: () => void) => () => { setItemId(""); clear(); };

  return (
    <section ref={box} className="d-card d-which" aria-labelledby="which">
      <header><div><h2 id="which">Which item is this?</h2><p>{left} {plural(left, "photo")} left to place. Not saved yet.</p></div></header>
      <div className="d-which-pic">{unseen ? <p>This picture can’t be shown. Press Remove, then choose another.</p> : <img src={photo.url} alt={photo.file.name} onError={() => setUnseen(true)} />}<small>{photo.file.name}</small></div>
      <div className="d-which-ask">
        {(when || room) && (
          <ul className="d-which-so" aria-label="Your answers">
            {when && <li><span>{sideName(when)}</span><button type="button" className="d-text" disabled={busy} onClick={again(() => setWhen(""))}>Change<span className="sr-only"> move-in or move-out</span></button></li>}
            {when && room && <li><span>{room}</span><button type="button" className="d-text" disabled={busy} onClick={again(() => setRoom(""))}>Change<span className="sr-only"> the room</span></button></li>}
            {when && item && <li><span>{item.name}</span><button type="button" className="d-text" disabled={busy} onClick={again(() => {})}>Change<span className="sr-only"> the item</span></button></li>}
          </ul>
        )}
        <h3 aria-live="polite">{ask}</h3>
        {answers.length > 0 && <div className="d-which-answers" role="group" aria-label={ask}>{answers.map((a) => <button key={a.key} type="button" onClick={a.pick}>{a.name}</button>)}</div>}
        {item && when && <GoButton icon="check" busy={busy} onPress={() => void save()}>{busy ? "Saving" : "Yes, save photo"}</GoButton>}
        <Problem>{problem}</Problem>
        <div className="d-which-else">
          {onSkip && <button type="button" className="d-btn" disabled={busy} onClick={onSkip}><Glyph name="forward" />Skip for now</button>}
          <button type="button" className="d-btn" disabled={busy} onClick={() => onRemove(photo)}><Glyph name="trash" />Remove</button>
        </div>
      </div>
    </section>
  );
}
