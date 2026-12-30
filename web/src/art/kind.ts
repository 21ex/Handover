/* Which picture stands for a room, and how the rooms of a building are stacked. No pictures in here, so it can be tested on its own. */
export const KINDS = ["entrance", "living", "kitchen", "bathroom", "bedroom", "laundry", "balcony", "dining", "office", "room"] as const;
export type RoomKind = (typeof KINDS)[number];

const WORDS: [Exclude<RoomKind, "room">, RegExp][] = [
  ["entrance", /\b(entrance|entry|entryway|hall|halls|hallway|foyer|lobby|vestibule|corridor|landing|mud ?room|front door)\b/g],
  ["living", /\b(living|lounge|family|sitting|great room|tv room)\b/g],
  ["kitchen", /\b(kitchen|kitchenette|pantry)\b/g],
  ["bathroom", /\b(bath|baths|bathroom|bathrooms|washroom|restroom|ensuite|en suite|powder|shower|toilet|lavatory|wc)\b/g],
  ["bedroom", /\b(bed|beds|bedroom|bedrooms|bdrm|br|nursery|guest room)\b/g],
  ["laundry", /\b(laundry|utility|washer)\b/g],
  ["balcony", /\b(balcony|patio|terrace|deck|porch|veranda|verandah|yard|garden|outside|outdoor|outdoors)\b/g],
  ["dining", /\b(dining|breakfast)\b/g],
  ["office", /\b(office|study|den|library|workspace)\b/g],
];

/**
 * The kind of a room from the words in its name. The last word that says something names the room ("Bedroom balcony" is a balcony),
 * except in a list or after "with", where the first thing does ("Kitchen and dining", "Den with sofa").
 */
export function roomKind(name: string): RoomKind {
  const plain = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[-_.]/g, " ").replace(/(\D)(\d)/g, "$1 $2");
  if (/\bden\b.*\b(sofa|couch|tv)\b/.test(plain)) return "living";
  for (const part of plain.split(/[/,&+()|:]|\band\b|\bwith\b/)) {
    let found: { kind: RoomKind; at: number } | null = null;
    for (const [kind, words] of WORDS) for (const hit of part.matchAll(words)) if (!found || hit.index > found.at) found = { kind, at: hit.index };
    if (found) return found.kind;
  }
  return "room";
}

/** Rows of 1, 2, 1, 2. When that would leave one room alone in a row of two, it starts with the two instead. */
export function rowsOf<T>(rooms: readonly T[]): T[][] {
  const rows: T[][] = [];
  let wide = rooms.length % 3 === 2;
  for (let at = 0; at < rooms.length; wide = !wide) {
    const row = rooms.slice(at, at + (wide ? 2 : 1));
    rows.push(row);
    at += row.length;
  }
  return rows;
}
