// Changes to one item. Kept separate from the routes so they can be tested.
import { needsDecision } from '../shared/compare';
import type { Item, Label, Rating } from '../shared/types';

export function recordMoveOut(item: Item, rating: Rating | null, note: string): Item {
  const before = item.moveOut;
  const clean = note.trim();
  const changed = !before || before.rating !== rating || before.note !== clean;
  return {
    ...item,
    moveOut: { rating, note: clean, photos: before?.photos ?? [] },
    // An old label must never describe a new rating or note.
    suggestion: changed ? null : item.suggestion,
    decision: changed ? null : item.decision,
  };
}

export function recordDecision(item: Item, label: Label | null): Item {
  if (!needsDecision(item)) throw new Error("This item doesn't need a label.");
  return {
    ...item,
    decision: {
      label,
      changedSuggestion: item.suggestion !== null && item.suggestion.label !== label,
      decidedAt: new Date().toISOString(),
    },
  };
}
