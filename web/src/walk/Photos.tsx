import { useRef, useState, type ReactNode } from "react";
import type { Item, When } from "../../../shared/types.ts";
import { Glyph } from "../kit/index.tsx";
import { enter, photoUrl } from "../store.ts";
import { cameraReady, LineUp } from "./LineUp.tsx";

/**
 * Taking and choosing photos, at move-out unless it says otherwise. A photo is kept the moment it is taken.
 * Shrinking and sending happen in the background, so the next photo never waits for the last one.
 */
export function usePhotos(inspectionId: string, item: Item, when: When = "moveOut") {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [lining, setLining] = useState(false);
  const before = item.moveIn.photos[0];
  // On a plain http page browsers don't allow the live camera. The phone's own one opens, and the move-in photo stays right above the button.
  const guided = when === "moveOut" && Boolean(before) && cameraReady();

  const keep = (files: Blob[]) => files.forEach((file) => enter.photo(inspectionId, item.id, when, file));
  const picked = (input: HTMLInputElement) => {
    keep([...(input.files ?? [])]);
    input.value = ""; // so the same photo can be chosen again
  };
  // Called straight from the press, or the browser ignores it.
  const take = () => camera.current!.click();
  const choose = () => library.current!.click();

  const parts: ReactNode = (
    <>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => picked(e.currentTarget)} />
      <input ref={library} type="file" accept="image/*" multiple hidden onChange={(e) => picked(e.currentTarget)} />
      {lining && before && (
        <LineUp
          before={before} name={item.name}
          onKeep={(photo) => { keep([photo]); setLining(false); }}
          onClose={() => setLining(false)}
          onPhoneCamera={() => { setLining(false); take(); }}
          onChoose={() => { setLining(false); choose(); }}
        />
      )}
    </>
  );
  return { parts, guided, take, choose, shoot: guided ? () => setLining(true) : take };
}

/** Where the move-out photo will be: the move-in photo very faintly, to match, and the camera over it. */
export function CameraPlace({ item, photos }: { item: Item; photos: ReturnType<typeof usePhotos> }) {
  return (
    <div className="w-place">
      <img src={photoUrl(item.moveIn.photos[0]!)} alt="" />
      <button type="button" className="w-place-shoot" onClick={photos.shoot}><i><Glyph name="camera" /></i><span>Take photo</span></button>
      <button type="button" className="w-place-choose" onClick={photos.choose}>Choose from phone</button>
    </div>
  );
}
