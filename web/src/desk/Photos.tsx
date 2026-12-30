import { Fragment, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Item, Photo, When } from "../../../shared/types.ts";
import { beside, Icon, RatingText, useBackCloses, useModal } from "../kit/index.tsx";
import { actions, photoUrl as src, shrinkPhoto } from "../store.ts";
import { ageText, day } from "./format.ts";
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

/** The place of one photo: the whole photo in its own shape, never cropped, or words where there is none. `onOpen` makes it a button. */
export function PhotoPlace({ item, when, photo = item[when].photos[0], onOpen, children }: { item: Item; when: When; photo?: Photo; onOpen?: () => void; children?: ReactNode }) {
  const at = WHEN[when].toLowerCase();
  if (!photo) return (
    <div className="k-shot" data-words>
      {children ?? <p className="k-shot-none"><b>No <span className="k-keep">{at}</span> photo</b>{when === "moveIn" && item.moveOut.photos.length > 0 && <><br />So the photos can’t show if this is new.</>}</p>}
    </div>
  );
  const picture = <img src={src(photo)} alt={onOpen ? "" : `${item.name} at ${at}`} width={photo.width} height={photo.height} />;
  const shape = { "--shape": `${photo.width} / ${photo.height}` } as CSSProperties;
  return onOpen
    ? <button type="button" className="k-shot" style={shape} onClick={onOpen} aria-label={`Open the ${at} photo of ${item.name}`}>{picture}</button>
    : <div className="k-shot" style={shape}>{picture}</div>;
}

/** Under one side's photo: its rating, its date and its note. */
export function SideWords({ item, when, date }: { item: Item; when: When; date: string }) {
  const side = item[when];
  return (
    <div className="k-side-words">
      <p><RatingText big rating={side.rating} /> <small>at <span className="k-keep">{WHEN[when].toLowerCase()}</span>{date && `, ${day(date)}`}</small></p>
      <p className="k-side-note" data-none={!side.note || undefined}>{side.note || "No note"}</p>
    </div>
  );
}

/** Both photos in the same place, one at a time, so a change stands out. The two dates are the buttons, and pressing the photo turns it over. */
export function Flip({ item, dates, pick }: { item: Item; dates: { moveIn: string; moveOut: string }; pick?: { moveIn: number; moveOut: number } }) {
  const [shown, setShown] = useState<When>("moveOut");
  const photos = { moveIn: item.moveIn.photos[pick?.moveIn ?? 0], moveOut: item.moveOut.photos[pick?.moveOut ?? 0] };
  // One frame for both, as wide as the wider one, so nothing moves between them.
  const wider = Math.max(...SIDES.map((w) => (photos[w] ? photos[w].width / photos[w].height : 0)));
  return (
    <div className="k-flip">
      <div className="k-shot" style={{ "--shape": wider || 4 / 3 } as CSSProperties} onClick={() => setShown(shown === "moveIn" ? "moveOut" : "moveIn")}>
        {SIDES.map((when) => photos[when] && <img key={when} src={src(photos[when])} alt={`${item.name} at ${WHEN[when].toLowerCase()}`} data-off={when !== shown || undefined} />)}
      </div>
      <div className="k-flip-side" role="group" aria-label="Which photo to show">
        {SIDES.map((when) => (
          <button key={when} type="button" aria-pressed={when === shown} onClick={() => setShown(when)}>
            <small>At {WHEN[when].toLowerCase()}{dates[when] && `, ${day(dates[when])}`}{when === shown && <span>Showing</span>}</small>
            <RatingText big rating={item[when].rating} />
            <span className="k-side-note" data-none={!item[when].note || undefined}>{item[when].note || "No note"}</span>
          </button>
        ))}
        <p>Both dates show in the same place, so a change stands out.</p>
      </div>
    </div>
  );
}

/**
 * Both photos as large as they fit, each with its rating, date and note. Escape, Back, Close or a press beside it closes it,
 * and the focus returns to the photo that opened it. With `flip` it opens on one place with two dates.
 */
export function PhotoViewer({ item, dates, start, onClose, onRemove, flip: startFlipped = false }: {
  item: Item;
  dates: { moveIn: string; moveOut: string };
  start: { when: When; index?: number };
  onClose: () => void;
  onRemove?: (when: When, photo: Photo) => Promise<unknown>;
  flip?: boolean;
}) {
  const dialog = useModal();
  const title = useId();
  const [pick, setPick] = useState({ moveIn: start.when === "moveIn" ? start.index ?? 0 : 0, moveOut: start.when === "moveOut" ? start.index ?? 0 : 0 });
  const [flipped, setFlipped] = useState(startFlipped);
  const [asking, setAsking] = useState<boolean | null>(null); // null until the question has been asked once
  const { act, problem, pending } = useAct();
  const close = () => dialog.current?.close();
  useBackCloses(close);

  const photoOf = (when: When) => item[when].photos[pick[when]] ?? item[when].photos[0];
  const both = Boolean(photoOf("moveIn") && photoOf("moveOut"));
  const removable = onRemove && photoOf(start.when);

  return (
    <dialog
      ref={dialog} className="k-dialog k-large" aria-labelledby={title} onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current && beside(e, dialog.current)) close(); }}
      onKeyDown={(e) => e.stopPropagation()} // a key pressed here never decides the item behind it
    >
      <div className="k-large-top">
        <div><h2 id={title}>{item.name}</h2><p>{item.room}{item.ageAtMoveIn && <span> · {ageText(item.ageAtMoveIn)}</span>}</p></div>
        {both && <button type="button" className="btn" aria-pressed={flipped} onClick={() => setFlipped(!flipped)}><Icon name="flip" />Flip</button>}
        <button type="button" className="btn" onClick={close}><Icon name="close" />Close</button>
      </div>
      {both && flipped ? <Flip item={item} dates={dates} pick={pick} /> : (
        <div className="k-pair">
          {SIDES.map((when) => <Fragment key={when}><PhotoPlace item={item} when={when} photo={photoOf(when)} /><SideWords item={item} when={when} date={dates[when]} /></Fragment>)}
        </div>
      )}
      {SIDES.some((when) => item[when].photos.length > 1) && (
        <div className="k-strips">
          {SIDES.map((when) => item[when].photos.length > 1 && (
            <div key={when} role="group" aria-label={`${WHEN[when]} photos`}>
              <span>{WHEN[when]}</span>
              {item[when].photos.map((p, n) => (
                <button type="button" key={p.id} aria-pressed={n === pick[when]} aria-label={`${WHEN[when]} photo ${n + 1}`} onClick={() => setPick({ ...pick, [when]: n })}><img className="k-thumb" src={src(p)} alt="" /></button>
              ))}
            </div>
          ))}
        </div>
      )}
      {removable && (
        <div className="k-large-foot">
          {asking ? (
            <>
              <span>Remove this {WHEN[start.when].toLowerCase()} photo for good?</span>
              <button type="button" className="btn" {...pending} onClick={() => act(() => onRemove(start.when, removable)).then((ok) => ok && close())}>Remove photo</button>
              <button type="button" className="btn quiet" autoFocus onClick={() => setAsking(false)}>Keep it</button>
            </>
          ) : <button type="button" className="btn quiet" autoFocus={asking === false} onClick={() => setAsking(true)}>Remove this photo</button>}
          <Problem>{problem}</Problem>
        </div>
      )}
    </dialog>
  );
}
