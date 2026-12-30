import ExcelJS from "exceljs";
import { plural } from "../shared/compare.ts";
import type { Inspection, Item, Rating } from "../shared/types.ts";
import { MOVE_OUT_IS_WALKED, MOVE_OUT_SHEET_LEFT } from "./notes.ts";
import { directionOf, meaningOfWord, readScale, type Scale } from "./scale.ts";
import { Problem, newId } from "./store.ts";

/**
 * Reads the move-in record out of an Excel file. Columns are found by their heading, never by position.
 * Anything odd is either refused with a reason or loaded and listed in importNotes. Nothing is guessed quietly.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ITEMS = 1000;
const HEADING_ROWS = 30; // how far down the headings can start

type Field = "number" | "room" | "name" | "age" | "rating" | "note";
type Sheet = ExcelJS.Worksheet;
interface Column {
  col: number;
  heading: string;
}
interface Table {
  sheet: Sheet;
  headingRow: number;
  columns: Partial<Record<Field, Column>>;
  /** Two columns that could both be the rating. */
  unclearRating: string[];
  notUsed: Column[];
}

export type Imported = Pick<Inspection, "unit" | "building" | "moveInDate" | "moveOutDate" | "sourceFile" | "rooms" | "items" | "importNotes" | "recordOnlyNotes">;

export async function readInspectionFile(data: Buffer, fileName: string): Promise<Imported> {
  const book = await openBook(data);
  const { table, notes } = findMoveIn(book);
  const first = book.worksheets[0]!;
  const moveOut = moveOutLeft(book, table);
  const about = readCover(first, first === table.sheet ? table.headingRow : (readHeadings(first)?.headingRow ?? Infinity));
  refuseSeveral(table, about.facts.unit);
  const turned = mustTurn(book, table);
  const { items, rooms, notes: rowNotes } = readItems(table, turned);
  return {
    ...about.facts,
    sourceFile: fileName.split(/[\\/]/).pop()!.trim().slice(0, 200),
    rooms,
    items,
    importNotes: [...notes, ...(turned ? [TURNED] : []), ...rowNotes, ...about.notes, ...(moveOut.length ? [MOVE_OUT_IS_WALKED] : [])],
    recordOnlyNotes: moveOut,
  };
}

async function openBook(data: Buffer): Promise<ExcelJS.Workbook> {
  if (data.length === 0) throw new Problem("This file is empty. Choose the Excel file with the move-in inspection.");
  if (data.length > MAX_FILE_BYTES) throw new Problem("This file is bigger than 10 MB. Remove any pictures from it and load it again.", 413);
  if (data.length >= 4 && data.readUInt32BE(0) === 0xd0cf11e0)
    throw new Problem("This is an older Excel file (.xls) or it has a password. Open it in Excel, save it as .xlsx without a password, and load that one.");
  if (data.toString("latin1", 0, 2) !== "PK") throw new Problem("This isn’t an Excel file. Choose a file that ends in .xlsx.");
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(data as unknown as ArrayBuffer);
  } catch {
    throw new Problem("This file couldn’t be opened as an Excel workbook. Open it in Excel, save it again as .xlsx, and load the new copy.");
  }
  if (book.worksheets.length === 0) throw new Problem("There are no sheets in this file. Choose the Excel file with the move-in inspection.");
  return book;
}

// ---- Finding the sheet and its columns ----

const words = (text: string) => text.toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}#]+/gu, " ").trim();
const MOVE_IN = /\b(?:move|moved|moving|check) ?in\b/;
const MOVE_OUT = /\b(?:move|moved|moving|check) ?out\b/;
const isMoveIn = (s: Sheet) => MOVE_IN.test(words(s.name)) && !MOVE_OUT.test(words(s.name));
const isMoveOut = (s: Sheet) => MOVE_OUT.test(words(s.name)) && !MOVE_IN.test(words(s.name));

