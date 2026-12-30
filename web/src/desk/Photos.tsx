import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { originWords } from "../../../shared/origin.ts";
import type { Item, Photo, When } from "../../../shared/types.ts";
import { Glyph, GoButton, UnsafeTag, useBackCloses, useModal } from "../kit/index.tsx";
import { actions, photoUrl as src, shrinkPhoto } from "../store.ts";
import { day, ratingText } from "./format.ts";
import { Problem, useAct } from "./Page.tsx";

const WHEN: Record<When, string> = { moveIn: "Move-in", moveOut: "Move-out" };
const SIDES: When[] = ["moveIn", "moveOut"];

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

/** One side in the viewer: the whole photo in its own shape, with its rating, date and note under it. */
function BigPhoto({ item, when, date, at, onPick }: { item: Item; when: When; date: string; at: number; onPick: (n: number) => void }) {
  const side = item[when];
  const photo = side.photos[at] ?? side.photos[0];
  const said = WHEN[when].toLowerCase();
  return (
    <figure>
      {photo
        ? <div className="g-whole"><img src={src(photo)} alt={`${item.name} at ${said}`} width={photo.width} height={photo.height} /><span className="g-tag">{WHEN[when]}</span></div>
        : <p className="g-none">No {said} photo</p>}
      {side.photos.length > 1 && (
        <div className="g-strip" role="group" aria-label={`${WHEN[when]} photos`}>
          {side.photos.map((p, n) => <button key={p.id} type="button" aria-pressed={p === photo} aria-label={`${WHEN[when]} photo ${n + 1}`} onClick={() => onPick(n)}><img src={src(p)} alt="" /></button>)}
        </div>
      )}
      <figcaption>
        <p>{side.rating === 1 ? <UnsafeTag>1 Unsafe</UnsafeTag> : <b>{ratingText(side.rating)}</b>}{date && <small>{day(date)}</small>}</p>
        {side.note && <p>{side.note}</p>}
        {photo?.origin && <p className="g-origin" data-found={photo.origin.found}>{originWords(photo.origin)}</p>}
      </figcaption>
    </figure>
  );
}

/**
 * Both photos together and whole, over the full window: one above the other, and side by side from 900 px. Escape, Back and Close close it,
 * and the focus returns to the photo that opened it. With `onRemove` the photo that was opened can be removed, after one question.
 */
export function PhotoViewer({ item, dates, start, onClose, onRemove, onEarlier, onLater }: {
  item: Item;
  dates: { moveIn: string; moveOut: string };
  start: { when: When; index?: number };
  onClose: () => void;
  onRemove?: (when: When, photo: Photo) => Promise<unknown>;
  /** In a gallery: the item before and after this one, by button or arrow key. */
  onEarlier?: () => void;
  onLater?: () => void;
}) {
  const dialog = useModal();
  const title = useId();
  const [pick, setPick] = useState({ moveIn: start.when === "moveIn" ? start.index ?? 0 : 0, moveOut: start.when === "moveOut" ? start.index ?? 0 : 0 });
  const [asking, setAsking] = useState(false);
  useEffect(() => { setAsking(false); setPick({ moveIn: 0, moveOut: 0, [start.when]: start.index ?? 0 }); }, [item.id]); // a gallery moves on to the next item in place
  const { act, busy, problem, pending } = useAct();
  const close = () => dialog.current?.close();
  useBackCloses(close);
  const removable = onRemove && (item[start.when].photos[pick[start.when]] ?? item[start.when].photos[0]);
  // A side with nothing at all to say, such as move-out on the record page, stays away.
  const sides = SIDES.filter((when) => item[when].photos.length > 0 || item[when].rating !== null || item[when].note);

  return (
    <dialog ref={dialog} className="g-viewer" aria-labelledby={title} onClose={onClose} onKeyDown={(e) => { e.stopPropagation(); /* a key pressed here never decides the item behind it */ (e.key === "ArrowLeft" ? onEarlier : e.key === "ArrowRight" ? onLater : undefined)?.(); }}>
      <header>
        <h2 id={title}>{item.name}</h2>
        {removable && !asking && <button type="button" className="g-round g-plain" aria-label="Remove this photo" title="Remove this photo" onClick={() => setAsking(true)}><Glyph name="trash" /><span>Remove</span></button>}
        {(onEarlier || onLater) && <>
          <button type="button" className="g-round g-plain" aria-label="Item before" title="Item before" aria-disabled={!onEarlier || undefined} onClick={onEarlier}><Glyph name="back" /><span>Before</span></button>
          <button type="button" className="g-round g-plain" aria-label="Item after" title="Item after" aria-disabled={!onLater || undefined} onClick={onLater}><Glyph name="forward" /><span>Next</span></button>
        </>}
        <button type="button" className="g-round g-plain" aria-label="Close" title="Close" data-first onClick={close}><Glyph name="close" /><span>Close</span></button>
      </header>
      {removable && asking && (
        <div className="g-ask" role="group" aria-label="Remove this photo">
          <p>Remove this {WHEN[start.when].toLowerCase()} photo for good?</p>
          <div>
            <GoButton quiet icon={null} busy={busy} onPress={() => void act(() => onRemove(start.when, removable)).then((ok) => ok && close())}>Remove photo</GoButton>
            <button type="button" className="g-go g-glass" autoFocus {...pending} onClick={() => setAsking(false)}><span>Keep it</span></button>
          </div>
          <Problem>{problem}</Problem>
        </div>
      )}
      <div className="g-both" data-count={sides.length}>
        {sides.map((when) => <BigPhoto key={when} item={item} when={when} date={dates[when]} at={pick[when]} onPick={(n) => setPick({ ...pick, [when]: n })} />)}
      </div>
    </dialog>
  );
}
