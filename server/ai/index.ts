/** The only file the rest of the tool imports from this folder. */
import type { Box, Health, Item, Photo, PhotoCheck, RoomDraft, Suggestion, Trade } from "../../shared/types.ts";
import { checkPhotos } from "./photos.ts";
import { readPlan } from "./plan.ts";
import { health } from "./provider.ts";
import { draftRoom } from "./room.ts";
import { suggest } from "./suggest.ts";
import { suggestTrades } from "./trades.ts";

export { AiUnavailable } from "./room.ts";
export { photoFingerprint } from "./photos.ts";

export const ai = {
  health,
  suggest,
  checkPhotos,
  draftRoom,
  suggestTrades,
  readPlan,
} satisfies {
  health(): Health["ai"];
  suggest(item: Item): Promise<Suggestion>;
  checkPhotos(item: Item, read: (p: Photo) => Promise<Buffer>): Promise<PhotoCheck>;
  draftRoom(room: string, items: Item[], transcript: string): Promise<RoomDraft>;
  suggestTrades(items: Item[]): Promise<Record<string, Trade>>;
  readPlan(photo: Photo, rooms: string[], read: (p: Photo) => Promise<Buffer>): Promise<Record<string, Box>>;
};