/** Best match first. Checked against the heading in lower case, without punctuation or the words "move-in". */
const HEADINGS: [Field, RegExp[]][] = [
  ["note", [/^notes?$/, /\bnotes?$/, /^(?:comments?|remarks?|observations?|details)$/, /\b(?:comments?|remarks?)$/]],
  ["number", [/^(?:item )?(?:no|nr|num|number|#)$/, /^(?:item )?id$/]],
  ["name", [/^(?:what to (?:check|inspect)|item (?:name|description))$/, /^(?:check|element|feature|component|fixture)$/, /^(?:description|what)$/]],
  ["room", [/^room(?: name)?$/, /^(?:room (?:or )?area|area (?:or )?room)$/, /^(?:area|location|space)$/]],
  ["age", [/^age\b/, /^how old\b/]],
  ["rating", [/^ratings?\b/, /\brating$/, /^(?:score|condition|grade)\b/]],
];
const ITEM = /^items?$/;
const NEEDED: { field: Field; say: string; example: string }[] = [
  { field: "room", say: "the room", example: "Room" },
  { field: "name", say: "what to check", example: "What to check" },
  { field: "rating", say: "the rating", example: "Rating (1 to 5)" },
];

function classify(heading: string): { field: Field; rank: number } | null {
  const plain = words(heading);
  if (MOVE_OUT.test(plain)) return null;
  const bare = plain.replace(new RegExp(`(?:\\b(?:at|on) )?${MOVE_IN.source}`, "g"), " ").replace(/\s+/g, " ").trim();
  for (const [field, patterns] of HEADINGS) {
    const rank = patterns.findIndex((p) => p.test(bare));
    if (rank >= 0) return { field, rank };
  }
  return null;
}

/** The row that looks most like headings, and what each column is for. */
function readHeadings(sheet: Sheet): Table | null {
  let best: Table | null = null;
  for (let row = 1; row <= Math.min(sheet.rowCount, HEADING_ROWS); row++) {
    const table = readHeadingRow(sheet, row);
    const found = Object.keys(table.columns).length;
    if (found >= 2 && found > Object.keys(best?.columns ?? {}).length) best = table;
  }
  return best;
}

function readHeadingRow(sheet: Sheet, row: number): Table {
  const headings: Column[] = [];
  sheet.getRow(row).eachCell((_, col) => {
    const heading = valueAt(sheet, row, col);
    if (heading) headings.push({ col, heading });
  });
  const candidates = new Map<Field, (Column & { rank: number })[]>();
  for (const h of headings) {
    const is = classify(h.heading);
    if (is) candidates.set(is.field, [...(candidates.get(is.field) ?? []), { ...h, rank: is.rank }].sort((a, b) => a.rank - b.rank));
  }
  const columns: Table["columns"] = {};
  for (const [field, [first]] of candidates) columns[field] = { col: first!.col, heading: first!.heading };

  // "Item" is a number in some files and the name of the thing in others, so the cells under it decide.
  const item = headings.find((h) => ITEM.test(words(h.heading)));
  if (item) {
    const holds = holdsNumbers(sheet, item.col, row) ? "number" : "name";
    if (holds === "name" && candidates.get("name")?.[0]?.rank !== 0) columns.name = item;
    else if (holds === "number") columns.number ??= item;
  }

  const ratings = candidates.get("rating") ?? [];
  const used = new Set(Object.values(columns).map((c) => c.col));
  return {
    sheet,
    headingRow: row,
    columns,
    unclearRating: ratings.length > 1 && ratings[0]!.rank === ratings[1]!.rank ? ratings.map((r) => r.heading) : [],
    notUsed: headings.filter((h) => !used.has(h.col)),
  };
}

function holdsNumbers(sheet: Sheet, col: number, headingRow: number): boolean {
  let numbers = 0;
  let texts = 0;
  for (const row of rowsAfter(sheet, headingRow)) {
    const text = valueAt(sheet, row, col);
    if (/\d/.test(text) && text.length <= 6) numbers++;
    else if (text) texts++;
  }
  return numbers >= texts;
}

const missingFrom = (t: Table | null) => NEEDED.filter((n) => !t?.columns[n.field]);

function findMoveIn(book: ExcelJS.Workbook): { table: Table; notes: string[] } {
  const all = book.worksheets.map((sheet) => ({ sheet, table: readHeadings(sheet) }));
  const complete = (list: typeof all) => list.filter((s) => s.table && missingFrom(s.table).length === 0);
  const named = all.filter((s) => isMoveIn(s.sheet));
  const others = all.filter((s) => !isMoveOut(s.sheet) && !isMoveIn(s.sheet));

  const usable = named.length ? complete(named) : complete(others);
  if (usable.length > 1) {
    throw new Problem(`More than one sheet could be the move-in record: ${list(usable.map((s) => `“${s.sheet.name}”`))}. ${named.length ? "Keep only one of them" : "Name the right one “Move-in”"} and load the file again.`);
  }
  if (usable.length === 0) {
    if (!named.length && all.every((s) => isMoveOut(s.sheet) || !s.table) && all.some((s) => isMoveOut(s.sheet)))
      throw new Problem("This file only has a move-out sheet. Load the file with the move-in record.");
    const closest = named[0] ?? others.filter((s) => s.table).sort((a, b) => missingFrom(a.table).length - missingFrom(b.table).length)[0];
    if (!closest)
      throw new Problem("No move-in record was found in this file. It needs a sheet with the headings Room, What to check and Rating.");
    const missing = missingFrom(closest.table);
    throw new Problem(
      `The “${closest.sheet.name}” sheet has no column for ${list(missing.map((m) => m.say))}. Add ${missing.length === 1 ? "the heading" : "the headings"} ${list(missing.map((m) => `“${m.example}”`))} and load the file again.`,
    );
  }

  const table = usable[0]!.table!;
  if (table.unclearRating.length)
    throw new Problem(`The “${table.sheet.name}” sheet has more than one rating column: ${list(table.unclearRating.map((h) => `“${h}”`))}. Keep only the move-in rating and load the file again.`);

  const notes: string[] = [];
  if (!named.length && book.worksheets.length > 1) notes.push(`No sheet is called “Move-in”, so the “${table.sheet.name}” sheet was used.`);
  const absent = [!table.columns.age && "the age at move-in", !table.columns.note && "notes"].filter((x): x is string => Boolean(x));
  if (absent.length) notes.push(`The file has no column for ${list(absent)}, so ${absent.length === 1 && absent[0] !== "notes" ? "that is" : "those are"} blank.`);
  if (!table.columns.number) notes.push("The file has no item numbers, so the items were numbered in order.");
  const extra = table.notUsed.filter((c) => !isMoveOutColumn(c) && columnHasData(table, c.col));
  if (extra.length) notes.push(`${extra.length === 1 ? "One column wasn’t" : "Some columns weren’t"} loaded: ${list(extra.map((c) => `“${c.heading}”`))}.`);
  return { table, notes };
}

const columnHasData = (table: Table, col: number) => rowsAfter(table.sheet, table.headingRow).some((row) => valueAt(table.sheet, row, col));

const isMoveOutColumn = (c: Column) => MOVE_OUT.test(words(c.heading));

/** Everything about the move-out that the file has and this tool doesn't read. */
function moveOutLeft(book: ExcelJS.Workbook, used: Table): string[] {
  const filled = book.worksheets.filter(isMoveOut).some((sheet) => {
    const table = readHeadings(sheet);
    return table?.columns.rating && columnHasData(table, table.columns.rating.col);
  });
  const columns = used.notUsed.filter((c) => isMoveOutColumn(c) && columnHasData(used, c.col)).map((c) => `“${c.heading}”`);
  return [
    ...(filled ? [MOVE_OUT_SHEET_LEFT] : []),
    ...(columns.length ? [`The file also has ${columns.length === 1 ? "a move-out column" : "move-out columns"}: ${list(columns)}. ${columns.length === 1 ? "It wasn’t" : "They weren’t"} loaded, because the move-out is entered during the walk.`] : []),
  ];
}

// ---- One apartment at a time ----

const UNIT_COLUMN = /^(unit|apartment|apt|suite|flat) ?(?:(?:no|nr|num|number|id|name|#) ?)*$/;
const BUILDING_COLUMN = /^(?:building|property|complex|address)(?: name| address)?$/;
/** "Unit" can also head a column of cupboards or measures, so its cells have to look like an apartment: 210, 4B, C, Basement. */
const LIKE_A_UNIT = /\d|^[a-z]$|\b(?:basement|main|upper|lower|front|rear|side|ground|top|garden|attic|penthouse|ph)\b/;
const A_MEASURE = /^[\d ]*(?:sq ?(?:ft|m)|m2|ft2|lf|ft|in|cm|mm|m|ea|each|pcs?|pieces?|sets?|pairs?)$/;

/** Several homes in one sheet would load as one, with every room holding all of them. */
function refuseSeveral(table: Table, coverUnit: string) {
  const found = apartmentsIn(table, coverUnit);
  if (found.names.length < 2) return;
  const shown = found.names.length > 6 ? `${found.names.slice(0, 5).join(", ")} and ${found.names.length - 5} more` : list(found.names);
  throw new Problem(`This file has ${found.names.length} ${found.what}: ${shown}. Load one at a time: make a copy of the file, keep only one ${found.what.slice(0, -1)}’s rows in it, and load the copy.`);
}

function apartmentsIn(table: Table, coverUnit: string): { what: "apartments" | "buildings"; names: string[] } {
  const { sheet, headingRow, columns, notUsed } = table;
  const column = (pattern: RegExp) => notUsed.find((c) => pattern.test(words(c.heading)));
  const unitColumn = column(UNIT_COLUMN);
  const anyValue = unitColumn && !/^unit/.test(words(unitColumn.heading));
  const buildingColumn = column(BUILDING_COLUMN);

  const inColumn = new Names();
  const buildings = new Names();
  const inBoth = new Names();
  const inHeadings = new Names();
  const inRooms = new Names();
  let unit = "";
  let building = "";
  let under = coverUnit;
  for (const row of rowsAfter(sheet, headingRow)) {
    const heading = unitHeading(sheet, row);
    if (heading) under = heading;
    if (heading || !(["name", "rating", "note"] as const).some((f) => columns[f] && valueAt(sheet, row, columns[f].col))) continue;

    // Many files write the apartment on its first row only, so a blank cell belongs to the one above.
    const given = unitColumn ? bareUnit(valueAt(sheet, row, unitColumn.col)) : "";
    if (given && (anyValue || (LIKE_A_UNIT.test(words(given)) && !A_MEASURE.test(words(given))))) unit = given;
    building = (buildingColumn && valueAt(sheet, row, buildingColumn.col)) || building;
    const room = columns.room ? findUnits(valueAt(sheet, row, columns.room.col)).find((u) => u.at === 0) : undefined;
    inColumn.add(unit);
    buildings.add(building);
    if (unit && building) inBoth.add(`${unit} (${building})`);
    inHeadings.add(bareUnit(under));
    if (room) inRooms.add(bareUnit(room.unit));
  }
  const units = [buildings.all.length > 1 ? inBoth : inColumn, inColumn, inHeadings, inRooms].find((n) => n.all.length > 1);
  if (units) return { what: "apartments", names: units.all };
  return { what: "buildings", names: buildings.all };
}

/** Different names in the order they first appear. Case, spaces and punctuation don't make a new one. */
class Names {
  private byKey = new Map<string, string>();
  add(name: string) {
    const key = words(name).replace(/ /g, "");
    if (key && !this.byKey.has(key)) this.byKey.set(key, name);
  }
  get all() {
    return [...this.byKey.values()];
  }
}

const bareUnit = (text: string) => text.replace(/^\s*(?:apartment|apt|unit|suite|flat)\b[\s.:#]*(?:(?:no|number)\b[\s.:#]*)?/i, "").trim();

/** "Apartment 211" on a row of its own, above the rows it belongs to. */
function unitHeading(sheet: Sheet, row: number): string {
  const texts: string[] = [];
  sheet.getRow(row).eachCell((_, col) => {
    const text = valueAt(sheet, row, col);
    if (text) texts.push(text);
  });
  const unit = texts.length === 1 ? findUnits(texts[0]!).find((u) => u.at === 0) : undefined;
  return unit && /^\s*(?:$|at\b|[,:;|()–—-])/.test(texts[0]!.slice(unit.length)) ? unit.unit : "";
}

// ---- Which way the ratings run ----

const TURNED = "In this file 1 is excellent and 5 is unsafe. Here 5 is excellent and 1 is unsafe, so every move-in rating was turned around: a 1 in the file is a 5 here, and a 2 is a 4.";

/**
 * True when the file's own key is ours the other way round, word for word. Then nothing has to be guessed.
 * Any other scale where a low number is good is refused, because its words don't say which of our ratings each one is.
 */
function mustTurn(book: ExcelJS.Workbook, table: Table): boolean {
  const key = readScale(book.worksheets.flatMap((sheet) => explanations(sheet, table)));
  const scale = key.runs === "unsaid" ? scaleInWords(table) : key;
  if (scale.runs === "both")
    throw new Problem(`This file says two different things about its ratings: “${scale.quotes[0]}” and “${scale.quotes[1]}”. Here 5 is the best and 1 is unsafe. Make the file say the same everywhere, and load it again.`);
  if (scale.runs !== "down") return false;
  if (scale.sameWords) return true;
  throw new Problem(`In this file a lower number is better: it says “${scale.quote}”. Here 5 is the best and 1 is unsafe. Change the ratings and that wording in Excel so that 5 is the best, and load the file again.`);
}

/** Covers, keys and headings, one text for each row. Rows about an item are left out, so a note is never taken for the key. */
function explanations(sheet: Sheet, used: Table): string[] {
  const table = sheet === used.sheet ? used : readHeadings(sheet);
  const isInspection = table && (sheet === used.sheet || isMoveOut(sheet) || Object.keys(table.columns).length > 2);
  const texts: string[] = [];
  let above = new Map<number, string>();
  sheet.eachRow((_, row) => {
    const cells = new Map<number, string>();
    sheet.getRow(row).eachCell((_, col) => {
      const text = valueAt(sheet, row, col);
      if (text) cells.set(col, text);
    });
    if (isInspection && row > table.headingRow && cells.size > 1) return;
    texts.push([...cells.values()].join(" | "));
    // A key can also run across: the numbers in one row and their words in the next.
    const across = [...cells].flatMap(([col, text]) => (above.has(col) ? [`${above.get(col)} | ${text}`] : []));
    if (across.length > 1) texts.push(...across);
    above = cells;
  });
  return texts;
}

/** Some files have a second column that says each rating in words. */
function scaleInWords(table: Table): Scale {
  const { sheet, headingRow, columns, notUsed } = table;
  for (const column of notUsed.filter((c) => classify(c.heading)?.field === "rating")) {
    const said = rowsAfter(sheet, headingRow).flatMap((row) => {
      const number = toRating(valueAt(sheet, row, columns.rating!.col));
      const meaning = meaningOfWord(valueAt(sheet, row, column.col));
      return number && meaning ? [{ number, ...meaning, quote: `${number}” beside “${valueAt(sheet, row, column.col)}` }] : [];
    });
    const scale = directionOf(said);
    // People aren't consistent, so it only counts when no row says otherwise.
    if (scale.runs === "down") return { ...scale, sameWords: false };
  }
  return { runs: "unsaid" };
}

// ---- Reading the rows ----

function readItems(table: Table, turned: boolean): { items: Item[]; rooms: string[]; notes: string[] } {
  const { sheet, headingRow, columns } = table;
  const rooms: string[] = [];
  const items: (Item & { wanted: string })[] = [];
  const skipped: string[] = [];
  const oddRatings: { item: Item; value: string }[] = [];
  const borrowedRoom: Item[] = [];
  const noRoom: Item[] = [];
  const noName: Item[] = [];
  let ratingsGiven = 0;
  let lastRoom = "";

  const roomCalled = (name: string) => {
    const known = rooms.find((r) => r.toLowerCase() === name.toLowerCase());
    if (!known) rooms.push(name);
    return known ?? name;
  };

  for (const row of rowsAfter(sheet, headingRow)) {
    const read = (field: Field) => (columns[field] ? valueAt(sheet, row, columns[field].col) : "");
    const oneLine = (field: Field) => read(field).replace(/\s+/g, " ");
    const name = oneLine("name");
    const givenRoom = oneLine("room");
    const rating = read("rating");
    const note = read("note");

    if (!name && !rating && !note) {
      // Not an item. A room on its own is a heading for the rows under it.
      if (givenRoom) lastRoom = givenRoom;
      const text = [read("number"), givenRoom, read("age")].filter(Boolean);
      const onlyNumber = text.length === 1 && /^\d+$/.test(text[0]!);
      if (text.length && !givenRoom && !onlyNumber) skipped.push(`row ${row} (“${text.join(", ")}”)`);
      continue;
    }

    if (givenRoom) lastRoom = givenRoom;
    const age = oneLine("age");
    const item: Item & { wanted: string } = {
      id: newId(),
      number: 0,
      wanted: oneLine("number"),
      room: roomCalled(lastRoom || "Room not given"),
      name: name || "Unnamed item",
      ageAtMoveIn: /^\d+(\.\d+)?$/.test(age) && /\byears?\b/.test(words(columns.age!.heading)) ? `${age} ${plural(Number(age), "year")}` : age,
      moveIn: { rating: null, note, photos: [] },
      moveOut: { rating: null, note: "", photos: [], status: "todo", notCheckedReason: "", via: null, enteredAt: null },
      addedLater: false,
      suggestion: null,
      photoCheck: null,
      decision: null,
      trade: null,
      updatedAt: "",
    };
    items.push(item);
    if (items.length > MAX_ITEMS) throw new Problem(`The “${sheet.name}” sheet has more than ${MAX_ITEMS} items. Split it into one file for each apartment.`);

    if (!name) noName.push(item);
    if (!givenRoom) (lastRoom ? borrowedRoom : noRoom).push(item);
    if (rating) {
      ratingsGiven++;
      const given = toRating(rating);
      item.moveIn.rating = given && turned ? ((6 - given) as Rating) : given;
      if (item.moveIn.rating === null) oddRatings.push({ item, value: rating });
    }
  }

  if (items.length === 0) throw new Problem(`The “${sheet.name}” sheet has headings but no items under them. Fill it in and load the file again.`);
  if (ratingsGiven > 0 && oddRatings.length === ratingsGiven)
    throw new Problem(`None of the ratings on the “${sheet.name}” sheet is a whole number from 1 to 5. The first one says “${short(oddRatings[0]!.value)}”. Change them in Excel and load the file again.`);

  const notes = numberItems(items, Boolean(columns.number));
  const say = (i: Item) => `item ${i.number} (${i.room}, ${i.name})`;
  if (ratingsGiven === 0) notes.push("None of the items has a move-in rating, so nothing can be compared.");
  if (oddRatings.length)
    notes.push(`These move-in ratings aren’t a whole number from 1 to 5, so they were left blank: ${list(oddRatings.map((o) => `${say(o.item)} says “${short(o.value)}”`))}.`);
  if (borrowedRoom.length)
    notes.push(`${capital(list(borrowedRoom.map((i) => `item ${i.number}`)))} had no room, so ${borrowedRoom.length === 1 ? "it was" : "they were"} put in the room above: ${list([...new Set(borrowedRoom.map((i) => i.room))])}.`);
  if (noRoom.length) notes.push(`${capital(list(noRoom.map((i) => `item ${i.number}`)))} had no room. Look under “Room not given”.`);
  if (noName.length) notes.push(`${capital(list(noName.map((i) => `item ${i.number} (${i.room})`)))} didn’t say what to check. Look for “Unnamed item”.`);
  if (skipped.length) notes.push(`Skipped because ${skipped.length === 1 ? "it isn’t an item" : "they aren’t items"}: ${list(skipped)}.`);
  return { items: items.map(({ wanted: _, ...item }) => item), rooms, notes };
}

/** Keeps the file's own numbers. A repeated or unreadable one gets the next free number, and a note says so. */
function numberItems(items: (Item & { wanted: string })[], hasColumn: boolean): string[] {
  const taken = new Map<number, Item>();
  const clash: { item: Item; first?: Item }[] = [];
  for (const item of items) {
    const wanted = /^#?\d{1,6}$/.test(item.wanted) ? Number(item.wanted.replace("#", "")) || null : null;
    const first = wanted === null ? undefined : taken.get(wanted);
    if (wanted === null || first) clash.push({ item, first });
    else taken.set((item.number = wanted), item);
  }
  let next = Math.max(0, ...taken.keys());
  for (const c of clash) c.item.number = ++next;
  if (!hasColumn) return [];
  const repeated = clash.flatMap(({ item, first }) =>
    first ? [`Two items are numbered ${first.number}: ${first.name} (${first.room}) and ${item.name} (${item.room}). Both were loaded, and the second is now item ${item.number}.`] : [],
  );
  const unreadable = clash.filter((c) => !c.first).map(({ item }) => `${item.name} (${item.room}) is now item ${item.number}`);
  return unreadable.length ? [...repeated, `These had no whole number in the item column, so they got the next free one: ${list(unreadable)}.`] : repeated;
}

/** 5, "5" and 5.0 are ratings. 0, 7, 4.5, "Good" and "4/5" are not, and nothing is read into them. */
function toRating(text: string): Rating | null {
  const whole = /^([1-5])(?:\.0+)?$/.exec(text);
  return whole ? (Number(whole[1]) as Rating) : null;
}

// ---- Cells ----

/** Only rows with something in them. A formatted sheet can claim a million rows. */
function rowsAfter(sheet: Sheet, headingRow: number): number[] {
  const rows: number[] = [];
  sheet.eachRow((_, row) => void (row > headingRow && rows.push(row)));
  return rows;
}

function valueAt(sheet: Sheet, row: number, col: number): string {
  const cell = sheet.getRow(row).getCell(col);
  // A cell merged across columns belongs to its first column only. Merged down, every row has the value.
  if (cell.isMerged && Number(cell.master.col) !== col) return "";
  return cellText(cell);
}

function cellText(cell: ExcelJS.Cell): string {
  return textOf(cell.value).replace(/\u00a0/g, " ").trim();
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value !== "object") return String(value);
  if ("richText" in value) return (value.richText as { text: string }[]).map((part) => part.text).join("");
  if ("text" in value) return textOf(value.text); // a link
  if ("result" in value) return textOf(value.result); // a formula
  if ("error" in value) return String(value.error);
  return "";
}

// ---- What the first sheet says about the apartment ----

type Facts = Pick<Inspection, "unit" | "building" | "moveInDate" | "moveOutDate">;
interface CoverRow {
  text: string;
  cells: { text: string; col: number; start: number }[];
}

function readCover(sheet: Sheet, beforeRow: number): { facts: Facts; notes: string[] } {
  const rows: CoverRow[] = [];
  for (let row = 1; row < Math.min(beforeRow, sheet.rowCount + 1); row++) {
    const line: CoverRow = { text: "", cells: [] };
    sheet.getRow(row).eachCell((cell, col) => {
      const text = valueAt(sheet, row, col);
      if (!text) return;
      if (line.text) line.text += " | ";
      line.cells.push({ text, col, start: line.text.length });
      line.text += text;
    });
    if (line.text) rows.push(line);
  }

  const notes: string[] = [];
  /** Uses the first of several answers and says so. */
  const pick = (what: string, found: string[]) => {
    const different = [...new Set(found)];
    if (different.length > 1) notes.push(`The first sheet gives more than one ${what}: ${list(different)}. ${different[0]} was used.`);
    return different[0] ?? "";
  };
  const units = rows.flatMap((r) => findUnits(r.text));
  const dates = findDates(rows);
  const facts: Facts = {
    unit: pick("apartment", units.map((u) => u.unit)),
    building: pick("building", [...rows.flatMap(labelledBuilding), ...units.map((u) => u.building).filter(Boolean)]),
    moveInDate: pick("move-in date", dates.in),
    moveOutDate: pick("move-out date", dates.out),
  };
  if (dates.unclear.length) notes.push(`${list(dates.unclear.map((d) => `“${d}”`))} could be read as two different dates, so ${dates.unclear.length === 1 ? "it was" : "they were"} left blank. Write dates as year-month-day.`);
  if (facts.moveInDate && facts.moveOutDate && facts.moveOutDate < facts.moveInDate) notes.push("The move-out date in the file is before the move-in date. Check them.");
  const blank = [
    !facts.unit && "the apartment",
    !facts.building && "the building",
    !facts.moveInDate && "the move-in date",
    !facts.moveOutDate && "the move-out date",
  ].filter((x): x is string => Boolean(x));
  if (blank.length) notes.push(`The first sheet doesn’t clearly give ${list(blank, "or")}, so ${blank.length === 1 ? "that is" : "those are"} blank.`);
  return { facts, notes };
}

const UNIT = /\b(apartment|apt|unit|suite|flat)\b[\s.:|#]*(?:(?:no|number)\b[\s.:|#]*)?(?!(?:apartment|apt|unit|suite|flat)\b)([a-z0-9]+(?:-[a-z0-9]+)?)\b/giu;
const UNIT_WORD: Record<string, string> = { apt: "Apartment" };
const CAPITAL_WORD = String.raw`(?:(?:St|Ste|Mt)\.|[\p{Lu}\d][\p{L}\d'’&-]*)`;
const PLACE = new RegExp(String.raw`^\s*(?:at|,)\s+(${CAPITAL_WORD}(?:\s+(?:(?:of|on|the|de|la|du|des)\s+)*${CAPITAL_WORD})*)`, "u");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";

/** "Apartment 210 at Maple Court", "Unit: 4B", "Apt #12". The part after the word needs a digit or a single capital. */
function findUnits(text: string): { unit: string; building: string; at: number; length: number }[] {
  return [...text.matchAll(UNIT)]
    .filter((m) => (/\d/.test(m[2]!) && !/^\d{4}-\d/.test(m[2]!)) || /^[A-Z]$/.test(m[2]!))
    .map((m) => {
      const word = m[1]!.toLowerCase();
      const place = PLACE.exec(text.slice(m.index + m[0].length))?.[1] ?? "";
      const isDate = new RegExp(`^(?:${MONTH}\\s+\\d|\\d{4}-\\d)`, "i").test(place);
      return { unit: `${UNIT_WORD[word] ?? capital(word)} ${m[2]!.toUpperCase()}`, building: isDate ? "" : place, at: m.index, length: m[0].length };
    });
}

/** "Building: Oak House" in one cell, or "Building" with the name in the next. */
function labelledBuilding(row: CoverRow): string[] {
  const label = /^(?:building|property|complex)(?: name)?\s*(?::\s*(.*))?$/i;
  const at = row.cells.findIndex((c) => label.test(c.text));
  if (at < 0) return [];
  const name = label.exec(row.cells[at]!.text)![1]?.trim() || row.cells[at + 1]?.text;
  return name ? [name] : [];
}

const DATE = new RegExp(
  [
    String.raw`\b(?<y1>\d{4})[-/.](?<m1>\d{1,2})[-/.](?<d1>\d{1,2})\b`,
    String.raw`\b(?<m2>${MONTH.replace("(", "(?:")})\.?\s+(?<d2>\d{1,2})(?:st|nd|rd|th)?,?\s+(?<y2>\d{4})\b`,
    String.raw`\b(?<d3>\d{1,2})(?:st|nd|rd|th)?\s+(?<m3>${MONTH.replace("(", "(?:")})\.?,?\s+(?<y3>\d{4})\b`,
    String.raw`\b(?<a4>\d{1,2})[-/.](?<b4>\d{1,2})[-/.](?<y4>\d{4})\b`,
  ].join("|"),
  "gi",
);
const CAME = /\b(?:mov(?:e|ed|es|ing)|check(?:ed|ing)?)[\s-]*in\b|\b(?:lease|tenancy) (?:start|began|begin)/gi;
const WENT = /\b(?:mov(?:e|ed|es|ing)|check(?:ed|ing)?)[\s-]*out\b|\bleft\b|\bleav(?:e|es|ing)\b|\bvacated\b|\b(?:lease|tenancy) end/gi;

/** A date only counts when the words beside it say whether it's the move-in or the move-out. */
function findDates(rows: CoverRow[]): { in: string[]; out: string[]; unclear: string[] } {
  const found = { in: [] as string[], out: [] as string[], unclear: [] as string[] };
  rows.forEach((row, r) => {
    const dates = [...row.text.matchAll(DATE)];
    // Some rows put the words after the date: "2024-09-01 moved in".
    const wordsFirst = dates.length > 0 && sideOf(row.text.slice(0, dates[0]!.index)) !== null;
    dates.forEach((match, n) => {
      const from = match.index;
      const to = from + match[0].length;
      const before = row.text.slice(n ? dates[n - 1]!.index + dates[n - 1]![0].length : 0, from);
      const after = row.text.slice(to, dates[n + 1]?.index);
      const cell = row.cells.findLast((c) => c.start <= from);
      const above = rows[r - 1]?.cells.find((c) => c.col === cell?.col)?.text ?? "";
      const side = wordsFirst ? sideOf(before) : (sideOf(after) ?? sideOf(above));
      if (!side) return;
      const date = toDate(match);
      if (date === "unclear") found.unclear.push(match[0]);
      else if (date) found[side].push(date);
    });
  });
  return found;
}

/** Whichever was said last, because that is nearest to the date. */
function sideOf(text: string): "in" | "out" | null {
  const last = (pattern: RegExp) => [...text.matchAll(pattern)].at(-1)?.index ?? -1;
  const came = last(CAME);
  const went = last(WENT);
  return came === went ? null : came > went ? "in" : "out";
}

function toDate(match: RegExpMatchArray): string | "unclear" | null {
  const g = match.groups!;
  const month = (text: string) => MONTHS.indexOf(text.slice(0, 3).toLowerCase()) + 1;
  if (g.y1) return realDate(g.y1, Number(g.m1), Number(g.d1));
  if (g.y2) return realDate(g.y2, month(g.m2!), Number(g.d2));
  if (g.y3) return realDate(g.y3, month(g.m3!), Number(g.d3));
  const a = Number(g.a4);
  const b = Number(g.b4);
  // 03/04/2025 is March in one country and April in another.
  if (a <= 12 && b <= 12 && a !== b) return "unclear";
  return a > 12 ? realDate(g.y4!, b, a) : realDate(g.y4!, a, b);
}

function realDate(year: string, month: number, day: number): string | null {
  const text = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
}

// ---- Wording ----

const short = (text: string) => (text.length > 40 ? `${text.slice(0, 40).trim()}…` : text);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
function list(parts: string[], joiner = "and"): string {
  return parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} ${joiner} ${parts.at(-1)}`;
}
