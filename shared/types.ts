/** The shapes every part of the tool shares: phone, desk, server, AI and report. */
import type { RoomKind } from "../web/src/art/kind.ts";
import type { Units } from "./measure.ts";

export type Rating = 1 | 2 | 3 | 4 | 5;
export const RATINGS: { value: Rating; word: string }[] = [
  { value: 5, word: "Excellent" },
  { value: 4, word: "Good" },
  { value: 3, word: "Fair" },
  { value: 2, word: "Poor" },
  { value: 1, word: "Unsafe" },
];

export type Label = "wear" | "damage" | "maintenance";
export const LABELS: { value: Label; name: string; meaning: string }[] = [
  { value: "wear", name: "Normal wear", meaning: "From everyday use or age" },
  { value: "damage", name: "Damage", meaning: "Caused by the tenant beyond everyday use" },
  { value: "maintenance", name: "Maintenance", meaning: "Something the landlord needs to fix" },
];
export const labelName = (l: Label) => LABELS.find((x) => x.value === l)!.name;

export type When = "moveIn" | "moveOut";

export interface Photo {
  id: string;
  file: string; // served at /photos/<file>
  width: number;
  height: number;
  addedAt: string;
  /** What the original file said about how it was made, read before it was shrunk. Missing on photos added before this was read. */
  origin?: PhotoOrigin;
}

/** "ai": the file itself says it was made or changed with AI. "none": it says nothing either way, which never proves a photo is real. */
export interface PhotoOrigin {
  found: "ai" | "record" | "none";
  /** Who or what the file names, such as the program. Its own words, shown as such. */
  by: string;
}

/** A place or a room on a picture, by share of its width and height, from the top left. */
export interface Place { x: number; y: number }
export interface Box extends Place { w: number; h: number; /** Which ready-made room stands there. Without it, the name says. */ kind?: RoomKind }

/** A ready-made 3D room standing in for a real one. It shows where the room is, not how it looks. */
export type RoomSize = "s" | "m" | "l";
export interface PlacedRoom { name: string; kind: RoomKind; size: RoomSize; /** Where a person put it, in metres. x runs right and y runs to the front. Without it the room is one of a row. */ at?: { x: number; y: number; w: number; h: number } }

/** How big a room really is, in metres: `w` across and `d` from front to back. "plan" was printed on the drawing, "typed" came from a person. */
export interface RoomDims { w: number; d: number; from: "plan" | "typed" }
/** What AI read from a drawing. Nothing in it is saved until a person says so. */
export interface PlanRead { rooms: Record<string, Box>; sizes: Record<string, RoomDims>; wide: number | null; wideFrom: "printed" | "judged"; /** What the drawing itself is measured in. */ units: Units | null }

/** The manager's own floor plan, with the rooms a person placed on it. */
export interface FloorPlan {
  photo: Photo;
  rooms: Record<string, Box>;
  /** How wide the whole picture is in real life, in metres, and whether that came from a printed size or was judged. */
  wide?: number | null;
  wideFrom?: "printed" | "judged";
}

export interface Side {
  rating: Rating | null;
  note: string;
  photos: Photo[];
}

export interface MoveOut extends Side {
  /** "todo" until someone rates it or says why they couldn't. */
  status: "todo" | "rated" | "not_checked";
  /** Only when status is "not_checked", in the person's own words: "Covered in snow". */
  notCheckedReason: string;
  via: "tap" | "voice" | null;
  enteredAt: string | null;
}

/** What the AI said about one item. Always a suggestion, never the record. */
export interface Suggestion {
  /** "label": the rating fell. "new_mark": same or better rating, but there is a note to read. */
  kind: "label" | "new_mark";
  status: "ok" | "unsure" | "failed";
  /** Filled for a fall, or for a mark that looks new. Null when the tool shouldn't lean either way. */
  label: Label | null;
  /** A second label that also fits the words. */
  alternative: Label | null;
  /** new_mark only. */
  mark: "new" | "already_there" | "cannot_tell" | null;
  reason: string;
  /** Exact words from this item's notes. Checked by code before anyone sees them. */
  evidence: { when: When; quote: string }[];
  /** One thing a person can look at to settle it. Empty if nothing would help. */
  checkNext: string;
  /** Each check code ran on the answer, so the screen can show them. */
  checks: { name: string; passed: boolean; detail: string }[];
  /** What the separate second read said. */
  secondRead: { label: Label | null; mark: Suggestion["mark"]; agrees: boolean } | null;
  model: string;
  at: string;
  /** Fingerprint of the words and ratings it was based on. If they change, it is out of date. */
  basedOn: string;
}

