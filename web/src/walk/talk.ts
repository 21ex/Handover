import { useEffect, useSyncExternalStore } from "react";
import type { Rating } from "../../../shared/types.ts";
import { actions, enter } from "../store.ts";
import { extraKeys, getExtra, setExtra } from "./db.ts";
import * as local from "./local.ts";
import { NoSignal } from "./request.ts";

/** What someone said about a room, and the entries made from it. Kept on the phone until saved or cleared. */
export interface Talk {
  words: string;
  /** Asked to be sorted, no answer yet. Picked up again after a reload or when signal returns. */
  waiting: boolean;
  problem: string;
  rows: Row[] | null;
  leftover: string[];
}
export interface Row {
  itemId: string;
  use: boolean;
  /** Only a rating the person said or tapped. */
  rating: Rating | null;
  suggested: Rating | null;
  note: string;
  quote: string;
}
const nothing: Talk = { words: "", waiting: false, problem: "", rows: null, leftover: [] };
export const talkKey = (id: string, room: string) => `talk/${id}/${room}`;

const talks = new Map<string, Talk>();
const listeners = new Set<() => void>();
const running = new Set<string>();
const read = (key: string) => talks.get(key) ?? nothing;

function show(key: string, talk: Talk) {
  talks.set(key, talk);
  listeners.forEach((fn) => fn());
}
export function changeTalk(id: string, room: string, part: Partial<Talk>) {
  const key = talkKey(id, room);
  const next = { ...read(key), ...part };
  show(key, next);
  void setExtra(key, next.words.trim() || next.rows ? next : null).catch(() => {});
}
async function load(key: string) {
  if (talks.has(key)) return;
  const had = await getExtra<Talk>(key);
  if (had && !talks.has(key)) show(key, had);
}

export function useTalk(id: string, room: string): Talk {
  const key = talkKey(id, room);
  useEffect(() => void load(key), [key]);
  return useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), () => read(key));
}

export const hasWords = (id: string, room: string) => read(talkKey(id, room)).words.trim() !== "";

/** Adds spoken words to a note already there, unless one already says the other. */
export function joinNotes(had: string, said: string): string {
  const [a, b] = [had.trim(), said.trim()];
  if (!a || b.toLowerCase().includes(a.toLowerCase())) return b;
  if (!b || a.toLowerCase().includes(b.toLowerCase())) return a;
  return `${/[.!?]$/.test(a) ? a : `${a}.`} ${b}`;
}

/** Asks for the words to be sorted into entries. With no signal it waits, and nothing said is lost. */
export async function sortWords(id: string, room: string) {
  const key = talkKey(id, room);
  if (running.has(key) || !read(key).words.trim()) return;
  running.add(key);
  changeTalk(id, room, { waiting: true, problem: "", rows: null });
  try {
    const draft = await actions.draftRoom(id, room, read(key).words.trim());
    const items = new Map(local.get(id)?.items.map((i) => [i.id, i]));
    changeTalk(id, room, {
      waiting: false,
      leftover: draft.leftover,
      rows: draft.entries.filter((e) => items.has(e.itemId)).map((e) => ({
        itemId: e.itemId,
        use: true,
        rating: e.ratingFrom === "said" ? e.rating : null,
        suggested: e.ratingFrom === "suggested" ? e.rating : null,
        note: joinNotes(items.get(e.itemId)!.moveOut.note, e.note),
        quote: e.quote,
      })),
    });
  } catch (e) {
    if (!(e instanceof NoSignal)) changeTalk(id, room, { waiting: false, problem: (e as Error).message });
  } finally {
    running.delete(key);
  }
}

/** Picks up anything that was waiting for signal. */
export async function resumeTalks(id: string) {
  const prefix = talkKey(id, "");
  for (const key of await extraKeys(prefix)) {
    await load(key);
    if (read(key).waiting) void sortWords(id, key.slice(prefix.length));
  }
}

export function saveRows(id: string, room: string, rows: Row[]) {
  for (const row of rows) {
    if (!row.use || (!row.rating && !row.note.trim())) continue;
    enter.moveOut(id, row.itemId, { note: row.note.trim(), via: "voice", ...(row.rating && { rating: row.rating }) });
  }
  changeTalk(id, room, nothing);
}
export const clearTalk = (id: string, room: string) => changeTalk(id, room, nothing);
