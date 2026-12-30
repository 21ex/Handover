import { useEffect, useRef, useState } from "react";
import { plural } from "../../../shared/compare.ts";
import type { Inspection, When } from "../../../shared/types.ts";
import { plainError } from "../desk/format.ts";
import { Problem } from "../desk/Page.tsx";
import { Glyph } from "../kit/index.tsx";
import { roomsOf } from "../pages/Home.tsx";
import { actions, shrinkPhoto } from "../store.ts";
import { sortPhotos, type Placed } from "./data.ts";

/** A photo nobody has placed yet. `itemId` and `when` stay empty until a person picks them. */
interface Loose { key: number; file: File; url: string; itemId: string; when: When | ""; problem: string; busy: boolean }
let lastKey = 0;
const looseOf = (file: File, more: Partial<Loose> = {}): Loose => ({ key: ++lastKey, file, url: URL.createObjectURL(file), itemId: "", when: "", problem: "", busy: false, ...more });

const SIDES: { when: When; name: string }[] = [{ when: "moveIn", name: "Move-in" }, { when: "moveOut", name: "Move-out" }];

/** Many photos at once. The file name says where each one goes. One that doesn't waits in a tray until a person says so. */
export function AddPhotos({ inspection }: { inspection: Inspection }) {
  const { id } = inspection;
  const input = useRef<HTMLInputElement>(null);
  const [tray, setTray] = useState<Loose[]>([]);
  const [over, setOver] = useState(false);
  const [saving, setSaving] = useState("");
  const [said, setSaid] = useState("");
  const line = useRef(Promise.resolve()); // a second batch waits for the first
  const save = async ({ file, itemId, when }: Placed) => actions.addPhoto(id, itemId, when, await shrinkPhoto(file));

  const take = (files: File[]) => {
    if (!files.length) return;
    const { placed, loose, other } = sortPhotos(files, inspection.items);
    setTray((now) => [...now, ...loose.map((f) => looseOf(f))]);
    setSaid("");
    line.current = line.current.then(async () => {
      let added = 0;
      for (const [n, one] of placed.entries()) {
        setSaving(`Adding ${n + 1} of ${placed.length}`);
        // One that fails never stops the rest. It goes to the tray, where its name has already said the item and side.
        try { await save(one); added++; } catch (e) { setTray((now) => [...now, looseOf(one.file, { itemId: one.itemId, when: one.when, problem: plainError(e) })]); }
      }
      setSaving("");
      setSaid([
        added > 0 && `${added} ${plural(added, "photo")} added.`,
        placed.length > added && `${placed.length - added} couldn’t be added.`,
        loose.length > 0 && `${loose.length} ${loose.length === 1 ? "needs" : "need"} an item and a side.`,
        other.length > 0 && `Not a picture, so left out: ${other.map((f) => f.name).join(", ")}.`,
      ].filter(Boolean).join(" "));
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
  const change = (key: number, more: Partial<Loose>) => setTray((now) => now.map((l) => (l.key === key ? { ...l, ...more } : l)));
  const drop = (l: Loose) => { URL.revokeObjectURL(l.url); setTray((now) => now.filter((x) => x.key !== l.key)); };
  const place = async (l: Loose) => {
    if (!l.itemId || !l.when || l.busy) return;
    change(l.key, { busy: true, problem: "" });
    try {
      await save({ file: l.file, itemId: l.itemId, when: l.when });
      drop(l);
      setSaid(`${l.file.name} added.`);
    } catch (e) {
      change(l.key, { busy: false, problem: plainError(e) });
    }
  };

  return (
    <>
      <section className="d-drop" data-over={over || undefined} aria-label="Add photos">
        <button type="button" className="d-btn main" onClick={() => input.current?.click()}><Glyph name="plus" />Add photos</button>
        <p>{over ? <b>Let go to add them</b> : <>Or drop them here, as many as you like. Names like <b>item-16-move-in.jpg</b> go straight to their item. You place the rest.</>}</p>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <p className="d-drop-said" role="status">{saving || said}</p>
      </section>
      {tray.length > 0 && (
        <section className="d-card d-tray" aria-labelledby="tray">
          <header><div><h2 id="tray">Where do these go?</h2><p>{tray.length} {plural(tray.length, "photo")} not saved yet. Pick the item and the side for each one.</p></div></header>
          <ul>
            {tray.map((l) => (
              <li key={l.key} aria-label={l.file.name}>
                <img src={l.url} alt="" />
                <span className="d-tray-name">{l.file.name}</span>
                <label className="d-select"><span className="sr-only">Item for {l.file.name}</span>
                  <select value={l.itemId} disabled={l.busy} onChange={(e) => change(l.key, { itemId: e.target.value })}>
                    <option value="">Pick the item</option>
                    {roomsOf(inspection).map((r) => (
                      <optgroup key={r.name} label={r.name}>
                        {inspection.items.filter((i) => i.room === r.name).sort((a, b) => a.number - b.number).map((i) => <option key={i.id} value={i.id}>{i.number} {i.name}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <div className="d-seg" role="group" aria-label={`Side for ${l.file.name}`}>
                  {SIDES.map((s) => <button key={s.when} type="button" aria-pressed={l.when === s.when} disabled={l.busy} onClick={() => change(l.key, { when: s.when })}>{s.name}</button>)}
                </div>
                <button type="button" className="d-btn" disabled={!l.itemId || !l.when || l.busy} onClick={() => void place(l)}>{l.busy ? "Saving" : "Add"}</button>
                <button type="button" className="d-icon" aria-label={`Leave out ${l.file.name}`} title="Leave out" disabled={l.busy} onClick={() => drop(l)}><Glyph name="close" />Leave out</button>
                <Problem>{l.problem}</Problem>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
