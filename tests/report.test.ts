import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canFinish, fingerprint, fixList } from "../shared/compare.ts";
import type { Inspection, Item, Label, Photo, Rating, Suggestion } from "../shared/types.ts";
import { readInspectionFile } from "../server/import.ts";
import { contentDisposition, fixListCsv, NoBrowserError, renderPdf, renderReport, reportFileName } from "../server/report.ts";
import { browserPlaces } from "../server/report/pdf.ts";
import { dateText, timeBetween } from "../server/report/words.ts";

/** Lets one test pretend this computer has no browser. */
const disk = vi.hoisted(() => ({ empty: false }));
vi.mock("node:fs", async (original) => {
  const real = await original<typeof import("node:fs")>();
  return { ...real, existsSync: (p: string) => !disk.empty && real.existsSync(p) };
});
const { existsSync } = await import("node:fs");
const hasBrowser = browserPlaces().some((p) => existsSync(p));

const file = readFileSync(new URL("../sample/maple-court-210.xlsx", import.meta.url));
const NOW = "2026-12-29T17:00:00.000Z";

/** A real picture made here, so the tests need no photo files. */
function png(width: number, height: number, noisy = false): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let n = 0, x = 7; n < raw.length; n++) {
    x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff;
    raw[n] = n % (width * 3 + 1) === 0 ? 0 : noisy ? (x >> 16) & 255 : 160;
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}
const small = png(8, 6);
const readPhoto = async () => small;
let made = 0;
const photo = (width = 800, height = 600): Photo => ({ id: `photo-${++made}`, file: `photo-${made}.png`, width, height, addedAt: NOW });

/** The sample apartment, walked: its move-in sheet loaded by the tool, its move-out sheet typed in by this test. */
async function walked(): Promise<Inspection> {
  const loaded = await readInspectionFile(file, "maple-court-210.xlsx");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(file as never);
  book.getWorksheet("Move-out")!.eachRow((row, n) => {
    if (n === 1) return;
    const item = loaded.items.find((i) => i.number === row.getCell(1).value)!;
    const rating = (row.getCell(4).value ?? null) as Rating | null;
    const words = String(row.getCell(5).value ?? "");
    Object.assign(item.moveOut, rating === null ? { status: "not_checked", notCheckedReason: words } : { status: "rated", rating, note: words, via: "tap" });
  });
  return { ...loaded, id: "one", createdAt: NOW, updatedAt: NOW, finishedAt: NOW };
}
const get = (i: Inspection, number: number) => i.items.find((x) => x.number === number)!;

