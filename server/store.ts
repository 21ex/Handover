// Keeps the inspection in one JSON file, so it's still there after a restart.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Inspection, Item } from '../shared/types';

export const DATA_DIR = path.resolve(process.env.DATA_DIR ?? 'data');
export const PHOTO_DIR = path.join(DATA_DIR, 'photos');
const FILE = path.join(DATA_DIR, 'session.json');

mkdirSync(PHOTO_DIR, { recursive: true });

let current: Inspection | null = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;

export const getInspection = () => current;

export function saveInspection(next: Inspection): Inspection {
  // Write to a second file first, so a crash can't leave a half-written record.
  writeFileSync(`${FILE}.tmp`, JSON.stringify(next, null, 2));
  renameSync(`${FILE}.tmp`, FILE);
  current = next;
  return next;
}

/** An error with a message that is safe and useful to show on screen. */
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function requireInspection(): Inspection {
  if (!current) throw new Problem(409, 'Load the move-in record first.');
  return current;
}

export function requireItem(id: number): Item {
  const item = requireInspection().items.find((one) => one.id === id);
  if (!item) throw new Problem(404, `There is no item ${id}.`);
  return item;
}

export function saveItem(next: Item): Inspection {
  const inspection = requireInspection();
  return saveInspection({
    ...inspection,
    items: inspection.items.map((item) => (item.id === next.id ? next : item)),
  });
}
