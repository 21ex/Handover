// Reads the Excel file from the brief. Problems are reported with the row, so they can be fixed.
import ExcelJS from 'exceljs';
import type { Inspection, Item, Rating } from '../shared/types';

export class ExcelProblem extends Error {}

const text = (value: ExcelJS.CellValue): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && 'richText' in value) {
    return value.richText.map((part) => part.text).join('').trim();
  }
  if (typeof value === 'object' && 'result' in value) return String(value.result ?? '').trim();
  return String(value).trim();
};

function readRating(raw: string, where: string): Rating | null {
  if (raw === '') return null;
  const number = Number(raw);
  if (![1, 2, 3, 4, 5].includes(number)) {
    throw new ExcelProblem(`${where}: the rating is "${raw}". It must be 1 to 5, or empty if it wasn't checked.`);
  }
  return number as Rating;
}

type Row = { where: string; get: (column: string) => string };

function readSheet(book: ExcelJS.Workbook, name: string, needed: string[]): Row[] {
  const sheet = book.getWorksheet(name);
  if (!sheet) throw new ExcelProblem(`This file has no "${name}" tab.`);

  const columns = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, index) => columns.set(text(cell.value).toLowerCase(), index));
  for (const column of needed) {
    if (!columns.has(column.toLowerCase())) {
      throw new ExcelProblem(`The "${name}" tab has no "${column}" column.`);
    }
  }

  const rows: Row[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const get = (column: string) => {
      const position = columns.get(column.toLowerCase());
      return position ? text(row.getCell(position).value) : '';
    };
    if (get('Item')) rows.push({ where: `"${name}" tab, row ${index}`, get });
  });
  return rows;
}

async function open(file: Buffer): Promise<ExcelJS.Workbook> {
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(file as unknown as ArrayBuffer);
  } catch {
    throw new ExcelProblem("This file couldn't be opened. Choose an Excel file that ends in .xlsx.");
  }
  return book;
}

export async function loadMoveIn(file: Buffer): Promise<Inspection> {
  const book = await open(file);

  const intro: string[] = [];
  book.getWorksheet('Read first')?.eachRow((row) => intro.push(text(row.getCell(1).value)));
  const about = intro.join(' ');
  const place = about.match(/apartment (\w+) at ([A-Z][\w' ]+?)\./);
  const dates = about.match(/moved in on (\d{4}-\d{2}-\d{2}) and left on (\d{4}-\d{2}-\d{2})/);
  if (!place || !dates) {
    throw new ExcelProblem('The "Read first" tab doesn\'t give the apartment and both dates.');
  }

  const seen = new Set<number>();
  const rows = readSheet(book, 'Move-in', ['Item', 'Room', 'What to check', 'Age at move-in', 'Rating (1 to 5)', 'Note']);
  const items = rows.map(({ where, get }): Item => {
    const id = Number(get('Item'));
    if (!Number.isInteger(id) || seen.has(id)) {
      throw new ExcelProblem(`${where}: "${get('Item')}" isn't a unique item number.`);
    }
    seen.add(id);
    if (!get('Room') || !get('What to check')) {
      throw new ExcelProblem(`${where}: the room or the thing to check is missing.`);
    }
    return {
      id,
      room: get('Room'),
      check: get('What to check'),
      ageAtMoveIn: get('Age at move-in'),
      moveIn: { rating: readRating(get('Rating (1 to 5)'), where), note: get('Note'), photos: [] },
      moveOut: null,
      suggestion: null,
      decision: null,
    };
  });
  if (!items.length) throw new ExcelProblem('The "Move-in" tab has no items.');

  return {
    unit: place[1]!,
    building: place[2]!,
    moveInDate: dates[1]!,
    moveOutDate: dates[2]!,
    items,
    usingSampleLabels: false,
  };
}

/** Testing only. In the real tool a person enters the move-out on a phone. */
export async function readMoveOut(file: Buffer): Promise<{ id: number; rating: Rating | null; note: string }[]> {
  const rows = readSheet(await open(file), 'Move-out', ['Item', 'Rating (1 to 5)', 'Note']);
  return rows.map(({ where, get }) => ({
    id: Number(get('Item')),
    rating: readRating(get('Rating (1 to 5)'), where),
    note: get('Note'),
  }));
}