function suggestion(item: Item, label: Label | null, more: Partial<Suggestion> = {}): Suggestion {
  const fell = item.moveOut.rating! < item.moveIn.rating!;
  return {
    kind: fell ? "label" : "new_mark", status: "ok", label, alternative: null, mark: fell ? null : "new", reason: "Because of the words in the note.",
    evidence: [], checkNext: "", checks: [], secondRead: null, model: "test", at: NOW, basedOn: fingerprint(item), ...more,
  };
}
function decide(item: Item, suggested: Label | null, label: Label | null, note = "") {
  item.suggestion = suggestion(item, suggested);
  item.decision = { label, suggested, note, at: NOW };
}
/** Every fall labelled the same way, so a test only has to change what it is about. */
async function finished(): Promise<Inspection> {
  const i = await walked();
  for (const x of i.items) if (x.moveIn.rating && x.moveOut.rating && x.moveOut.rating < x.moveIn.rating) decide(x, "wear", "wear");
  decide(get(i, 16), "damage", "damage");
  // The rating held or rose and there is a note: a person read it and found nothing new.
  for (const n of [8, 12]) decide(get(i, n), null, null);
  expect(canFinish(i)).toEqual({ ok: true, missing: [] });
  return i;
}
/** What a reader sees: no tags, no styles. */
const words = (html: string) =>
  html.replace(/<style>[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/ ([.,:])/g, "$1");
/** The part of the page about one item. */
const block = (html: string, number: number) => words(new RegExp(`<article[^>]*id="item-${number}">[\\s\\S]*?</article>`).exec(html)?.[0] ?? "");

let i: Inspection;
beforeEach(async () => {
  i = await finished();
});

describe("the report", () => {
  it("opens with the apartment, both dates, the time between and counts that add up", async () => {
    const text = words(await renderReport(i, readPhoto));
    expect(text).toContain("Apartment 210, Maple Court");
    expect(text).toContain("Move-in September 1, 2024 Move-out December 15, 2026 Time between 2 years, 3 months");
    expect(text).toContain("26 items in 7 rooms. 18 items got worse, and 1 more has a new mark even though its rating didn’t fall.");
    expect(text).toContain("Got worse 18 Same rating, new mark 1 Got better 1 Unchanged 4 Can’t be compared 2 Items in all 26");
    expect(text).toContain("Normal wear From everyday use or age 18 Damage Caused by the tenant beyond everyday use 1 Maintenance Something the landlord needs to fix 0");
  });

  it("puts unsafe items first", async () => {
    const text = words(await renderReport(i, readPhoto));
    const urgent = text.slice(text.indexOf("Needs attention first"), text.indexOf("Every item, by room"));
    expect(urgent).toContain("Smoke alarm, Entrance Alarm is gone, only the bracket is left");
    expect(urgent).toContain("Railing, Balcony Loose, moves when you lean on it");
    expect(urgent).not.toContain("Cabinets");
  });

  it("lists every item once in the table", async () => {
    const html = await renderReport(i, readPhoto);
    const table = /<table class="all[\s\S]*?<\/table>/.exec(html)![0];
    expect([...table.matchAll(/href="#item-(\d+)"/g)].map((m) => Number(m[1]))).toEqual(i.items.map((x) => x.number));
    for (const n of i.items.map((x) => x.number)) expect(html.split(`id="item-${n}"`)).toHaveLength(2);
  });

  it("shows the label the person chose, and what the tool had said when they differ", async () => {
    decide(get(i, 13), "wear", "maintenance", "The coating has lifted.");
    const html = await renderReport(i, readPhoto);
    expect(block(html, 13)).toContain("13. Flooring, vinyl Maintenance");
    expect(block(html, 13)).toContain("Changed by a person: the tool had suggested Normal wear.");
    expect(block(html, 13)).toContain("Their note: The coating has lifted.");
    expect(block(html, 2)).toContain("The tool suggested the same: Because of the words in the note.");
    expect(words(html)).toContain("Of the suggestions, 18 were kept and 1 changed.");
  });

  it("says a new mark with the same rating is just that", async () => {
    const html = await renderReport(i, readPhoto);
    expect(block(html, 16)).toContain("The rating is the same on both dates (4 Good), but the move-out note describes a new mark.");
    expect(block(html, 16)).toContain("Damage");
  });

  it("treats a mark that turned out to be old as unchanged, and keeps the note", async () => {
    decide(get(i, 16), "damage", null, "It shows in the move-in photo.");
    const html = await renderReport(i, readPhoto);
    expect(block(html, 16)).toBe("");
    expect(words(html)).toContain("A person checked this and found no new mark. It shows in the move-in photo.");
    expect(words(html)).toContain("Unchanged 5");
  });

  it("never labels an item that can't be compared, even if an old decision is still attached", async () => {
    get(i, 22).decision = { label: "damage", suggested: "damage", note: "", at: NOW };
    const html = await renderReport(i, readPhoto);
    expect(block(html, 22)).toContain("No label");
    expect(block(html, 22)).not.toContain("Damage");
    expect(block(html, 22)).toContain("Why: No move-in rating (“Not checked, boxes in the way”).");
    expect(block(html, 26)).toContain("Not checked: Covered in snow, not checked");
    expect(block(html, 26)).toContain("Next step: Go back and check it, then add a rating.");
  });

  it("shows an item that got better without a label", async () => {
    const html = await renderReport(i, readPhoto);
    expect(block(html, 12)).toContain("No label needed");
    expect(block(html, 12)).toContain("New one put in by the landlord in May 2026");
  });

  it("dates both photos and names the missing side", async () => {
    get(i, 4).moveIn.photos.push(photo());
    get(i, 4).moveOut.photos.push(photo(), photo());
    get(i, 17).moveOut.photos.push(photo());
    const html = await renderReport(i, readPhoto);
    expect(html.match(/<img /g)).toHaveLength(4);
    expect(block(html, 4)).toContain("Move-in, September 1, 2024 Added to the record December 29, 2026");
    expect(block(html, 4)).toContain("Move-out photo 2, December 15, 2026");
    expect(block(html, 17)).toContain("No move-in photo");
    expect(block(html, 9)).toContain("No photos from either inspection");
  });

  it("still works when one photo can't be read", async () => {
    get(i, 4).moveIn.photos.push(photo());
    get(i, 4).moveOut.photos.push(photo());
    const bad = get(i, 4).moveIn.photos[0]!.id;
    const html = await renderReport(i, async (p) => {
      if (p.id === bad) throw new Error("gone");
      return small;
    });
    expect(block(html, 4)).toContain("This move-in photo couldn’t be opened");
    expect(html.match(/<img /g)).toHaveLength(1);
  });

  it("escapes everything a person can type", async () => {
    const nasty = `</style></title><script>alert(1)</script><img src=x onerror="a"> & 'q'`;
    Object.assign(i, { unit: nasty, building: nasty, sourceFile: nasty, importNotes: [nasty] });
    for (const n of [1, 4, 12, 16, 22]) {
      const x = get(i, n);
      Object.assign(x, { name: nasty, room: nasty, ageAtMoveIn: nasty });
      x.moveIn.note = nasty;
      x.moveOut.note = nasty;
      if (n === 4) decide(x, "wear", "damage", nasty);
    }
    get(i, 26).moveOut.notCheckedReason = nasty;
    const html = await renderReport(i, readPhoto);
    expect(html).not.toMatch(/<script|<img|onerror="a"/);
    expect(html.match(/<\/style>/g)).toHaveLength(1);
    expect(html.match(/<\/title>/g)).toHaveLength(1);
    expect(words(html)).toContain(nasty);
  });

  it("needs nothing from outside and says nothing about money or blame", async () => {
    get(i, 4).moveIn.photos.push(photo());
    const html = await renderReport(i, readPhoto);
    expect(html).not.toMatch(/https?:|src="(?!data:)|<link|<script|@import/);
    expect(words(html)).not.toMatch(/\$|deposit|charge|\bcosts?\b|\bpays?\b|liable|fault|signature|%/i);
  });

  it("tells the truth when AI was off or unsure", async () => {
    for (const x of i.items) {
      x.suggestion = null;
      if (x.decision) x.decision.suggested = null;
    }
    let text = words(await renderReport(i, readPhoto));
    expect(text).toContain("No AI suggestions were used. A person chose every label in this report.");
    expect(text).toContain("The tool made no suggestion for this item.");

    decide(get(i, 2), "wear", "wear");
    get(i, 5).suggestion = suggestion(get(i, 5), null, { status: "unsure" });
    get(i, 9).suggestion = suggestion(get(i, 9), null, { status: "failed" });
    text = words(await renderReport(i, readPhoto));
    expect(text).toContain("The AI wasn’t sure about item 5 (Walls, Living room), and said so.");
    expect(text).toMatch(/The AI couldn’t help with items [\d, ]*9[\d, ]* and \d+\./);
  });

  it("calls an unfinished inspection a draft and says what is missing", async () => {
    i.finishedAt = null;
    get(i, 9).decision = null;
    Object.assign(get(i, 24).moveOut, { status: "todo", rating: null, note: "" });
    get(i, 24).decision = null;
    const html = await renderReport(i, readPhoto);
    expect(words(html)).toContain("Draft. This inspection isn’t finished: 1 item not walked yet and");
    expect(block(html, 9)).toContain("Not decided yet");
    expect(block(html, 24)).toContain("Nobody has looked at this item at move-out yet.");
  });

  it("works for a different apartment with an added room and no dates", async () => {
    const extra = structuredClone(get(i, 4));
    Object.assign(extra, { id: "new", number: 61, room: "Den", name: "Shelf", addedLater: true });
    Object.assign(i, { unit: "Unit 9", building: "", moveInDate: "", items: [...i.items.slice(0, 5), extra], rooms: ["Entrance", "Living room"] });
    const text = words(await renderReport(i, readPhoto));
    expect(text).toContain("Time between Not known, a date is missing");
    expect(text).toContain("6 items in 3 rooms");
    expect(text).toContain("Added by hand, not in the move-in file: item 61 (Shelf, Den).");
  });
});

describe("dates", () => {
  it("never shifts a day and handles odd ones", () => {
    expect(dateText("2024-09-01")).toBe("September 1, 2024");
    expect(dateText("")).toBe("Date not recorded");
    expect(dateText("spring 2024")).toBe("spring 2024");
    expect(timeBetween("2024-01-31", "2024-03-01")).toBe("1 month");
    expect(timeBetween("2024-02-20", "2024-03-01")).toBe("10 days");
    expect(timeBetween("2024-09-01", "2025-09-01")).toBe("1 year");
    expect(timeBetween("2026-01-01", "2024-01-01")).toContain("Check the dates");
  });
});

describe("the fix list for Excel", () => {
  /** Reads a CSV the way Excel does. */
  function parse(csv: string): string[][] {
    const rows = [...csv.slice(1).matchAll(/((?:"(?:[^"]|"")*",?)+)\r\n/g)].map((m) => m[1]!);
    return rows.map((r) => [...r.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1]!.replaceAll('""', '"')));
  }

  it("has the agreed columns, in the fix list's order, emergencies first", () => {
    get(i, 3).trade = "electrician";
    get(i, 7).trade = "hvac";
    const csv = fixListCsv(i);
    const [head, ...rows] = parse(csv);
    expect(csv.startsWith("\ufeff")).toBe(true);
    expect(csv.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
    expect(head).toEqual(["Urgency", "Item", "Room", "What to check", "Problem", "Move-out rating", "Label", "Trade", "Unit", "Building"]);
    expect(rows.map((r) => Number(r[1]))).toEqual(fixList(i.items).map((x) => x.number));
    expect(rows.map((r) => r[0])).toEqual(rows.map((r) => (r[5] === "1 Unsafe" ? "Emergency" : "Standard")));
    expect(rows.find((r) => r[1] === "3")).toEqual(["Emergency", "3", "Entrance", "Smoke alarm", "Alarm is gone, only the bracket is left", "1 Unsafe", "Normal wear", "Electrical", "Apartment 210", "Maple Court"]);
    expect(rows.find((r) => r[1] === "7")![7]).toBe("Heating and ventilation");
  });

  it("guards formulas, keeps quotes and accents, and flattens line breaks", () => {
    get(i, 3).moveOut.note = '=HYPERLINK("x")';
    get(i, 4).moveOut.note = "Brûlure 🔥 dite \"profonde\"\nau milieu";
    get(i, 6).moveOut.note = "-3 slats";
    get(i, 7).moveOut.note = "";
    const rows = parse(fixListCsv(i));
    const problem = (n: number) => rows.find((r) => r[1] === String(n))![4];
    expect(problem(3)).toBe(`'=HYPERLINK("x")`);
    expect(problem(4)).toBe('Brûlure 🔥 dite "profonde" au milieu');
    expect(problem(6)).toBe("'-3 slats");
    expect(problem(7)).toContain("No note was written");
    expect(rows.every((r) => r.length === 10)).toBe(true);
  });
});

describe("file names", () => {
  it("are safe on every system", () => {
    expect(reportFileName(i, "pdf")).toBe("Maple Court - Apartment 210 - Move-out report 2026-12-15.pdf");
    expect(reportFileName({ unit: "3/4: \"B\"", building: "Élan..", moveOutDate: "" }, "csv")).toBe("Élan - 3 4 B - Fix list.csv");
    expect(contentDisposition("Élan.pdf")).toBe("attachment; filename=\"Elan.pdf\"; filename*=UTF-8''%C3%89lan.pdf");
  });
});

describe("the PDF", () => {
  it("looks for a browser in the usual places on each system, CHROME_PATH first", () => {
    expect(browserPlaces("darwin", { CHROME_PATH: "/mine" })[0]).toBe("/mine");
    expect(browserPlaces("darwin", {})).toContain("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser");
    expect(browserPlaces("win32", { PROGRAMFILES: "C:\\Program Files" })).toContain("C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe");
    expect(browserPlaces("linux", { PATH: "/usr/bin" })).toContain("/usr/bin/chromium");
  });

  it("says plainly when there is no browser", async () => {
    disk.empty = true;
    try {
      const error = await renderPdf("<p>x</p>").catch((e) => e);
      expect(error).toBeInstanceOf(NoBrowserError);
      expect(error.code).toBe("no_browser");
      expect(error.message).toContain("Save as PDF");
    } finally {
      disk.empty = false;
    }
  });

  it.skipIf(!hasBrowser)("has a title, tags and a sensible size, with accents and long notes", async () => {
    const big = png(1600, 1200, true);
    for (const n of [4, 9, 20]) {
      get(i, n).moveIn.photos.push(photo(1600, 1200));
      get(i, n).moveOut.photos.push(photo(1600, 1200));
    }
    get(i, 19).moveOut.note = "Usé près de la porte 🚪. ".repeat(200);
    const pdf = await renderPdf(await renderReport(i, async () => big));
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toContain("/StructTreeRoot");
    expect(text).toMatch(/\/Title/);
    expect(text.match(/\/Type\s*\/Page\b/g)!.length).toBeGreaterThan(5);
    expect(big.length * 6).toBeGreaterThan(30e6);
    expect(pdf.length).toBeLessThan(6e6);
  }, 60_000);
});
