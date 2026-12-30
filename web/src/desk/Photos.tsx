import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Item, Photo, When } from "../../../shared/types.ts";
import { actions, photoUrl as src, shrinkPhoto } from "../store.ts";
import { day } from "./format.ts";
import { Problem, useAct } from "./Page.tsx";

const WHEN: Record<When, string> = { moveIn: "Move-in", moveOut: "Move-out" };

/** One side's photo at reading size. Click to see it large. */
export function Shot({ item, when, onOpen }: { item: Item; when: When; onOpen: (when: When) => void }) {
  const photos = item[when].photos;
  const first = photos[0];
  if (!first) return <div className="shot empty">No {WHEN[when].toLowerCase()} photo</div>;
  return (
    <button type="button" className="shot" onClick={() => onOpen(when)} aria-label={`Open the ${WHEN[when].toLowerCase()} photo of ${item.name}`}>
      <img src={src(first)} alt="" width={first.width} height={first.height} loading="lazy" />
      {photos.length > 1 && <span className="shot-count">{photos.length} photos</span>}
    </button>
  );
}

export function Thumb({ photo, label, onOpen }: { photo: Photo; label: string; onOpen: () => void }) {
  return (
    <button type="button" className="thumb" onClick={onOpen} aria-label={label}>
      <img src={src(photo)} alt="" width={photo.width} height={photo.height} loading="lazy" />
    </button>
  );
}

/** A button that opens the camera or file picker, shrinks the photo and saves it. */
export function AddPhoto({ inspectionId, item, when, children, className = "btn quiet" }: { inspectionId: string; item: Item; when: When; children: ReactNode; className?: string }) {
  const { act, busy, problem, pending } = useAct();
  const input = useRef<HTMLInputElement>(null);
  const add = (files: FileList | null) => act(async () => {
    for (const file of Array.from(files ?? [])) {
      await actions.addPhoto(inspectionId, item.id, when, await shrinkPhoto(file));
    }
  });
  return (
    <>
      <button type="button" className={className} {...pending} onClick={() => { if (!busy) input.current?.click(); }} aria-label={`Add a ${WHEN[when].toLowerCase()} photo of ${item.name}`}>
        {busy ? "Saving" : children}
      </button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files).then(() => { if (input.current) input.current.value = ""; }); }} />
      <Problem>{problem}</Problem>
    </>
  );
}

/** Both photos large: side by side, or one over the other with a divider to drag. */
export function PhotoViewer({ item, dates, start, onClose, onRemove }: {
  item: Item;
  dates: { moveIn: string; moveOut: string };
  start: { when: When; index?: number };
  onClose: () => void;
  onRemove?: (when: When, photo: Photo) => Promise<unknown>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pick, setPick] = useState({ moveIn: start.when === "moveIn" ? start.index ?? 0 : 0, moveOut: start.when === "moveOut" ? start.index ?? 0 : 0 });
  const [view, setView] = useState<"side" | "slide">("side");
  const [asking, setAsking] = useState(false);
  const { act, problem, pending } = useAct();
  useEffect(() => { dialog.current?.showModal(); }, []);

  const before = item.moveIn.photos[pick.moveIn] ?? item.moveIn.photos[0];
  const after = item.moveOut.photos[pick.moveOut] ?? item.moveOut.photos[0];
  const both = Boolean(before && after);
  const sides: { when: When; photo: Photo | undefined }[] = [{ when: "moveIn", photo: before }, { when: "moveOut", photo: after }];
  const shown = onRemove ? sides.find((s) => s.when === start.when)?.photo : undefined;

  return (
    <dialog ref={dialog} className="viewer" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }} aria-label={`Photos of ${item.name}`}>
      <div className="viewer-in">
        <div className="viewer-top">
          <div>
            <h2>{item.name}</h2>
            <p className="muted small">{item.room}</p>
          </div>
          {both && (
            <div className="seg" role="group" aria-label="How to show the photos">
              <button type="button" aria-pressed={view === "side"} onClick={() => setView("side")}>Side by side</button>
              <button type="button" aria-pressed={view === "slide"} onClick={() => setView("slide")}>Slide</button>
            </div>
          )}
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        {both && view === "slide" ? <Slider before={before!} after={after!} name={item.name} /> : (
          <div className={both ? "viewer-pair" : "viewer-one"}>
            {sides.map(({ when, photo }) => photo && (
              <figure key={when}>
                <img src={src(photo)} alt={`${item.name} at ${WHEN[when].toLowerCase()}`} width={photo.width} height={photo.height} />
                <figcaption><b>{WHEN[when]}</b>{dates[when] && ` · ${day(dates[when])}`}</figcaption>
              </figure>
            ))}
          </div>
        )}
        {sides.some((s) => item[s.when].photos.length > 1) && (
          <div className="viewer-strips">
            {sides.map(({ when }) => item[when].photos.length > 1 && (
              <div key={when} role="group" aria-label={`${WHEN[when]} photos`}>
                <span className="small muted">{WHEN[when]}</span>
                {item[when].photos.map((p, n) => (
                  <button type="button" key={p.id} className="thumb" aria-pressed={n === pick[when]} aria-label={`${WHEN[when]} photo ${n + 1}`} onClick={() => setPick({ ...pick, [when]: n })}><img src={src(p)} alt="" /></button>
                ))}
              </div>
            ))}
          </div>
        )}
        {shown && onRemove && (
          <div className="viewer-foot">
            {asking ? (
              <>
                <span>Remove this {WHEN[start.when].toLowerCase()} photo for good?</span>
                <button type="button" className="btn" {...pending} onClick={() => act(() => onRemove(start.when, shown)).then((ok) => ok && dialog.current?.close())}>Remove photo</button>
                <button type="button" className="btn quiet" onClick={() => setAsking(false)}>Keep it</button>
              </>
            ) : <button type="button" className="btn quiet" onClick={() => setAsking(true)}>Remove this photo</button>}
            <Problem>{problem}</Problem>
          </div>
        )}
      </div>
    </dialog>
  );
}

/** Move-in on the left of the divider, move-out on the right. Drag, tap or use the arrow keys. */
function Slider({ before, after, name }: { before: Photo; after: Photo; name: string }) {
  const [at, setAt] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setAt(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))));
  };
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 5;
    const to = { ArrowLeft: at - step, ArrowDown: at - step, ArrowRight: at + step, ArrowUp: at + step, Home: 0, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.min(100, Math.max(0, to)));
  };
  return (
    <div className="slide-wrap">
      <div
        ref={box} className="slide" style={{ aspectRatio: `${before.width} / ${before.height}`, maxWidth: `calc((100dvh - 250px) * ${before.width / before.height})` }}
        role="slider" tabIndex={0} aria-label={`Divider between the move-in and move-out photos of ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={at}
        aria-valuetext={at === 0 ? "Only move-out" : at === 100 ? "Only move-in" : `${at}% move-in, ${100 - at}% move-out`}
        onKeyDown={key}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}
      >
        <img src={src(after)} alt="" draggable={false} />
        <img src={src(before)} alt="" draggable={false} style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
        <span className="slide-tag" style={{ left: 12, opacity: at > 12 ? 1 : 0 }}>Move-in</span>
        <span className="slide-tag" style={{ right: 12, opacity: at < 88 ? 1 : 0 }}>Move-out</span>
        <span className="slide-line" style={{ left: `${at}%` }} aria-hidden>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="m15 14-6 6 6 6M25 14l6 6-6 6" /></svg>
        </span>
      </div>
      <p className="small muted">Drag the line, or use the left and right arrow keys.</p>
    </div>
  );
}
