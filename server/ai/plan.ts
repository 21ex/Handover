/** Reads where the rooms are on a floor plan. A person checks and moves every box before it is used. */
import { z } from "zod";
import type { Box, Photo } from "../../shared/types.ts";
import { asData } from "./facts.ts";
import { imageType } from "./photos.ts";
import { prompt } from "./prompts.ts";
import { ask } from "./provider.ts";
import { AiUnavailable } from "./room.ts";

const Seen = z.object({ rooms: z.array(z.object({ name: z.string(), left: z.number(), top: z.number(), right: z.number(), bottom: z.number() })) });

export async function readPlan(photo: Photo, rooms: string[], read: (p: Photo) => Promise<Buffer>): Promise<Record<string, Box>> {
  const data = await read(photo);
  const mediaType = imageType(data);
  if (!mediaType) throw new AiUnavailable("This picture is in a format that can’t be read. Draw the rooms yourself.");
  const answer = await ask({
    system: await prompt("floor-plan"),
    content: [{ type: "image", mediaType, data }, { type: "text", text: `${asData("rooms", { rooms })}\n\nFind these rooms on the plan.` }],
    schema: Seen, effort: "medium",
  });
  if (!answer.ok) throw new AiUnavailable(answer.why);
  return cleanBoxes(answer.data.rooms, rooms);
}

/** Only rooms that were asked for, once each, inside the picture and big enough to see. Anything else is dropped, never repaired. */
export function cleanBoxes(seen: z.infer<typeof Seen>["rooms"], rooms: string[]): Record<string, Box> {
  const out: Record<string, Box> = {};
  const inside = (n: number) => Math.min(1, Math.max(0, n / 100));
  for (const r of seen) {
    const name = rooms.find((x) => x.toLowerCase() === r.name.trim().toLowerCase());
    if (!name || out[name]) continue;
    const box = { x: inside(r.left), y: inside(r.top), w: inside(r.right) - inside(r.left), h: inside(r.bottom) - inside(r.top) };
    if ([box.x, box.y, box.w, box.h].every(Number.isFinite) && box.w >= 0.03 && box.h >= 0.03) out[name] = box;
  }
  return out;
}
