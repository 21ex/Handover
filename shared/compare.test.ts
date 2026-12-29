import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { recordDecision, recordMoveOut } from '../server/changes';
import { loadMoveIn, readMoveOut } from '../server/loadExcel';
import { isUrgent, needsDecision, readyToFinish, rooms, statusOf, whyNotComparable } from './compare';
import type { Inspection, Item, Status } from './types';

const file = readFileSync('sample-data/apartment-210.xlsx');
let inspection: Inspection;

beforeAll(async () => {
  inspection = await loadMoveIn(file);
  for (const row of await readMoveOut(file)) {
    inspection.items = inspection.items.map((item) =>
      item.id === row.id ? recordMoveOut(item, row.rating, row.note) : item,
    );
  }
});

const ids = (status: Status) => inspection.items.filter((item) => statusOf(item) === status).map((item) => item.id);
const item = (id: number): Item => inspection.items.find((one) => one.id === id)!;

describe('the Excel file', () => {
  it('gives the apartment, dates and all 26 items', () => {
    expect(inspection).toMatchObject({
      unit: '210',
      building: 'Maple Court',
      moveInDate: '2024-09-01',
      moveOutDate: '2026-12-15',
    });
    expect(rooms(inspection.items).map((one) => [one.room, one.items.length])).toEqual([
      ['Entrance', 3],
      ['Living room', 4],
      ['Kitchen', 6],
      ['Bathroom', 5],
      ['Bedroom', 5],
      ['Laundry closet', 1],
      ['Balcony', 2],
    ]);
  });

  it('is refused with a useful message when it is not an Excel file', async () => {
    await expect(loadMoveIn(Buffer.from('hello'))).rejects.toThrow("couldn't be opened");
  });
});

describe('what changed', () => {
  it('finds every change in the brief', () => {
    expect(ids('worse')).toEqual([2, 3, 4, 5, 6, 7, 9, 11, 13, 14, 15, 17, 18, 19, 20, 23, 24, 25]);
    expect(ids('better')).toEqual([12]);
    expect(ids('cannot-compare')).toEqual([22, 26]);
    expect(ids('same')).toEqual([1, 10, 21]);
  });

  it('flags the sink chip, even though its rating is the same', () => {
    expect(ids('check-note')).toEqual([8, 16]);
  });

  it('never guesses when a rating is missing', () => {
    expect(needsDecision(item(22))).toBe(false);
    expect(whyNotComparable(item(22))).toContain('move-in');
    expect(whyNotComparable(item(26))).toContain('move-out');
  });

  it('marks unsafe items as urgent', () => {
    expect(inspection.items.filter(isUrgent).map((one) => one.id)).toEqual([3, 25]);
  });

  it('treats an item with no move-out as not entered', () => {
    expect(statusOf({ ...item(1), moveOut: null })).toBe('not-entered');
  });
});

describe('labels', () => {
  const suggestion = {
    label: 'wear' as const,
    somethingNew: true,
    reason: 'r',
    quote: 'q',
    unsure: false,
    otherLabel: null,
    problems: [],
    model: 'test',
    createdAt: '',
  };

  it('remembers when a person changed the suggestion', () => {
    const suggested = { ...item(2), suggestion };
    expect(recordDecision(suggested, 'wear').decision?.changedSuggestion).toBe(false);
    expect(recordDecision(suggested, 'damage').decision?.changedSuggestion).toBe(true);
  });

  it('clears an old label when the rating or note changes, but not when nothing changed', () => {
    const decided = recordDecision({ ...item(2), suggestion }, 'wear');
    expect(recordMoveOut(decided, 4, decided.moveOut!.note).decision).not.toBeNull();
    const edited = recordMoveOut(decided, 2, decided.moveOut!.note);
    expect([edited.suggestion, edited.decision]).toEqual([null, null]);
  });

  it('refuses a label on an item that cannot be compared', () => {
    expect(() => recordDecision(item(22), 'damage')).toThrow();
  });

  it('holds the report until every change has a decision', () => {
    expect(readyToFinish(inspection)).toBe(false);
    const done = inspection.items.map((one) => (needsDecision(one) ? recordDecision(one, 'wear') : one));
    expect(readyToFinish({ ...inspection, items: done })).toBe(true);
  });
});
