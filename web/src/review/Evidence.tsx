import { useState, type CSSProperties } from "react";
import type { Inspection, Item, Photo, When } from "../../../shared/types.ts";
import { day } from "../desk/format.ts";
import { RatingText } from "../kit/index.tsx";
import { photoUrl } from "../store.ts";
import { Quoted } from "../ui.tsx";
import { Plain, useOverflows } from "./parts.tsx";
import { missingPhoto, quotesToMark } from "./words.ts";

const NAME: Record<When, string> = { moveIn: "move-in", moveOut: "move-out" };
const SIDES = ["moveIn", "moveOut"] as const;

export const dateOf = (inspection: Inspection, when: When) => day(when === "moveIn" ? inspection.moveInDate : inspection.moveOutDate);
/** What was written about one side: the note, or why nobody could check it. */
export const writtenOn = (item: Item, when: When) => item[when].note.trim() || (when === "moveOut" ? item.moveOut.notCheckedReason.trim() : "");
const unrated = (item: Item, when: When) => (when === "moveOut" && item.moveOut.status === "not_checked" ? "Not checked" : when === "moveOut" && item.moveOut.status === "todo" ? "Not walked yet" : "Not rated");

function Rated({ item, when }: { item: Item; when: When }) {
  const { rating } = item[when];
  return rating === null ? <span className="k-rating" data-none>{unrated(item, when)}</span> : <RatingText rating={rating} big />;
}

function When_({ inspection, when, start = "at " }: { inspection: Inspection; when: When; start?: string }) {
  const date = dateOf(inspection, when);
  return <><span className="rv-at">{start}</span><span className="k-keep">{NAME[when]}</span>{date && <>, <span className="k-keep">{date}</span></>}</>;
}

function Note({ item, when }: { item: Item; when: When }) {
  const text = writtenOn(item, when);
  if (!text) return null;
  const quotes = quotesToMark(text, item.suggestion, when);
  return quotes.length ? <Quoted text={text} quotes={quotes} /> : <Plain>{text}</Plain>;
}

interface Props {
  inspection: Inspection;
  item: Item;
  onPhoto: (when: When) => void;
  onNotes: () => void;
}

/** Both sides at the same height: the photos with the notes under them, or the notes set large when they are all there is. */
export function Evidence({ inspection, item, onPhoto, onNotes }: Props) {
  const photos = item.moveIn.photos.length + item.moveOut.photos.length > 0;
  const longest = Math.max(...SIDES.map((w) => writtenOn(item, w).length));
  const size = longest <= 60 ? "big" : longest <= 180 ? "mid" : "small";
  return (
    <div className="rv-ev" data-photos={photos || undefined}>
      <div className="rv-pair">
        {SIDES.map((w) => (photos
          ? item[w].photos.length ? <Shot key={w} item={item} when={w} onOpen={() => onPhoto(w)} /> : <NoPhoto key={w} item={item} when={w} />
          : <Words key={w} item={item} when={w} size={size} onNotes={onNotes} />))}
      </div>
      <div className="rv-caps">
        {SIDES.map((w) => (
          <div key={w}>
            <p><Rated item={item} when={w} /><small><When_ inspection={inspection} when={w} /></small></p>
            {photos && <CapNote item={item} when={w} onNotes={onNotes} />}
          </div>
        ))}
      </div>
    </div>
  );
}

const shape = (p: Photo) => ({ "--shape": p.width && p.height ? `${p.width} / ${p.height}` : "4 / 3" }) as CSSProperties;

function Shot({ item, when, onOpen }: { item: Item; when: When; onOpen: () => void }) {
  const { photos } = item[when];
  const photo = photos[0]!;
  const [lost, setLost] = useState("");
  if (lost === photo.id) return <div className="k-shot" data-words><p className="k-shot-none"><b>This photo didn’t load</b><br />The file may be missing on the office computer.</p></div>;
  return (
    <button type="button" className="k-shot" style={shape(photo)} onClick={onOpen} aria-label={`Open the ${NAME[when]} photo of ${item.name}${photos.length > 1 ? `, 1 of ${photos.length}` : ""}`}>
      <img src={photoUrl(photo)} alt="" width={photo.width} height={photo.height} onError={() => setLost(photo.id)} />
      {photos.length > 1 && <span className="rv-count">1 of {photos.length}</span>}
    </button>
  );
}

const NoPhoto = ({ item, when }: { item: Item; when: When }) => (
  <div className="k-shot" data-words><p className="k-shot-none"><b>No {NAME[when]} photo</b><br /><span className="rv-so">{missingPhoto(item, when)}</span></p></div>
);

function Words({ item, when, size, onNotes }: { item: Item; when: When; size: string; onNotes: () => void }) {
  const [box, over] = useOverflows();
  const has = writtenOn(item, when);
  const none = item[when].rating !== null ? "No note and no photo. Only the rating was recorded." : when === "moveOut" && item.moveOut.status === "todo" ? "Nobody has looked at this yet." : "No rating, note or photo was recorded.";
  return (
    <div className="k-shot" data-words={size}>
      {has ? <p ref={box} dir="auto"><Note item={item} when={when} /></p> : <p className="k-shot-none">{none}</p>}
      {has && <span className="k-shot-foot">No photo{over && <button type="button" className="k-link" onClick={onNotes}>Read all of it</button>}</span>}
    </div>
  );
}

function CapNote({ item, when, onNotes }: { item: Item; when: When; onNotes: () => void }) {
  const [box, over] = useOverflows();
  return (
    <>
      <p className="rv-note" ref={box} dir="auto" data-none={!writtenOn(item, when) || undefined}>{writtenOn(item, when) ? <Note item={item} when={when} /> : "No note"}</p>
      {over && <button type="button" className="k-link" onClick={onNotes}>Read all of it</button>}
    </>
  );
}

/** One place, two dates. Only offered when the photo comparison says both show the same view. */
export function Flip({ inspection, item }: { inspection: Inspection; item: Item }) {
  const [when, setWhen] = useState<When>("moveOut");
  const photo = item[when].photos[0]!;
  return (
    <div className="rv-ev">
      <div className="rv-flip">
        <div className="k-shot" style={shape(item.moveOut.photos[0]!)}><img src={photoUrl(photo)} alt={`${item.name} at ${NAME[when]}`} width={photo.width} height={photo.height} /></div>
        <div className="rv-flip-side" role="group" aria-label="Which date to show">
          {SIDES.map((w) => (
            <button type="button" key={w} aria-pressed={w === when} onClick={() => setWhen(w)}>
              <small><span><When_ inspection={inspection} when={w} start="At " /></span>{w === when && <span>Showing</span>}</small>
              <Rated item={item} when={w} />
              <span className="rv-note" data-none={!writtenOn(item, w) || undefined}>{writtenOn(item, w) || "No note"}</span>
            </button>
          ))}
          <p>Both dates show in the same place, so a change stands out.</p>
        </div>
      </div>
    </div>
  );
}

/** Both notes in full, for the ones that don't fit beside the photos. */
export const AllNotes = ({ inspection, item }: { inspection: Inspection; item: Item }) => (
  <div className="rv-two">
    {SIDES.map((w) => <div key={w}><h3><When_ inspection={inspection} when={w} start="At " /></h3><p className="rv-full" dir="auto">{writtenOn(item, w) || "No note"}</p></div>)}
  </div>
);
