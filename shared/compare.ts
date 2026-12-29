// Finds what changed between move-in and move-out. Plain code, no AI.
import type { Inspection, Item, Label, Rating, Status } from './types';

export const RATING_WORDS: Record<Rating, string> = {
  5: 'Excellent',
  4: 'Good',
  3: 'Fair',
  2: 'Poor',
  1: 'Unsafe',
};

export const LABEL_NAMES: Record<Label, string> = {
  wear: 'Normal wear',
  damage: 'Damage',
  maintenance: 'Maintenance',
};

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

export function statusOf(item: Item): Status {
  if (!item.moveOut) return 'not-entered';
  const before = item.moveIn.rating;
  const after = item.moveOut.rating;
  if (before === null || after === null) return 'cannot-compare';
  if (after < before) return 'worse';
  if (after > before) return 'better';
  const note = tidy(item.moveOut.note);
  return note && note !== tidy(item.moveIn.note) ? 'check-note' : 'same';
}

/** Items the AI looks at and a person must decide on. */
export function needsDecision(item: Item): boolean {
  const status = statusOf(item);
  return status === 'worse' || status === 'check-note';
}

/** Rated 1 at move-out. Code decides this, never the AI. */
export function isUrgent(item: Item): boolean {
  return item.moveOut?.rating === 1;
}

export function whyNotComparable(item: Item): string {
  const noBefore = item.moveIn.rating === null;
  const noAfter = item.moveOut !== null && item.moveOut.rating === null;
  if (noBefore && noAfter) return 'Not rated at move-in or move-out.';
  if (noBefore) return 'Not rated at move-in, so there is nothing to compare it with.';
  if (noAfter) return 'Not rated at move-out, so there is nothing to compare it with.';
  return '';
}

export function rooms(items: Item[]): { room: string; items: Item[] }[] {
  const byRoom = new Map<string, Item[]>();
  for (const item of items) byRoom.set(item.room, [...(byRoom.get(item.room) ?? []), item]);
  return [...byRoom].map(([room, list]) => ({ room, items: list }));
}

export function countByStatus(items: Item[]): Record<Status, number> {
  const counts: Record<Status, number> = {
    'not-entered': 0,
    worse: 0,
    better: 0,
    same: 0,
    'check-note': 0,
    'cannot-compare': 0,
  };
  for (const item of items) counts[statusOf(item)]++;
  return counts;
}

/** The report can be finished once everything is entered and every change has a decision. */
export function readyToFinish(inspection: Inspection): boolean {
  return inspection.items.every(
    (item) => statusOf(item) !== 'not-entered' && (!needsDecision(item) || item.decision !== null),
  );
}

export function formatDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
