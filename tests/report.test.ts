import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canFinish, fingerprint, fixList } from "../shared/compare.ts";
import type { Inspection, Item, Label, Photo, Rating, Suggestion } from "../shared/types.ts";
import { readInspectionFile } from "../server/import.ts";
import { marksOf } from "../shared/map.ts";
import { contentDisposition, fixListCsv, NoBrowserError, renderPdf, renderReport, reportFileName } from "../server/report.ts";
import { browserPlaces } from "../server/report/pdf.ts";
import { FILL } from "../server/report/map.ts";
import { dateText } from "../server/report/words.ts";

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
  it("opens with the apartment, both dates, when it was entered and counts that add up", async () => {
    for (const x of i.items) if (x.moveOut.rating) x.moveOut.enteredAt = NOW;
    const html = await renderReport(i, readPhoto);
    const text = words(html), cover = text.slice(0, text.indexOf("Condition at a glance"));
    expect(html).toContain("<title>Apartment 210, Maple Court: move-out inspection report</title>");
    expect(cover).toContain("Move-out inspection report Apartment 210 Maple Court");
    expect(cover).toContain("Move-in September 1, 2024 Move-out December 15, 2026 Ratings entered December 29, 2026");
    // Better is a change too: 18 worse, 1 new mark and 1 better.
    expect(cover).toContain("20 of 26 items changed got worse 18 new mark 1 got better 1 can’t be compared 2 unsafe 2");
    expect(cover).toContain("7 rooms Changed Entrance 1 unsafe 2 Living room 4 Kitchen 4 Bathroom 5 Bedroom 3 Laundry closet 1 Balcony 1 unsafe 1");
    expect(text).toMatch(/What changed 20 .*Can’t be compared 2 .*Got better 1 .*Unchanged 4 /);
    expect(text).toContain("18 Normal wear From everyday use or age 1 Damage Caused by the tenant beyond everyday use 0 Maintenance Something the landlord needs to fix");
  });

  it("puts unsafe items first, and only there", async () => {
    const text = words(await renderReport(i, readPhoto));
    const urgent = text.slice(text.indexOf("Urgent 2"), text.indexOf("What changed 20"));
    expect(urgent).toContain("Smoke alarm Unsafe Normal wear");
    expect(urgent).toContain("Alarm is gone, only the bracket is left");
    expect(urgent).toContain("Loose, moves when you lean on it");
    expect(urgent).not.toContain("Cabinets");
  });

  it("ends with the fix list, unsafe first, and what nobody could check", async () => {
    const html = await renderReport(i, readPhoto);
    const last = html.slice(html.lastIndexOf("<section"));
    const text = words(last);
    expect(text).toContain("Fix before the next tenant 13 Apartment 210, Maple Court");
    const rows = [...last.matchAll(/<td class="what"><b>(.*?)<\/b><span>(.*?)<\/span>/g)].map((m) => `${m[1]}, ${m[2]}`);
    expect(rows).toEqual([...fixList(i.items), get(i, 26)].map((x) => `${x.name}, ${x.room}`));
    expect(text.indexOf("Unsafe, fix first")).toBeLessThan(text.indexOf("Smoke alarm"));
    expect(text).toContain("Still to check Floor Balcony Covered in snow, not checked");
    // The label is about why it changed. Whoever comes to fix it doesn't need it.
    expect(text).not.toMatch(/Normal wear|Damage/);
  });

  it("keeps the walking order in the fix list for an item added later", async () => {
    const late = structuredClone(get(i, 6));
    Object.assign(late, { id: "late", number: 61, name: "Shelf", addedLater: true });
    i.items.push(late);
    const html = await renderReport(i, readPhoto);
    const rows = [...html.matchAll(/<td class="what"><b>(.*?)<\/b>/g)].map((m) => m[1]);
    expect(rows.indexOf("Shelf")).toBe(rows.indexOf("Baseboard heater") + 1);
  });

  it("never says nothing was found about items nobody saw", async () => {
    for (const x of i.items) {
      Object.assign(x.moveOut, { status: "not_checked", rating: null, note: "", notCheckedReason: "Tenant had changed the lock", photos: [] });
      Object.assign(x, { decision: null, suggestion: null });
      if (x.moveIn.rating === null) x.moveIn.rating = 4;
      x.moveIn.note = "";
    }
    const text = words(await renderReport(i, readPhoto));
    expect(text).toContain("Nobody could check anything at move-out, so this report can’t say if anything changed.");
    expect(text).toContain("The same reason for all 26: Tenant had changed the lock");
    expect(text).toContain("Nothing on the list yet, but 26 items have no move-out rating.");
    expect(text).not.toMatch(/nothing got worse|no item was rated unsafe|nothing was rated|a person chose every label/i);
  });

  it("says nothing got worse only about what was compared", async () => {
    for (const x of i.items) {
      if (x.moveIn.rating && x.moveOut.rating) Object.assign(x.moveOut, { rating: x.moveIn.rating, note: "" });
      Object.assign(x, { decision: null, suggestion: null });
    }
    let text = words(await renderReport(i, readPhoto));
    expect(text).toContain("Nothing got worse among the 24 items that could be compared.");
    i.items = i.items.filter((x) => x.moveIn.rating && x.moveIn.rating > 2 && x.moveOut.rating);
    text = words(await renderReport(i, readPhoto));
    expect(text).toContain("Nothing got worse.");
    expect(text).toContain("Nothing was rated poor or unsafe, and nothing was labelled maintenance.");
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
    expect(block(html, 13)).toContain("Flooring, vinyl Maintenance ");
    expect(block(html, 13)).toContain("Changed by a person: the tool had suggested Normal wear.");
    expect(block(html, 13)).toContain("Their note: The coating has lifted.");
    expect(block(html, 2)).toContain("Walls Normal wear ");
    expect(block(html, 2)).not.toContain("Changed by a person");
    expect(words(html)).toContain("AI suggested labels. A person chose every one and changed 1. 1 got better. 2 are under Urgent.");
  });

  it("leaves a person's own words exactly as they were typed", async () => {
    decide(get(i, 9), "damage", "damage");
    get(i, 9).moveOut.note = "Door's gone";
    const html = await renderReport(i, readPhoto);
    expect(block(html, 9)).toContain("Cabinets Damage ");
    expect(block(html, 9)).toContain("Door's gone");
  });

  it("says a new mark with the same rating is just that", async () => {
    const html = await renderReport(i, readPhoto);
    expect(block(html, 16)).toContain("Same rating, new mark.");
    expect(block(html, 16)).toContain("Damage");
  });

  it("treats a mark that turned out to be old as unchanged, and keeps the note", async () => {
    decide(get(i, 16), "damage", null, "It shows in the move-in photo.");
    const html = await renderReport(i, readPhoto);
    expect(block(html, 16)).not.toMatch(/Damage|Changed by a person/);
    expect(words(html)).toContain("A person found no new mark. It shows in the move-in photo.");
    expect(words(html)).toContain("Unchanged 5 ");
  });

  it("never labels an item that can't be compared, even if an old decision is still attached", async () => {
    get(i, 22).decision = { label: "damage", suggested: "damage", note: "", at: NOW };
    const html = await renderReport(i, readPhoto);
    expect(words(html)).toContain("Can’t be compared 2 A rating is missing, so there is no label.");
    expect(block(html, 22)).not.toContain("Damage");
    expect(block(html, 22)).toMatch(/Not rated Not checked, boxes in the way .*There is nothing to compare it with/);
    expect(block(html, 26)).toContain("Covered in snow, not checked");
    expect(block(html, 26)).toContain("Go back and check it, then add a rating.");
  });

  it("shows an item that got better without a label", async () => {
    const html = await renderReport(i, readPhoto);
    expect(words(html)).toContain("Got better 1");
    expect(block(html, 12)).not.toMatch(/Normal wear|Damage|Maintenance/);
    expect(block(html, 12)).toContain("New one put in by the landlord in May 2026");
  });

  it("dates both photos and names the missing side", async () => {
    get(i, 4).moveIn.photos.push(photo());
    get(i, 4).moveOut.photos.push(photo(), photo());
    get(i, 17).moveOut.photos.push(photo());
    const html = await renderReport(i, readPhoto);
    expect(html.match(/<img /g)).toHaveLength(4);
    expect(block(html, 4)).toContain("Move-in September 1, 2024");
    expect(block(html, 4)).toContain("Move-out December 15, 2026");
    expect(block(html, 4)).toContain("Added to the record December 29, 2026");
    expect(block(html, 4)).toContain("Move-out photo 2. Added to the record December 29, 2026");
    expect(block(html, 17)).toContain("No move-in photo");
    expect(block(html, 9)).toContain("No photos");
  });

  it("gives every photo the same size when one side has more, and keeps equal sides in two columns", async () => {
    get(i, 4).moveIn.photos.push(photo());
    get(i, 4).moveOut.photos.push(photo(), photo());
    get(i, 9).moveIn.photos.push(photo());
    get(i, 9).moveOut.photos.push(photo());
    const html = await renderReport(i, readPhoto);
    const shots = (n: number) => new RegExp(`id="item-${n}">[\\s\\S]*?class="shots ([^"]*)"`).exec(html)![1];
    expect(shots(4)).toBe("spread");
    expect(shots(9)).toBe("");
    expect(block(html, 4)).toMatch(/Move-in photo\. .*Move-out photo 1\. .*Move-out photo 2\. /);
  });

  it("names the rooms with the most to see on the cover of a big place, and counts the others", async () => {
    for (let n = 0; n < 12; n++) i.items.push({ ...structuredClone(get(i, 1)), id: `more-${n}`, number: 100 + n, room: `Spare room ${n + 1}` });
    const text = words(await renderReport(i, readPhoto)), cover = text.slice(0, text.indexOf("Condition at a glance"));
    expect(cover).toContain("19 rooms Changed Entrance 1 unsafe 2");
    expect(cover).toContain("Balcony 1 unsafe 1");
    expect(cover).toContain("and 11 more rooms");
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
    const text = words(await renderReport(i, readPhoto));
    expect(text).toContain("A person chose every label.");
    expect(text).not.toMatch(/AI suggested|the tool/i);

    decide(get(i, 2), "wear", "wear");
    get(i, 5).suggestion = suggestion(get(i, 5), null, { status: "unsure" });
    get(i, 9).suggestion = suggestion(get(i, 9), null, { status: "failed" });
    const html = await renderReport(i, readPhoto);
    expect(block(html, 5)).toContain("The tool wasn’t sure. A person decided.");
    expect(block(html, 9)).not.toMatch(/the tool/i);
    expect(words(html)).toContain("AI suggested labels. A person chose every one.");
  });

  it("calls an unfinished inspection a draft and says what is missing", async () => {
    i.finishedAt = null;
    get(i, 9).decision = null;
    Object.assign(get(i, 24).moveOut, { status: "todo", rating: null, note: "" });
    get(i, 24).decision = null;
    const html = await renderReport(i, readPhoto);
    expect(words(html)).toContain("Draft. This inspection isn’t finished: 1 item not walked yet and");
    expect(block(html, 9)).toContain("Not decided yet");
    expect(words(html)).toMatch(/Nobody has looked here at move-out yet\. Move-in .* Washer and dryer Laundry closet/);
    expect(words(html)).not.toMatch(/A person chose every/);
  });

  it("works for a different apartment with an added room and no dates", async () => {
    const extra = structuredClone(get(i, 4));
    Object.assign(extra, { id: "new", number: 61, room: "Den", name: "Shelf", addedLater: true });
    Object.assign(i, { unit: "Unit 9", building: "", moveInDate: "", items: [...i.items.slice(0, 5), extra], rooms: ["Entrance", "Living room"] });
    const text = words(await renderReport(i, readPhoto));
    expect(text).toContain("Move-in Date not recorded");
    expect(text).toContain("of 6 items changed");
    expect(text).toContain("3 rooms Changed");
    expect(text).toMatch(/Shelf .*Den .*Added by hand, not in the move-in file/);
  });
});

