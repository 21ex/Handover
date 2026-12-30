import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { cleanBoxes } from "../server/ai/plan.ts";
import { recordFor } from "../server/ai/facts.ts";
import { beforeYouLeave, factsOf, fingerprint, fixList, summarize } from "../shared/compare.ts";
import { originWords, readOrigin } from "../shared/origin.ts";
import type { Item, PhotoOrigin } from "../shared/types.ts";

const letters = (s: string) => [...Buffer.from(s, "latin1")];
const jpeg = (...segments: [number, string][]) => new Uint8Array([0xff, 0xd8, ...segments.flatMap(([m, s]) => [0xff, m, (s.length + 2) >> 8, (s.length + 2) & 255, ...letters(s)]), 0xff, 0xda, 0, 2, ...letters("the picture says trainedAlgorithmicMedia c2pa Midjourney"), 0xff, 0xd9]);
const png = (...chunks: [string, string][]) => new Uint8Array([0x89, ...letters("PNG\r\n\x1a\n"), ...[...chunks, ["IEND", ""] as [string, string]].flatMap(([t, s]) => [0, 0, s.length >> 8, s.length & 255, ...letters(t + s), 0, 0, 0, 0])]);

test("a file that says it was made with AI", () => {
  expect(readOrigin(jpeg([0xeb, "JUMB c2pa DigitalSourceType http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia OpenAI"]))).toEqual({ found: "ai", by: "OpenAI" });
  expect(readOrigin(png(["tEXt", "parameters\0a kitchen Steps: 20, Sampler: Euler a, CFG scale: 7"])).found).toBe("ai");
  expect(readOrigin(png(["caBX", "c2pa compositeWithTrainedAlgorithmicMedia Adobe Firefly"])).found).toBe("ai");
});
test("a signed camera photo is a record, and never called real", () => {
  const origin = readOrigin(jpeg([0xe1, "Exif\0\0Leica M11-P"], [0xeb, "JUMB c2pa digitalCapture"]));
  expect(origin.found).toBe("record");
  expect(originWords(origin)).toMatch(/No AI watermark found/);
  for (const o of [origin, { found: "none", by: "" } as const]) expect(originWords(o)).not.toMatch(/\breal\b|genuine|authentic/i);
});
test("an AI photo gets a label and changes nothing else", () => {
  expect(originWords({ found: "ai", by: "ChatGPT" })).toBe("AI watermark found (ChatGPT)");
  const item = (origin?: PhotoOrigin): Item => {
    const photo = (id: string) => ({ id, file: id, width: 8, height: 6, addedAt: "2026-12-15", origin });
    return { id: "i1", number: 1, room: "Kitchen", name: "Tap", ageAtMoveIn: "", moveIn: { rating: 4, note: "", photos: [photo("a")] }, moveOut: { status: "rated", rating: 2, note: "Drips", photos: [photo("b")], notCheckedReason: "" }, suggestion: null, decision: null, trade: null } as unknown as Item;
  };
  const all = (i: Item) => JSON.stringify([factsOf(i), fingerprint(i), recordFor(i), summarize([i]), fixList([i]).map((x) => x.id), beforeYouLeave([i])]);
  expect(all(item({ found: "ai", by: "ChatGPT" }))).toBe(all(item({ found: "none", by: "" })));
  expect(all(item({ found: "ai", by: "ChatGPT" }))).toBe(all(item()));
});
test("words inside the picture itself don't count, and broken files say nothing", () => {
  expect(readOrigin(jpeg([0xe0, "JFIF\0"]))).toEqual({ found: "none", by: "" });
  for (const bytes of [[], [0xff, 0xd8], [0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1], letters("RIFF\xff\xff\xff\xffWEBPEXIF\xff\xff\xff\xff"), letters("hello")]) expect(readOrigin(new Uint8Array(bytes)).found).toBe("none");
});
test("photos with nothing written in them have no AI record, which is what the app says about them", () => {
  expect(readOrigin(new Uint8Array(readFileSync(new URL("../eval/photo-pairs/item-04-move-in.jpg", import.meta.url)))).found).toBe("none");
});
test("rooms read from a plan: only known ones, once, inside the picture", () => {
  const box = { left: 10, top: 10, right: 60, bottom: 50 };
  expect(cleanBoxes([{ name: "kitchen", ...box }, { name: "Kitchen", ...box }, { name: "Garage", ...box }, { name: "Hall", ...box, right: 11 }, { name: "Bath", left: -5, top: 0, right: 140, bottom: 100 }], ["Kitchen", "Hall", "Bath"]))
    .toEqual({ Kitchen: { x: 0.1, y: 0.1, w: 0.5, h: 0.4 }, Bath: { x: 0, y: 0, w: 1, h: 1 } });
});
