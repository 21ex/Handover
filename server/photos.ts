import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { Photo } from "../shared/types.ts";
import { Problem, newId, writeWhole } from "./store.ts";

export const MAX_PHOTO_BYTES = 12 * 1024 * 1024;

type Kind = "jpg" | "png" | "webp";
const MIME: Record<Kind, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const SAFE_NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Goes by the bytes. The file name and the type the browser claims are ignored. */
export function kindOf(data: Buffer): Kind | null {
  if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
  if (data.subarray(0, 8).equals(PNG_START)) return "png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

/** Takes out where and when a photo was taken and what took it. The picture itself isn't touched. */
export function stripHidden(data: Buffer, kind: Kind): Buffer {
  const clean = { jpg: stripJpeg, png: stripPng, webp: stripWebp }[kind](data);
  if (!clean) throw new Problem("This photo is damaged and can’t be read. Take it again or choose another.");
  return clean;
}

/**
 * A JPEG is a row of labelled segments. Keep the ones that make the picture and leave out the rest:
 * APP1 (EXIF, GPS, XMP), APP13 (captions), comments and maker data. Also drops anything after the end
 * marker, where some phones add a second photo or a short video with its own location.
 */
function stripJpeg(data: Buffer): Buffer | null {
  const keep: Buffer[] = [data.subarray(0, 2)];
  let at = 2;
  let sawPicture = false;
  while (at < data.length) {
    if (data[at] !== 0xff) return null;
    while (data[at + 1] === 0xff) at++; // padding is allowed before a marker
    const marker = data[at + 1];
    if (marker === undefined) break;
    if (marker === 0xd9) {
      keep.push(data.subarray(at, at + 2));
      return sawPicture ? Buffer.concat(keep) : null;
    }
    if (at + 4 > data.length) break;
    let end = at + 2 + data.readUInt16BE(at + 2);
    if (end < at + 4 || end > data.length) break;
    if (marker === 0xda) {
      // The picture data follows and has no length, so look for the next real marker.
      sawPicture = true;
      while (end < data.length && !(data[end] === 0xff && isMarker(data[end + 1]))) end++;
    }
    if (belongsInJpeg(marker, data.subarray(at + 4, end))) keep.push(data.subarray(at, end));
    at = end;
  }
  // Cut short on the way here. What arrived can still be shown.
  return sawPicture ? Buffer.concat([...keep, Buffer.from([0xff, 0xd9])]) : null;
}

const isMarker = (byte: number | undefined) => byte !== undefined && byte !== 0x00 && byte !== 0xff && !(byte >= 0xd0 && byte <= 0xd7);

function belongsInJpeg(marker: number, body: Buffer): boolean {
  const starts = (text: string) => body.toString("latin1", 0, text.length) === text;
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  if (marker === 0xe0) return starts("JFIF\0");
  if (marker === 0xe2) return starts("ICC_PROFILE\0"); // the colours
  if (marker === 0xee) return starts("Adobe"); // how the colours are stored
  return false;
}

function stripPng(data: Buffer): Buffer | null {
  const keep = [data.subarray(0, 8)];
  for (let at = 8; at + 12 <= data.length; ) {
    const end = at + 12 + data.readUInt32BE(at);
    if (end > data.length) return null;
    const type = data.toString("latin1", at + 4, at + 8);
    if (!["eXIf", "tEXt", "zTXt", "iTXt", "tIME"].includes(type)) keep.push(data.subarray(at, end));
    if (type === "IEND") return Buffer.concat(keep);
    at = end;
  }
  return null;
}

function stripWebp(data: Buffer): Buffer | null {
  const keep: Buffer[] = [];
  const stop = Math.min(data.length, 8 + data.readUInt32LE(4));
  for (let at = 12; at + 8 <= stop; ) {
    const size = data.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2);
    if (at + 8 + size > data.length) return null;
    const type = data.toString("latin1", at, at + 4);
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = Buffer.from(data.subarray(at, end));
      if (type === "VP8X") chunk[8]! &= ~0b1100; // no longer says that EXIF or XMP follow
      keep.push(chunk);
    }
    at = end;
  }
  if (!keep.length) return null;
  const body = Buffer.concat(keep);
  const head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

export class PhotoFiles {
  private folder: string;

  private constructor(folder: string) {
    this.folder = folder;
  }

  static async open(dataDir: string): Promise<PhotoFiles> {
    const files = new PhotoFiles(path.join(dataDir, "photos"));
    await mkdir(files.folder, { recursive: true });
    return files;
  }

  /** Checks, cleans and saves one photo under a random name. */
  async save(data: Buffer, size: { width: number; height: number }): Promise<Photo> {
    if (data.length === 0) throw new Problem("That photo is empty. Take it again.");
    if (data.length > MAX_PHOTO_BYTES) throw new Problem("That photo is bigger than 12 MB. Choose a smaller one.", 413);
    const kind = kindOf(data);
    if (!kind) throw new Problem("That file isn’t a photo this tool can read. Use a JPEG, PNG or WebP.");
    const file = `${randomBytes(16).toString("hex")}.${kind}`;
    await writeWhole(path.join(this.folder, file), stripHidden(data, kind));
    return { id: newId(), file, ...size, addedAt: new Date().toISOString() };
  }

  /** Only names this tool made are ever opened, so a path can't lead anywhere else. */
  async read(file: string): Promise<{ data: Buffer; type: string }> {
    const kind = SAFE_NAME.exec(file)?.[1] as Kind | undefined;
    const data = kind && (await readFile(path.join(this.folder, file)).catch(() => null));
    if (!data) throw new Problem("This photo isn’t here any more. Reload the page to see what is there now.", 404);
    return { data, type: MIME[kind] };
  }

  async remove(files: string[]): Promise<void> {
    for (const file of files) if (SAFE_NAME.test(file)) await rm(path.join(this.folder, file), { force: true }).catch(() => {});
  }
}
