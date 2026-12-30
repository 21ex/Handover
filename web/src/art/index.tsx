import type { CSSProperties } from "react";
import { KINDS, roomKind, rowsOf, type RoomKind } from "./kind.ts";

export { roomKind, type RoomKind } from "./kind.ts";

/* Drawings by type of room, never the real layout. */
const files = import.meta.glob<string>("./rooms/*.webp", { eager: true, query: "?url", import: "default" });
const picture = (kind: RoomKind, lit: boolean, big: boolean) => files[`./rooms/${kind}-${lit ? "on" : "off"}${big ? "" : "-s"}.webp`]!;

/** The small picture of a room, as the light behind a whole screen. */
export const lightOf = (name: string, lit: boolean) => picture(roomKind(name), lit, false);
/** The light of a building: a room that is lit, or the first one in the dark. */
export const lightOfAll = (rooms: readonly { name: string; lit: boolean }[]) => {
  const room = rooms.find((r) => r.lit) ?? rooms[0];
  return room && lightOf(room.name, room.lit);
};

/**
 * A room, dark until it is checked. When `lit` turns true the lit picture fades in over the dark one. It fills the width it is given.
 * `big` is for one room as the hero of a screen, `current` is the open room in a building, `unsafe` turns it red, `fade` lets the bottom melt away.
 */
export function RoomArt({ name, lit, big = false, current, unsafe, fade }: { name: string; lit: boolean; big?: boolean; current?: boolean; unsafe?: boolean; fade?: boolean }) {
  const kind = roomKind(name);
  return (
    <span className="a-room" data-lit={lit || undefined} data-big={big || undefined} data-current={current || undefined} data-unsafe={unsafe || undefined} data-fade={fade || undefined} aria-hidden>
      <span className="a-both">
        <img src={picture(kind, false, big)} alt="" width={big ? 904 : 452} height={big ? 792 : 396} decoding="async" draggable={false} />
        <img className="a-lit" src={picture(kind, true, big)} alt="" width={big ? 904 : 452} height={big ? 792 : 396} decoding="async" draggable={false} />
      </span>
    </span>
  );
}

export type BuildingRoom = { name: string; lit: boolean; done: number; total: number };
const says = (r: BuildingRoom) => `${r.name}, ${r.done >= r.total ? "all checked" : r.done ? `${r.done} of ${r.total} checked` : "not checked yet"}`;

/* One room is WIDE of its picture, and the next row starts STEP of a room further down. */
const WIDE = 0.8976, STEP = 0.612, TALL = 792 / 904 / WIDE;

/**
 * The apartment as a small building, in the order the rooms come. It fills the width it is given (see --building-w) and is as tall as it needs.
 * With `onOpen` every room is a button. `mini` is a picture only, for a card. `names` writes each room's name on it.
 * `fit` is the height it may take, such as "calc(100dvh - 300px)": it gets narrower to stay within it.
 */
export function Building({ rooms, current, onOpen, mini, names, fit }: { rooms: readonly BuildingRoom[]; current?: string | null; onOpen?: (name: string) => void; mini?: boolean; names?: boolean; fit?: string }) {
  const rows = rowsOf(rooms);
  const across = rows.some((r) => r.length === 2) ? 2 : 1;
  const width = across - 1 + 1 / WIDE;                              // in rooms, with the air round the outer pictures
  const height = (rows.length - 1) * STEP + TALL;
  const of = (part: number, whole: number) => `${(part / whole) * 100}%`;
  return (
    <div className={mini ? "a-building mini" : "a-building"} data-across={across} style={{ aspectRatio: `${width} / ${height}`, maxWidth: fit && `max(200px, calc(${fit} * ${width / height}))` }} aria-hidden={mini || undefined}>
      {rows.flatMap((row, r) => row.map((room, c) => {
        const middle = width / 2 + (row.length === 2 ? c - 0.5 : 0);
        const now = !mini && room.name === current;
        const place: CSSProperties = { left: of(middle - 0.5 / WIDE, width), top: of(r * STEP, height), width: of(1 / WIDE, width), zIndex: now ? rows.length + 2 : r + 1 };
        const hit: CSSProperties = { left: of(middle - 0.5, width), top: of(r * STEP + (TALL - STEP) / 2, height), width: of(1, width), height: of(STEP, height), zIndex: rows.length + 3 };
        return (
          <div key={room.name} className="a-place">
            <div className="a-at" style={place}><RoomArt name={room.name} lit={room.lit} current={now} /></div>
            {!mini && onOpen && <button type="button" style={hit} aria-label={says(room)} aria-current={now || undefined} onClick={() => onOpen(room.name)} />}
            {names && !mini && <span className="a-name" style={hit} aria-hidden={onOpen ? true : undefined}><span>{room.name}</span></span>}
          </div>
        );
      }))}
    </div>
  );
}

/** Fetches every picture once the page is quiet, so the service worker keeps them and the walk has them with no signal. */
export function keepPictures() {
  const all = KINDS.flatMap((kind) => [true, false].flatMap((lit) => [picture(kind, lit, false), picture(kind, lit, true)]));
  const start = () => all.forEach((url) => void fetch(url, { priority: "low" } as RequestInit).then((res) => res.blob()).catch(() => {}));
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
}
