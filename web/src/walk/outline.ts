/** Draws only the edges of a photo, as light lines on nothing. Easier to line up with than a faint picture in a dim room. */
export async function drawOutline(canvas: HTMLCanvasElement, url: string, longest = 560) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    return; // no picture to trace, for example with no signal before it was ever opened
  }
  const scale = longest / Math.max(image.naturalWidth, image.naturalHeight);
  const w = (canvas.width = Math.round(image.naturalWidth * scale));
  const h = (canvas.height = Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.filter = "blur(1.2px)"; // hides grain, so walls stay clean
  ctx.drawImage(image, 0, 0, w, h);
  ctx.filter = "none";
  const picture = ctx.getImageData(0, 0, w, h);
  const px = picture.data;
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = 0.3 * px[i * 4]! + 0.59 * px[i * 4 + 1]! + 0.11 * px[i * 4 + 2]!;

  const edge = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const at = (dx: number, dy: number) => grey[i + dy * w + dx]!;
      const across = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1);
      const down = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1);
      edge[i] = Math.hypot(across, down);
    }
  }
  // The strongest edges of this photo, whatever its light. A fixed limit would show nothing in a dark room.
  const strong = Math.max(24, Float32Array.from(edge).sort()[Math.floor(edge.length * 0.93)]!);
  for (let i = 0; i < edge.length; i++) {
    px.set([191, 227, 255], i * 4);
    px[i * 4 + 3] = Math.max(0, Math.min(1, (edge[i]! - strong * 0.55) / (strong * 0.6))) * 255;
  }
  ctx.putImageData(picture, 0, 0);
}
