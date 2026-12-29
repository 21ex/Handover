import { useRef, useState } from "react";
import type { Item, Photo } from "../../../shared/types.ts";
import { enter, photoUrl } from "../store.ts";
import { Camera } from "./icons.tsx";
import { cameraReady, LineUp } from "./LineUp.tsx";
import { Sheet } from "./parts.tsx";

/**
 * Take or choose, preview, retake, remove. A photo is kept the moment it is taken.
 * Shrinking and sending happen in the background, so the next photo never waits for the last one.
 */
export function PhotoField({ inspectionId, item, ask }: { inspectionId: string; item: Item; ask: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<Photo | null>(null);
  const [lining, setLining] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const photos = item.moveOut.photos;
  const before = item.moveIn.photos.at(-1);
  // On a plain http page browsers don't allow the live camera, so the move-in photo sits right above the button instead.
  const live = cameraReady();
  const [comparing, setComparing] = useState(false);

  const keep = (files: Blob[]) => {
    for (const file of files) enter.photo(inspectionId, item.id, "moveOut", file);
    if (replacing && files.length) enter.removePhoto(inspectionId, item.id, replacing.id);
    setReplacing(null);
  };
  const picked = (input: HTMLInputElement) => {
    keep([...(input.files ?? [])]);
    input.value = ""; // so the same photo can be chosen again
  };
  const take = (instead: Photo | null) => {
    setReplacing(instead);
    camera.current!.click();
  };
  const lineUp = (instead: Photo | null) => {
    if (!live) return take(instead);
    setReplacing(instead);
    setLining(true);
  };

  return (
    <section className="w-photos" aria-label="Move-out photos">
      {ask && photos.length === 0 && <p className="w-ask">Take a photo of it too.</p>}
      {photos.map((p, n) => (
        <div key={p.id} className="w-shot">
          <button type="button" className="w-thumb" onClick={() => setViewing(n)} aria-label={`Enlarge move-out photo ${n + 1}`}><img src={photoUrl(p)} alt={`${item.name} at move-out, photo ${n + 1}`} /></button>
          <button type="button" className="btn" onClick={() => (before ? lineUp(p) : take(p))}>Retake</button>
          <button type="button" className="btn" onClick={() => enter.removePhoto(inspectionId, item.id, p.id)}>Remove</button>
        </div>
      ))}
      {before && live && <button type="button" className="btn big" onClick={() => lineUp(null)}><Camera />Line up with move-in photo</button>}
      {before && !live && photos.length === 0 && (
        <button type="button" className="w-match card" onClick={() => setComparing(true)} aria-label="Enlarge the move-in photo to match">
          <img src={photoUrl(before)} width={before.width} height={before.height} alt={`${item.name} at move-in`} />
          <span>Match this move-in photo</span>
        </button>
      )}
      <div className="w-pair">
        <button type="button" className="btn" onClick={() => take(null)}>{!(before && live) && <Camera />}{photos.length ? "Take another" : before && live ? "Just take one" : "Take photo"}</button>
        <button type="button" className="btn" onClick={() => { setReplacing(null); library.current!.click(); }}>Choose photo</button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => picked(e.currentTarget)} />
      <input ref={library} type="file" accept="image/*" multiple hidden onChange={(e) => picked(e.currentTarget)} />
      {lining && before && (
        <LineUp
          before={before} name={item.name}
          onKeep={(photo) => { keep([photo]); setLining(false); }}
          onClose={() => { setReplacing(null); setLining(false); }}
          onPhoneCamera={() => { setLining(false); camera.current!.click(); }}
        />
      )}
      {comparing && before && <PhotoView photos={[before]} start={0} title={`${item.name}, move-in`} onClose={() => setComparing(false)} />}
      {viewing !== null && photos.length > 0 && <PhotoView photos={photos} start={Math.min(viewing, photos.length - 1)} title={`${item.name}, move-out`} onClose={() => setViewing(null)} />}
    </section>
  );
}

export function PhotoView({ photos, start, title, onClose }: { photos: Photo[]; start: number; title: string; onClose: () => void }) {
  const [at, setAt] = useState(start);
  const photo = photos[at] ?? photos[0]!;
  return (
    <Sheet label={title} className="w-view" onClose={onClose}>
      <p>{title}{photos.length > 1 && ` · ${at + 1} of ${photos.length}`}</p>
      <img src={photoUrl(photo)} alt={title} onClick={onClose} />
      <div className="w-sheet-bar">
        {photos.length > 1 && <button type="button" className="btn" onClick={() => setAt((at + 1) % photos.length)}>Next photo</button>}
        <button type="button" className="btn primary" autoFocus onClick={onClose}>Close</button>
      </div>
    </Sheet>
  );
}
