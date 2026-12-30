import { useLayoutEffect, useRef, useState } from "react";
import { hasAiMark } from "../../../shared/origin.ts";
import type { Item, When } from "../../../shared/types.ts";
import { Glyph } from "../kit/index.tsx";
import { photoUrl } from "../store.ts";
import { ratingWord } from "../ui.tsx";
import { arrange, type Size } from "./pictures.ts";

const SIDES = ["moveIn", "moveOut"] as const;
const NAME: Record<When, string> = { moveIn: "Move-in", moveOut: "Move-out" };

const Tag = ({ item, when }: { item: Item; when: When }) => {
  const { rating } = item[when];
  return <span className="g-tag rv-tag" data-unsafe={rating === 1 || undefined}>{NAME[when]}{rating !== null && <> <b aria-hidden>{rating === 1 ? "Unsafe" : rating}</b><span className="sr-only">{ratingWord(rating)}</span></>}</span>;
};
/** The same two tags on the picture of the room, when nobody took a photo. */
export const RatingTags = ({ item }: { item: Item }) => <div className="rv-tags">{SIDES.filter((w) => item[w].rating !== null).map((w) => <Tag key={w} item={item} when={w} />)}</div>;

/**
 * Both photos together, each with its date's name and rating. They fill their places unless that would cut off nearly a third of the picture.
 * This is PhotoPair with the ratings in the tags, and with whole photos where the shapes don't fit.
 */
export function Pictures({ item, wide, onOpen }: { item: Item; wide: boolean; onOpen: (when: When) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const look = () => setSize((was) => (was?.width === el.clientWidth && was.height === el.clientHeight ? was : { width: el.clientWidth, height: el.clientHeight }));
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const photos = SIDES.map((w) => item[w].photos[0] ?? null);
  const at = size && arrange(size, photos, wide);
  return (
    <div className="rv-pics" ref={box}>
      {at && <div className="rv-pair" data-way={at.way}>
        {SIDES.map((when, n) => {
          const style = { height: at.heights[n] };
          return photos[n]
            ? <Shot key={when} item={item} when={when} style={style} whole={at.whole[n]!} onOpen={() => onOpen(when)} />
            : <div key={when} className="rv-shot" data-empty style={style}><Tag item={item} when={when} /><p>No {NAME[when].toLowerCase()} photo</p></div>;
        })}
      </div>}
    </div>
  );
}

function Shot({ item, when, style, whole, onOpen }: { item: Item; when: When; style: { height?: number }; whole: boolean; onOpen: () => void }) {
  const { photos } = item[when];
  const src = photoUrl(photos[0]!);
  const [lost, setLost] = useState("");
  if (lost === src) return <div className="rv-shot" data-empty style={style}><Tag item={item} when={when} /><p>This photo is missing</p></div>;
  return (
    <button type="button" className="rv-shot" style={style} data-whole={whole || undefined} onClick={onOpen} aria-label={`Open the ${NAME[when].toLowerCase()} photo of ${item.name}${photos.length > 1 ? `, 1 of ${photos.length}` : ""}${hasAiMark(photos[0]) ? ", AI watermark found" : ""}`}>
      {whole && <img className="rv-blur" src={src} alt="" />}
      <img src={src} alt="" onError={() => setLost(src)} />
      <Tag item={item} when={when} />
      {hasAiMark(photos[0]) && <span className="g-tag g-aimark" aria-hidden>AI watermark found</span>}
      {photos.length > 1 && <span className="g-tag rv-more"><Glyph name="picture" />{photos.length}</span>}
    </button>
  );
}
