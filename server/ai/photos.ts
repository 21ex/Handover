/** Compares the move-in and move-out photos of one item. It points at differences. It never gives a label or a rating. */
import { z } from "zod";
import type { Item, Photo, PhotoCheck } from "../../shared/types.ts";
import { offLimits, tidy } from "./checks.ts";
import { asData } from "./facts.ts";
import { prompt } from "./prompts.ts";
import { ask, model, type ImageType, type Part } from "./provider.ts";

const Seen = z.object({
  sameView: z.enum(["yes", "partly", "no"]),
  differences: z.array(z.object({ what: z.string(), where: z.string(), alsoInNote: z.boolean() })),
  mismatch: z.string(),
  checkNext: z.string(),
});

/** The newest few photos from each side. More than this adds waiting, not information. */
const PER_SIDE = 2;

/** What the photo check rests on. When it changes, the check is out of date. */
export const photoFingerprint = (item: Item) =>
  JSON.stringify([item.moveIn.photos.map((p) => p.id), item.moveOut.photos.map((p) => p.id), item.moveIn.note.trim(), item.moveOut.note.trim()]);

export async function checkPhotos(item: Item, read: (p: Photo) => Promise<Buffer>): Promise<PhotoCheck> {
  const stamp = { model: model(), at: new Date().toISOString(), basedOn: photoFingerprint(item) };
  const failed = (why: string): PhotoCheck => ({ status: "failed", sameView: "no", differences: [], mismatch: why, checkNext: "", ...stamp });
  if (item.moveIn.photos.length === 0 || item.moveOut.photos.length === 0) {
    return failed("There has to be a photo from both dates to compare.");
  }

  const content: Part[] = [];
  try {
    for (const [name, photos] of [["Move-in photo", item.moveIn.photos], ["Move-out photo", item.moveOut.photos]] as const) {
      for (const photo of photos.slice(-PER_SIDE)) {
        const data = await read(photo);
        const mediaType = imageType(data);
        if (!mediaType) return failed("One of the photos is in a format that can’t be read. Take it again as a JPEG or PNG.");
        content.push({ type: "text", text: `${name}:` }, { type: "image", mediaType, data });
      }
    }
  } catch {
    return failed("One of the photos couldn’t be opened. Add it again, then ask again.");
  }
  const facts = { item: item.name, room: item.room, moveInNote: item.moveIn.note.trim() || null, moveOutNote: item.moveOut.note.trim() || null };
  content.push({ type: "text", text: `${asData("notes", facts)}\n\nCompare the photos.` });

  const system = await prompt("photo-check");
  for (let attempt = 1; attempt <= 2; attempt++) {
    const answer = await ask({ system, content, schema: Seen, effort: "medium" });
    if (!answer.ok) return failed(answer.why);
    const seen = {
      sameView: answer.data.sameView,
      differences: answer.data.differences.map((d) => ({ ...d, what: tidy(d.what), where: tidy(d.where) })).filter((d) => d.what),
      mismatch: tidy(answer.data.mismatch),
      checkNext: tidy(answer.data.checkNext),
    };
    const problem = notForPhotos(seen.mismatch, seen.checkNext, ...seen.differences.flatMap((d) => [d.what, d.where]));
    if (!problem) return { status: "ok", ...seen, ...stamp, model: answer.model };
    content.push({ type: "text", text: `An earlier answer couldn’t be used because it said “${problem}”. Describe only what is visible on the item and follow every rule.` });
  }
  return failed("The photo comparison went beyond describing the photos, so it was held back. Compare them yourself.");
}

/** Labels, ratings and people have no place in a photo comparison. Returns the word that gave it away. */
export function notForPhotos(...texts: string[]): string | null {
  const banned = /\bnormal wear\b|\bwear and tear\b|\bdamage\b|\bmaintenance\b|\bvandal\w*|\b(rated|rating of)\b|\b[1-5] out of 5\b|\b(man|woman|men|women|person|people|child|children|boy|girl|lady|guy|selfie)\b/i;
  for (const text of texts) {
    const found = text.match(banned)?.[0] ?? offLimits(text)?.word;
    if (found) return found;
  }
  return null;
}

/** Goes by the first bytes of the file, because a file name can be wrong. */
export function imageType(data: Buffer): ImageType | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (data.toString("latin1", 0, 4) === "GIF8") return "image/gif";
  return null;
}
