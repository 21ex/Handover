/* How two photos share the space there is. No pictures in here, so it can be tested on its own. */

export interface Size { width: number; height: number }
export interface Arranged {
  way: "stacked" | "beside";
  /** The height of each place, in pixels. */
  heights: number[];
  /** True where the whole photo is shown with its own blur around it, because filling the place would cut off too much. */
  whole: boolean[];
}

/** A photo may lose this much of itself at its edges to fill its place. More than that could hide a mark. One press shows all of it. */
export const MOST_CUT = 0.3;
export const GAP = 5;
/** The place of a photo that was never taken, when the two are stacked. */
export const EMPTY = 60;

const aspect = (s: Size) => (s.width && s.height ? s.width / s.height : 4 / 3);
const cut = (place: Size, photo: Size) => 1 - Math.min(aspect(place), aspect(photo)) / Math.max(aspect(place), aspect(photo));
const fills = (place: Size, photo: Size) => cut(place, photo) <= MOST_CUT + 0.001;
const shown = (place: Size, photo: Size) => {
  if (fills(place, photo)) return place.width * place.height;
  const wide = Math.min(place.width, place.height * aspect(photo));
  return (wide * wide) / aspect(photo);
};

/** As tall as a photo can be at this width before too much of its sides is lost. */
const tallest = (width: number, photo: Size) => width / (aspect(photo) * (1 - MOST_CUT));

/** Stacked or beside each other, whichever shows more of the photos. Null stands for a photo there isn't. */
export function arrange(box: Size, photos: (Size | null)[], beside = false): Arranged {
  const real = photos.filter((p): p is Size => p !== null);
  const one = real.length < photos.length;
  const half = Math.max(0, (box.height - GAP) / 2);
  const stacked = photos.map((p): Size => ({ width: box.width, height: p === null ? EMPTY : one ? Math.max(0, Math.min(box.height - GAP - EMPTY, tallest(box.width, p))) : half }));

  // Beside each other they are never so tall that they would lose more than allowed.
  const width = Math.max(0, (box.width - GAP) / 2);
  const tall = Math.min(box.height, ...real.map((p) => tallest(width, p)));
  const row = photos.map((): Size => ({ width, height: tall }));

  const sum = (places: Size[]) => photos.reduce((all, p, n) => all + (p ? shown(places[n]!, p) : 0), 0);
  const way = beside || (!one && sum(row) > sum(stacked)) ? "beside" : "stacked";
  const places = way === "beside" ? row : stacked;
  return { way, heights: places.map((p) => Math.floor(p.height)), whole: photos.map((p, n) => p !== null && !fills(places[n]!, p)) };
}
