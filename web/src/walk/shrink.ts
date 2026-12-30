import { readOrigin } from "../../../shared/origin.ts";
import type { PhotoOrigin } from "../../../shared/types.ts";

const unreadable = "This photo couldn’t be read. Take it again or choose another.";

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Some phones can show a format they can't turn into a bitmap directly.
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode();
      return image;
    } catch {
      throw new Error(unreadable);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  }
}

/** Shrinks a photo and redraws it, which also drops the hidden location and camera details. */
export async function shrinkPhoto(file: Blob, longest = 1600): Promise<{ blob: Blob; width: number; height: number; origin: PhotoOrigin }> {
  const origin = readOrigin(new Uint8Array(await file.arrayBuffer())); // now, because redrawing it takes the record away
  const image = await decode(file);
  const [w, h] = "naturalWidth" in image ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  const scale = Math.min(1, longest / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  if ("close" in image) image.close();
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error(unreadable))), "image/jpeg", 0.86));
  return { blob, width: canvas.width, height: canvas.height, origin };
}
