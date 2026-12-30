import { useState, type ReactNode } from "react";
import { hasAiMark } from "../../../shared/origin.ts";
import type { Item, Photo, When } from "../../../shared/types.ts";
import { RoomArt } from "../art/index.tsx";
import { PhotoViewer } from "../desk/Photos.tsx";
import { photoUrl } from "../store.ts";

const SIDES: When[] = ["moveIn", "moveOut"];
const AT: Record<When, string> = { moveIn: "move-in", moveOut: "move-out" };

/**
 * The two photos of an item, one above the other and side by side from 900 px, with only a small tag on each. A press opens them large.
 * With one photo it has the whole place, and a quiet tag says which one is missing. With none, `children` carry it (the notes, say) or the picture of the room.
 * `missing` puts something, such as a camera button, where the missing photo would be. `now` is the second tag's words, "Move-out" unless it is being walked.
 */
export function PhotoPair({ item, dates = { moveIn: "", moveOut: "" }, now = "Move-out", lit = true, unsafe, missing, alone, onOpen, onRemove, children }: {
  item: Item; dates?: { moveIn: string; moveOut: string }; now?: "Move-out" | "Now"; lit?: boolean; unsafe?: boolean; /** Only one side is being filled in, so the other one isn’t missing. */ alone?: boolean; missing?: Partial<Record<When, ReactNode>>;
  onOpen?: (when: When) => void; onRemove?: (when: When, photo: Photo) => Promise<unknown>; children?: ReactNode;
}) {
  const [open, setOpen] = useState<When | null>(null);
  const tag = { moveIn: "Move-in", moveOut: now };
  const photos = SIDES.filter((w) => item[w].photos.length > 0);
  const places = SIDES.filter((w) => item[w].photos.length > 0 || missing?.[w]);
  if (places.length === 0) return <div className="g-nophoto">{children ?? <RoomArt name={item.room} lit={lit} unsafe={unsafe} fade big />}</div>;
  return (
    <div className="g-pair" data-count={places.length}>
      {places.map((when) => {
        const photo = item[when].photos[0];
        const more = item[when].photos.length - 1;
        if (!photo) return <div key={when} className="g-photo" data-empty>{missing![when]}<span className="g-tag">{tag[when]}</span></div>;
        return (
          <button key={when} type="button" className="g-photo" aria-label={`Open the ${AT[when]} photo of ${item.name}${more ? `, ${more + 1} photos` : ""}${hasAiMark(photo) ? ", AI watermark found" : ""}`} onClick={() => (onOpen ? onOpen(when) : setOpen(when))}>
            <img src={photoUrl(photo)} alt="" width={photo.width} height={photo.height} decoding="async" />
            <span className="g-tag">{tag[when]}{more > 0 && ` · ${more + 1}`}</span>
            {hasAiMark(photo) && <span className="g-tag g-aimark" aria-hidden>AI watermark found</span>}
          </button>
        );
      })}
      {!alone && photos.length === 1 && places.length === 1 && <span className="g-tag g-missing">No {AT[photos[0] === "moveIn" ? "moveOut" : "moveIn"]} photo</span>}
      {open && <PhotoViewer item={item} dates={dates} start={{ when: open }} onClose={() => setOpen(null)} onRemove={onRemove} />}
    </div>
  );
}
