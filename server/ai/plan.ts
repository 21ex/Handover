/** Reads where the rooms are on a floor plan. A person checks and moves every box before it is used. */
import { z } from "zod";
import { fits, readLength } from "../../shared/measure.ts";
import type { Box, Photo, PlanRead, RoomDims } from "../../shared/types.ts";
import { asData } from "./facts.ts";
import { imageType } from "./photos.ts";
import { prompt } from "./prompts.ts";
import { ask } from "./provider.ts";
import { AiUnavailable } from "./room.ts";

const Seen = z.object({
  rooms: z.array(z.object({ name: z.string(), left: z.number(), top: z.number(), right: z.number(), bottom: z.number(), across: z.string(), down: z.string() })),
  unit: z.enum(["m", "cm", "mm", "ft", "none"]),
  picture_metres: z.number(),
  scale_from: z.enum(["printed", "judged"]),
});
type SeenPlan = z.infer<typeof Seen>;

export async function readPlan(photo: Photo, rooms: string[], read: (p: Photo) => Promise<Buffer>): Promise<PlanRead> {
  const data = await read(photo);
  const mediaType = imageType(data);
  if (!mediaType) throw new AiUnavailable("This picture is in a format that can’t be read. Draw the rooms yourself.");
  const answer = await ask({
    system: await prompt("floor-plan"),
    content: [{ type: "image", mediaType, data }, { type: "text", text: `${asData("rooms", { rooms })}\n\nFind these rooms on the plan, and the sizes printed for them.` }],
    schema: Seen, effort: "medium",
  });
  if (!answer.ok) throw new AiUnavailable(answer.why);
  return measured(answer.data, rooms, photo);
}

/** AI copies what is printed. The sums are done here: units, which number is which side, and the scale of the whole drawing. */
export function measured(seen: SeenPlan, names: string[], photo: Pick<Photo, "width" | "height">): PlanRead {
  const rooms = cleanBoxes(seen.rooms, names), sizes: Record<string, RoomDims> = {}, scales: number[] = [];
  const inMetres = (text: string) => {
    const bare = /^\s*\d+(?:[.,]\d+)?\s*$/.test(text);
    return readLength(bare && (seen.unit === "cm" || seen.unit === "mm") ? `${text.trim()} ${seen.unit}` : text, seen.unit === "ft" ? "ft" : "m");
  };
  for (const r of seen.rooms) {
    const name = names.find((x) => x.toLowerCase() === r.name.trim().toLowerCase()), box = name && rooms[name];
    if (!name || !box || sizes[name]) continue;
    let w = inMetres(r.across), d = inMetres(r.down);
    if (!fits(w) || !fits(d)) continue;
    const wide = box.w * photo.width, deep = box.h * photo.height;
    // The longer number belongs to the longer side, when the drawing is clear about which that is.
    if (Math.abs(Math.log(wide / deep)) > 0.12 && Math.log(wide / deep) * Math.log(w / d) < 0) [w, d] = [d, w];
    sizes[name] = { w, d, from: "plan" };
    scales.push(Math.sqrt((w * d) / (wide * deep)) * photo.width);
  }
  const said = Number.isFinite(seen.picture_metres) && seen.picture_metres >= 3 && seen.picture_metres <= 120 ? seen.picture_metres : null;
  scales.sort((a, b) => a - b);
  const units = seen.unit === "none" ? null : seen.unit === "ft" ? ("ft" as const) : ("m" as const);
  return scales.length ? { rooms, sizes, wide: scales[Math.floor(scales.length / 2)]!, wideFrom: "printed", units } : { rooms, sizes, wide: said, wideFrom: seen.scale_from, units };
}

/** Only rooms that were asked for, once each, inside the picture and big enough to see. Anything else is dropped, never repaired. */
export function cleanBoxes(seen: Pick<SeenPlan["rooms"][number], "name" | "left" | "top" | "right" | "bottom">[], rooms: string[]): Record<string, Box> {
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
