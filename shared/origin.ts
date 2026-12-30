import type { Photo, PhotoOrigin } from "./types.ts";

/**
 * Reads what a photo file says about itself, before it is shrunk and that record is lost. Some cameras and AI tools attach
 * Content Credentials or a line of text. This only repeats the file's own words. It doesn't check the signature, and a file
 * that says nothing proves nothing: a screenshot or a messaging app takes the record away.
 */
export function readOrigin(bytes: Uint8Array): PhotoOrigin {
  const words = recordsIn(bytes);
  if (!words) return { found: "none", by: "" };
  const by = nameIn(words);
  // The industry's own terms for a picture made, or partly made, by a trained model.
  if (/(?:composite(?:With)?)?trainedAlgorithmicMedia/i.test(words) || GENERATORS.test(words)) return { found: "ai", by };
  if (/c2pa|contentauth/i.test(words)) return { found: "record", by };
  return { found: "none", by: "" };
}

const GENERATORS = /\b(DALL[·.-]?E|ChatGPT|GPT-4o|gpt-image|Midjourney|Stable ?Diffusion|sd-metadata|ComfyUI|InvokeAI|Automatic1111|Adobe Firefly|Imagen \d|Made with Google AI|Leonardo\.?Ai|Ideogram|FLUX\.\d)\b|\bSteps: \d+, Sampler: /i;

function nameIn(words: string): string {
  const known = /\b(DALL[·.-]?E ?\d?|ChatGPT|Midjourney|Stable ?Diffusion|ComfyUI|Adobe Firefly|Made with Google AI|Leonardo\.?Ai|Ideogram|OpenAI[\w ]{0,12}|Google LLC|Adobe[\w ]{0,20}|Leica[\w -]{0,16}|Sony[\w -]{0,16}|Nikon[\w -]{0,16}|Canon[\w -]{0,16}|Samsung[\w -]{0,16}|Pixel[\w ]{0,12})/i.exec(words);
  return known ? known[0].trim() : "";
}

const TAKE = 400_000; // letters of record to look through. A real one is far shorter

/** Only the parts of the file that hold words about it. The picture itself is never searched, so nothing in it can match by chance. */
function recordsIn(b: Uint8Array): string {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const text = (from: number, to: number) => { let s = ""; for (let i = from; i < Math.min(to, b.length, from + TAKE); i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(i + 8192, to, b.length))); return s; };
  const both = (s: string) => `${s}\n${s.replaceAll("\0", "")}\n`; // some programs write every letter in two bytes
  let out = "";
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let at = 2; at + 4 <= b.length && b[at] === 0xff && out.length < TAKE; ) {
      const marker = b[at + 1]!;
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0xff) { at++; continue; }
      const size = view.getUint16(at + 2);
      if (size < 2) break;
      if ((marker >= 0xe1 && marker <= 0xef && marker !== 0xe2) || marker === 0xfe) out += both(text(at + 4, at + 2 + size));
      at += 2 + size;
    }
  } else if (b.length > 8 && text(1, 4) === "PNG") {
    for (let at = 8; at + 12 <= b.length && out.length < TAKE; ) {
      const size = view.getUint32(at), type = text(at + 4, at + 8);
      if (type === "IEND") break;
      if (["tEXt", "iTXt", "eXIf", "caBX"].includes(type)) out += both(text(at + 8, at + 8 + size));
      at += 12 + size;
    }
  } else if (b.length > 12 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP") {
    for (let at = 12; at + 8 <= b.length && out.length < TAKE; ) {
      const type = text(at, at + 4), size = view.getUint32(at + 4, true);
      if (["EXIF", "XMP ", "C2PA"].includes(type)) out += both(text(at + 8, at + 8 + size));
      at += 8 + size + (size % 2);
    }
  } else if (b.length > 12 && text(4, 8) === "ftyp") { // HEIC and AVIF: the record comes before the picture
    out = both(text(0, 200_000));
  }
  return out;
}

/**
 * What the screen and the report say. It is a label and nothing more: no rating, suggestion, count or step looks at it, and AI is never told.
 * It never says that a photo is real.
 */
export function originWords(origin: PhotoOrigin | undefined): string {
  if (!origin) return "";
  if (origin.found === "ai") return `AI watermark found${origin.by ? ` (${origin.by})` : ""}`;
  if (origin.found === "record") return `Signed record${origin.by ? ` from ${origin.by}` : ""}. No AI watermark found`;
  return "No AI watermark found";
}
export const hasAiMark = (photo: Photo | undefined): boolean => photo?.origin?.found === "ai";
