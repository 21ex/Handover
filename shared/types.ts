// The data format shared by every part. Only part A changes this file.

export type Rating = 1 | 2 | 3 | 4 | 5;
export type Label = 'wear' | 'damage' | 'maintenance';
export type SideName = 'moveIn' | 'moveOut';

export type Status =
  | 'not-entered' // move-out not recorded yet
  | 'worse'
  | 'better'
  | 'same'
  | 'check-note' // same rating, but the move-out note says something different
  | 'cannot-compare'; // a rating is missing

export interface Photo {
  id: string;
  url: string;
}

export interface Side {
  rating: Rating | null; // null means it was not checked
  note: string;
  photos: Photo[];
}

export interface Suggestion {
  label: Label | null; // null only for check-note items with nothing new
  somethingNew: boolean; // always true for 'worse'
  reason: string; // one plain sentence
  quote: string; // words copied exactly from the move-out note
  unsure: boolean;
  otherLabel: Label | null; // the second possibility when unsure
  problems: string[]; // failed code checks, empty when all pass
  model: string;
  createdAt: string;
}

export interface Decision {
  label: Label | null; // null means the person decided no label is needed
  changedSuggestion: boolean;
  decidedAt: string;
}

export interface Item {
  id: number;
  room: string;
  check: string; // "Door and lock"
  ageAtMoveIn: string; // "2 years" or "Painted before move-in"
  moveIn: Side;
  moveOut: Side | null; // null means not entered yet
  suggestion: Suggestion | null;
  decision: Decision | null;
}

export interface Inspection {
  unit: string;
  building: string;
  moveInDate: string; // YYYY-MM-DD
  moveOutDate: string;
  items: Item[];
  usingSampleLabels: boolean; // shows the "Sample data" banner
}

export interface AppConfig {
  devTools: boolean;
}