describe("dates", () => {
  it("never shifts a day and handles odd ones", () => {
    expect(dateText("2024-09-01")).toBe("September 1, 2024");
    expect(dateText("")).toBe("Date not recorded");
    expect(dateText("spring 2024")).toBe("spring 2024");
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

describe("the room map", () => {
  it("has the number of every marked item, links to it, and says the layout is an example", async () => {
    const page = await renderReport(i, readPhoto);
    const map = /<svg class="map"[\s\S]*?<\/svg>/.exec(page)![0];
    const numbers = [...map.matchAll(/href="#item-(\d+)"/g)].map((m) => Number(m[1]));
    expect(numbers).toEqual(marksOf(i.items).map((m) => m.item.number));
    for (const n of numbers) expect(page).toContain(`id="item-${n}"`);
    expect(words(page)).toContain("The layout is an example, not the real one.");
  });
  it("shares its colours with the labels, and the words on them can be read", async () => {
    const light = (hex: string) => [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, n) => sum + c * [0.2126, 0.7152, 0.0722][n]!, 0);
    const page = await renderReport(i, readPhoto);
    const ink = /--ink: (#[0-9a-f]{6})/.exec(page)![1]!;
    for (const label of ["damage", "maintenance", "wear"] as const) {
      expect(page).toContain(`--${label}: ${FILL[label]};`);
      expect((light(FILL[label]) + 0.05) / (light(ink) + 0.05)).toBeGreaterThan(4.5);
    }
    expect(page).toContain(".tag:is(.wear, .damage, .maintenance) { color: var(--ink); background: var(--label); }");
  });
  it("brings both of its fonts along", async () => {
    const page = await renderReport(i, readPhoto);
    for (const family of ["Figtree Report", "Newsreader Report"]) expect(page).toContain(`@font-face { font-family: "${family}"`);
  });
  it("is left out when nothing is marked", async () => {
    i.items = [get(i, 1)];
    expect(await renderReport(i, readPhoto)).not.toContain('class="map"');
  });
});

it("says so when a photo’s own file names AI, and never calls one real", async () => {
  get(i, 4).moveOut.photos = [{ ...photo(1600, 1200), origin: { found: "ai", by: "ChatGPT" } }, { ...photo(1600, 1200), origin: { found: "none", by: "" } }];
  const page = words(await renderReport(i, readPhoto));
  expect(page.match(/This file says it was made with AI \(ChatGPT\)/g)).toHaveLength(1);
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
    expect(browserPlaces("linux", { PATH: "/usr/bin" }).map((p) => p.replaceAll("\\", "/"))).toContain("/usr/bin/chromium");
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
