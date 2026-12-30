import type { Inspection } from "./types.ts";

/** What an apartment entered by hand starts with. Only names: nobody has rated anything yet. */
export interface RoomPlan {
  name: string;
  items: string[];
}
export const COMMON_ROOMS: RoomPlan[] = [
  { name: "Entrance", items: ["Door and lock", "Walls", "Flooring", "Smoke alarm"] },
  { name: "Living room", items: ["Walls", "Flooring", "Window and blinds", "Heater"] },
  { name: "Kitchen", items: ["Countertop", "Cabinets", "Fridge", "Stove", "Sink and tap", "Flooring"] },
  { name: "Bathroom", items: ["Bathtub and tiles", "Sink and mirror", "Toilet", "Ceiling", "Exhaust fan"] },
  { name: "Bedroom", items: ["Door", "Walls", "Flooring", "Window and blinds", "Closet"] },
  { name: "Laundry", items: ["Washer and dryer", "Flooring"] },
  { name: "Balcony", items: ["Railing", "Floor"] },
];
const ANY_ROOM = ["Door", "Walls", "Flooring", "Window and blinds"];

/** "Bedroom 2" starts with what a bedroom has. A room nobody thought of gets what most rooms have. */
export function commonItems(room: string): string[] {
  const plain = room.trim().toLowerCase().replace(/\s*\d+$/, "");
  return [...(COMMON_ROOMS.find((r) => r.name.toLowerCase() === plain)?.items ?? ANY_ROOM)];
}

/** One bedroom is "Bedroom". Two are "Bedroom 1" and "Bedroom 2". */
export const roomNames = (name: string, count: number): string[] => (count === 1 ? [name] : Array.from({ length: count }, (_, n) => `${name} ${n + 1}`));

/** The move-in record can only be changed on an apartment entered by hand, and only until the first move-out rating is saved. */
export const canEditMoveIn = (i: Inspection): boolean =>
  Boolean(i.byHand) && !i.moveInLockedAt && !i.finishedAt && !i.items.some((x) => x.moveOut.rating !== null);

export const ratedAtMoveIn = (i: Inspection): number => i.items.filter((x) => x.moveIn.rating !== null).length;

export const BY_HAND = "Move-in record entered by hand";