/** What the AI saw in the two photos. It points, a person decides. */
export interface PhotoCheck {
  status: "ok" | "failed";
  sameView: "yes" | "partly" | "no";
  differences: { what: string; where: string; alsoInNote: boolean }[];
  /** Something in the photos the note doesn't mention, or the other way round. */
  mismatch: string;
  checkNext: string;
  model: string;
  at: string;
  basedOn: string; // photo ids and note
}

export interface Decision {
  /** null means "no label needed", used for a mark that turned out to be old. */
  label: Label | null;
  /** What the tool had suggested when the person decided. */
  suggested: Label | null;
  note: string;
  at: string;
}

export interface Item {
  id: string;
  number: number;
  room: string;
  name: string;
  ageAtMoveIn: string;
  moveIn: Side;
  moveOut: MoveOut;
  addedLater: boolean;
  suggestion: Suggestion | null;
  photoCheck: PhotoCheck | null;
  decision: Decision | null;
  /** Fix list: who should do the work. Suggested by AI, changed by a person. */
  trade: Trade | null;
  /** Where in its room a person put the mark, by share of the room. Without it the map goes by the item's name. */
  spot?: Place | null;
  updatedAt: string;
}

export type Trade = "general" | "electrician" | "hvac" | "plumber" | "flooring" | "painter" | "appliance" | "windows" | "cleaner";
export const TRADES: { value: Trade; name: string }[] = [
  { value: "general", name: "General repair" },
  { value: "electrician", name: "Electrical" },
  { value: "hvac", name: "Heating and ventilation" },
  { value: "plumber", name: "Plumbing" },
  { value: "flooring", name: "Flooring" },
  { value: "painter", name: "Painting and drywall" },
  { value: "appliance", name: "Appliances" },
  { value: "windows", name: "Windows and doors" },
  { value: "cleaner", name: "Cleaning" },
];

export interface Inspection {
  id: string;
  unit: string; // "Apartment 210"
  building: string; // "Maple Court"
  moveInDate: string; // 2024-09-01
  moveOutDate: string;
  sourceFile: string;
  rooms: string[]; // walking order
  items: Item[];
  /** Things the import noticed: an odd rating, a missing column. Shown, never hidden. */
  importNotes: string[];
  /** For the person who loaded the file, on the Record screen. The report doesn't print these. Missing on older inspections. */
  recordOnlyNotes?: string[];
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  floorPlan?: FloorPlan | null;
  /** The floor put together from ready-made rooms: rows, from the front door back. It wins over the drawing. */
  layout?: PlacedRoom[][] | null;
  /** The real sizes of rooms, where someone or a drawing gave them. */
  sizes?: Record<string, RoomDims>;
  /** What lengths are shown in, on screen and in the report. */
  units?: Units;
  /** The move-in record was typed in here, not loaded from a file. */
  byHand?: boolean;
  /** When the first move-out rating was saved. From then on a move-in record entered by hand stays as it is. */
  moveInLockedAt?: string;
}

/** What voice or typed room notes turn into. Nothing is saved until a person says so. */
export interface RoomDraft {
  room: string;
  transcript: string;
  entries: {
    itemId: string;
    rating: Rating | null;
    /** "said" if the person spoke a rating, "suggested" if the AI worked it out from the words, "none" if neither. */
    ratingFrom: "said" | "suggested" | "none";
    note: string;
    quote: string; // exact words from the transcript
  }[];
  /** Words that didn't match any item, so nothing said is lost. */
  leftover: string[];
  /** Items in the room nobody mentioned. */
  notMentioned: string[];
}

export interface Health {
  ok: true;
  /** What to open on a phone on the same Wi-Fi, when the computer has such an address. */
  phoneUrl?: string;
  ai: { ready: boolean; provider: "anthropic" | "claude-code" | "none"; model: string; why: string };
}
