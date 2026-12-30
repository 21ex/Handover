import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Mark } from "../../../shared/map.ts";
import type { Box } from "../../../shared/types.ts";
import { roomKind } from "../art/kind.ts";
import type { Drawing } from "./scene.ts";
import { ABOVE, frontOf, DEEP_SPOTS, lensAt, lensOf, NAME_SPOTS, planOf, scaleOf, spotOf, spread, type Lens, type Plan, type View } from "./plan.ts";

export type MapRoom = { name: string; lit: boolean; done?: number; total?: number };
type Spot = { x: number; y: number; w: number; h: number };
/** Lets a page move rooms under a finger without building the floor again. */
export interface Hold {
  pose: (at: Record<string, Spot> | null, hand: string | null) => void;
  /** Call it before the floor changes: where every room is now and which was held, by the measure of the next floor, where the middle of that one is on this one, and how much bigger things are drawn. */
  from: (was: { plan: Plan & { held?: string | null }; mid: { x: number; y: number }; zoom: number }) => void;
}
type Props = {
  rooms: readonly MapRoom[];
  marks?: readonly Mark[];
  /** Rooms a person placed on their own floor plan. Without it the layout is an example. */
  drawn?: Record<string, Box> | null;
  /** A picture only, for a card. */
  mini?: boolean;
  /** "never" hides room names, "auto" shows them where two rooms look the same. */
  names?: "auto" | "always" | "never";
  above?: boolean;
  turns?: boolean;
  current?: string | null;
  only?: string | null;
  /** The camera flies into this room, and then `onDived` is called. */
  dive?: string | null;
  onDived?: (name: string) => void;
  /** Takes over the camera from the map on the page before, and hands it on to the next. */
  hands?: boolean;
  /** Names stand in the middle of their rooms, where nothing else needs the place. */
  deep?: boolean;
  /** No swing when it opens. */
  still?: boolean;
  /** Rooms glide to their new places when the floor changes. */
  glides?: boolean;
  /** This room is being carried. */
  lifted?: string | null;
  /** Gets the camera, to know what is under a finger. */
  eye?: { current: Lens | null };
  hold?: { current: Hold | null };
  /** Space around the floor, in pixels. */
  pad?: number;
  onShown?: (how: "on" | "flat") => void;
  picked?: string | null;
  onRoom?: (name: string) => void;
  onMark?: (mark: Mark) => void;
  /** With this, a mark can be dragged to where the problem really is, by share of its room from the back left corner. */
  onMove?: (mark: Mark, to: { x: number; y: number }) => void;
  children?: ReactNode;
};

/** Where the camera is, in pixels of the whole window, so another map can take over from exactly there. */
interface Seat { scale: number; x: number; y: number; view: View }
let left: { seat: Seat; at: number } | null = null;

/** How long the camera takes to fly into a room. */
const FLIGHT = 820;
const fly = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const says = (r: MapRoom, count: number) => [r.name, r.total === undefined ? "" : r.done! >= r.total ? "all checked" : r.done ? `${r.done} of ${r.total} checked` : "not checked yet", count ? `${count} marked` : ""].filter(Boolean).join(", ");

/**
 * The apartment as a floor layout in 3D, with a mark on each thing that needs attention. It fills the box it is in.
 * The marks and the rooms are ordinary buttons over the picture, so they work by keyboard and are there before the 3D is.
 * A browser that can't draw 3D keeps the flat plan under the same marks.
 */
export function FloorMap({ rooms, marks = [], drawn, mini, names = "auto", above, turns, current, only, dive, onDived, hands, deep, still, glides, lifted, eye, hold, pad, onShown, picked, onRoom, onMark, onMove, children }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), drawing = useRef<Drawing | null>(null);
  const [state, setState] = useState<"wait" | "on" | "flat">("wait");
  const key = JSON.stringify([rooms.map((r) => r.name), drawn ?? null]);
  const plan = useMemo(() => planOf(rooms.map((r) => r.name), drawn), [key]);
  const places = useMemo(() => new Map(marks.map((m) => { const r = plan.rooms.find((x) => x.name === m.item.room); return [m.item.id, r && spotOf(r, m.item)] as const; })), [plan, marks]);
  const kinds = rooms.map((r) => roomKind(r.name));
  const named = !mini && (names === "always" || (names === "auto" && (kinds.includes("room") || new Set(kinds).size < kinds.length)));

  const view = useRef<View | null>(above ? ABOVE : null);
  const lens = useRef<Lens | null>(null);
  const held = useRef<{ id: string; at: { x: number; y: number } } | null>(null);
  const nameAt = useRef(new Map<string, number>());
  const near = dive ?? only ?? null;
  const live = useRef({ places, marks, plan, eye, near, deep, pad });
  live.current = { places, marks, plan, eye, near, deep, pad };
  // The camera is on its way from one room, or the whole floor, to another.
  const flight = useRef<{ from: Seat | null; t: number }>({ from: null, t: 1 });
  const seat = useRef<Seat | null>(null);
  const looksAt = useRef<{ near: string | null; plan: Plan } | null>(null);
  const before = useRef<(Plan & { held?: string | null }) | null>(null);
  const posed = useRef<Record<string, Spot> | null>(null), start = useRef<Parameters<Hold["from"]>[0] | null>(null);

  /** Puts every mark and room where the camera sees it. It writes to the page directly: turning the map draws this 60 times a second. */
  const place = useCallback(() => {
    const el = box.current;
    if (!el || !el.clientWidth || !el.clientHeight) return;
    const { places, marks, plan, eye } = live.current;
    const W = el.clientWidth, H = el.clientHeight;
    view.current ??= frontOf(W, H);
    const { from, t } = flight.current;
    const v = from ? { turn: from.view.turn + (view.current.turn - from.view.turn) * t, tilt: from.view.tilt + (view.current.tilt - from.view.tilt) * t } : view.current;
    let l = lensOf(plan, v, W, H, mini ? 4 : live.current.pad ?? (W < 500 ? 12 : 26), plan.rooms.find((r) => r.name === live.current.near));
    if (!mini) {
      const b = el.getBoundingClientRect(), cx = b.left + W / 2, cy = b.top + H / 2;
      const end = { scale: l.scale, x: cx - l.shift.x * l.scale, y: cy + l.shift.y * l.scale };
      if (from && t < 1) {
        const scale = Math.exp(Math.log(from.scale) + (Math.log(end.scale) - Math.log(from.scale)) * t);
        const at = { x: from.x + (end.x - from.x) * t, y: from.y + (end.y - from.y) * t };
        l = lensAt(plan, v, W, H, scale, { x: (cx - at.x) / scale, y: (at.y - cy) / scale });
        seat.current = { scale, ...at, view: v };
      } else seat.current = { ...end, view: v };
    }
    lens.current = l;
    if (eye) eye.current = l;
    drawing.current?.look(l, W, H);
    const stands = plan.rooms.map((r) => ({ ...r, ...posed.current?.[r.name] }));
    for (const r of stands) {
      const shape = el.querySelector<SVGPolygonElement>(`[data-floor="${CSS.escape(r.name)}"]`);
      shape?.setAttribute("points", [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const p = l.at({ x: r.x + r.w * i!, y: r.y + r.h * j!, z: 0 }); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" "));
    }
    const shown = marks.filter((m) => places.get(m.item.id));
    const spots = spread(shown.map((m) => l.at(places.get(m.item.id)!)), W < 500 ? 25 : 32);
    shown.forEach((m, i) => {
      const pin = el.querySelector<HTMLElement>(`[data-mark="${CSS.escape(m.item.id)}"]`);
      const at = held.current?.id === m.item.id ? held.current.at : spots[i]!;
      if (pin) pin.style.transform = `translate(${clamp(at.x, 16, W - 16)}px, ${clamp(at.y, 16, H - 16)}px)`;
    });
    // A room's name stands where no mark covers it, and stays there while the map turns for as long as that is so.
    for (const r of stands) {
      const name = el.querySelector<HTMLElement>(`[data-room="${CSS.escape(r.name)}"]`);
      if (!name) continue;
      const half = name.offsetWidth / 2 + 13;
      const see = ([i, j]: readonly [number, number]) => {
        const p = l.at({ x: r.x + r.w * i, y: r.y + r.h * j, z: 0 });
        const free = Math.min(40, ...spots.map((q) => Math.max(Math.abs(q.x - p.x) - half, Math.abs(q.y - p.y) - 25)));
        return { p, free };
      };
      const places_ = live.current.deep ? DEEP_SPOTS : NAME_SPOTS;
      let best = nameAt.current.get(r.name) ?? 0, now = see(places_[best]!);
      if (now.free < 0) places_.forEach((spot, n) => { const next = see(spot); if (next.free > now.free + 4) { best = n; now = next; } });
      nameAt.current.set(r.name, best);
      name.style.transform = `translate(${now.p.x}px, ${now.p.y}px) translate(-50%, -50%)`;
    }
  }, [mini]);

  // The camera leaves from where it is whenever it has somewhere new to go, before anything is painted.
  useLayoutEffect(() => {
    const was = looksAt.current;
    looksAt.current = { near, plan };
    if (mini || calm()) return;
    if (!was) { if (hands && left && performance.now() - left.at < 1200) flight.current = { from: left.seat, t: 0 }; return; }
    const s = start.current, l = lens.current, b = box.current!.getBoundingClientRect();
    if (s && l && seat.current) { const m = l.at({ ...s.mid, z: 0 }); flight.current = { from: { scale: seat.current.scale * s.zoom, x: b.left + m.x, y: b.top + m.y, view: seat.current.view }, t: 0 }; }
    else if (was.near !== near || (glides && was.plan !== plan)) flight.current = { from: seat.current, t: 0 };
  }, [near, plan]);
  useLayoutEffect(() => { if (start.current) { before.current = start.current.plan; start.current = null; posed.current = null; } }, [plan]);
  useLayoutEffect(place);
  if (hold) hold.current = {
    pose: (at, hand) => { posed.current = at; drawing.current?.pose(at, hand); place(); },
    from: (was) => { start.current = was; },
  };
  useEffect(() => () => { if (hands && seat.current) left = { seat: seat.current, at: performance.now() }; }, []);
  useEffect(() => {
    const seen = new ResizeObserver(place);
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [place]);

  const lit = rooms.map((r) => (r.lit ? 1 : 0)).join("");
  useEffect(() => {
    let here = true, frame = 0;
    // Slow to load: the flat plan stands in until the 3D is there, so nobody waits for the marks.
    const slow = setTimeout(() => setState((s) => (s === "wait" ? "flat" : s)), 1500);
    void import("./scene.ts").then(({ draw }) => {
      if (!here || !canvas.current) return;
      const d = (drawing.current = draw(canvas.current, plan, Boolean(mini), glides && !calm() ? before.current : null));
      before.current = plan;
      d.only(dive ?? only ?? null); d.point(current ?? null);
      d.light((n) => Boolean(rooms.find((r) => r.name === n)?.lit), true);
      return d.ready.then(() => {
        if (!here) return;
        place();
        requestAnimationFrame(() => here && setState("on"));
        // It swings in once, so it is clear that this can be turned.
        if (mini || above || still || flight.current.from || calm()) return;
        const from = performance.now(), to = view.current!.turn;
        const step = (now: number) => {
          const t = Math.min(1, (now - from) / 900);
          view.current = { ...view.current!, turn: to - 26 * (1 - ease(t)) };
          place();
          if (t < 1 && here) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      });
    }).catch(() => { drawing.current?.end(); drawing.current = null; if (here) setState("flat"); });
    return () => { here = false; clearTimeout(slow); cancelAnimationFrame(frame); drawing.current?.end(); drawing.current = null; };
  }, [plan]);
  useEffect(() => drawing.current?.light((n) => Boolean(rooms.find((r) => r.name === n)?.lit)), [lit]);
  useEffect(() => drawing.current?.point(current ?? null), [current, state]);
  useEffect(() => drawing.current?.only(near), [near, state]);
  useEffect(() => drawing.current?.lift(lifted ?? null), [lifted, state]);
  useEffect(() => { if (state !== "wait") onShown?.(state); }, [state]);

  // Flying into a room and back out of it.
  useEffect(() => {
    if (state === "wait" || !flight.current.from || flight.current.t >= 1) return;
    const began = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - began) / FLIGHT));
      flight.current.t = fly(t);
      if (t === 1) flight.current.from = null;
      place();
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [near, plan, state, place]);
  // The page changes even where nothing is drawn, such as in a tab in the background.
  const landed = useRef(onDived);
  landed.current = onDived;
  useEffect(() => {
    if (!dive) return;
    const timer = setTimeout(() => landed.current?.(dive), calm() ? 0 : FLIGHT - 40);
    return () => clearTimeout(timer);
  }, [dive]);

  // From the side to straight above, and back.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const from = view.current!, to = above ? ABOVE : frontOf(box.current!.clientWidth, box.current!.clientHeight), began = performance.now();
    if (calm()) { view.current = to; return place(); }
    let frame = requestAnimationFrame(function step(now) {
      const t = ease(Math.min(1, (now - began) / 650));
      view.current = { turn: from.turn + (to.turn - from.turn) * t, tilt: from.tilt + (to.tilt - from.tilt) * t };
      place();
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [above]);

  // ---- turning it with a finger or the mouse. A press that doesn't move is still a press.
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const turning = turns && !mini ? {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if (e.button === 0 && !(e.target as Element).closest("[data-mark]")) drag.current = { x: e.clientX, y: e.clientY, view: view.current!, moved: false }; },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 8) return;
      if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
      d.moved = true;
      view.current = { turn: clamp(d.view.turn - dx * 0.25, -40, 62), tilt: above ? 89.9 : clamp(d.view.tilt + (e.pointerType === "mouse" ? dy * 0.2 : 0), 34, 78) };
      place();
    },
    onPointerUp: () => { setTimeout(() => { drag.current = null; }); },
    onPointerCancel: () => { drag.current = null; },
  } : {};
  const press = (fn: () => void) => () => { if (!drag.current?.moved) fn(); };

  // ---- a person puts a mark where the problem is
  const grip = (m: Mark) => onMove ? {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { id: m.item.id, at: inside(e) }; from.current = { x: e.clientX, y: e.clientY }; },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { if (held.current?.id === m.item.id && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 5) { held.current.at = inside(e); moved.current = true; place(); } },
    onPointerUp: () => {
      const h = held.current;
      held.current = null;
      if (!h || !moved.current) return;
      const r = plan.rooms.find((x) => x.name === m.item.room)!, l = lens.current!, p = l.floor(h.at.x, h.at.y + 0.3 * scaleOf(r) * Math.cos(l.tilt) * l.scale); // a placed mark floats a little over the floor
      onMove(m, { x: clamp((p.x - r.x) / r.w, 0.03, 0.97), y: clamp(1 - (p.y - r.y) / r.h, 0.03, 0.97) });
    },
    onPointerCancel: () => { held.current = null; moved.current = false; place(); },
    // The same with the arrow keys, a small step at a time.
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const by = ({ ArrowLeft: [-0.06, 0], ArrowRight: [0.06, 0], ArrowUp: [0, -0.06], ArrowDown: [0, 0.06] } as Record<string, [number, number]>)[e.key];
      const p = places.get(m.item.id), r = plan.rooms.find((x) => x.name === m.item.room);
      if (!by || !p || !r) return;
      e.preventDefault();
      onMove(m, { x: clamp((p.x - r.x) / r.w + by[0], 0.03, 0.97), y: clamp(1 - (p.y - r.y) / r.h + by[1], 0.03, 0.97) });
    },
  } : {};
  const from = useRef({ x: 0, y: 0 }), moved = useRef(false);
  const inside = (e: PointerEvent) => { const b = box.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };

  return (
    <div ref={box} className={mini ? "f-map mini" : "f-map"} data-state={state} data-turns={turns || undefined} data-near={near ? "" : undefined} data-diving={dive ? "" : undefined} data-hands={flight.current.from ? "" : undefined} aria-hidden={mini || undefined} {...turning}>
      <canvas ref={canvas} aria-hidden />
      <svg className="f-flat" aria-hidden>
        {plan.rooms.map((r, i) => (
          <polygon key={r.name} data-floor={r.name} data-lit={rooms[i]!.lit || undefined} data-off={(only && only !== r.name) || undefined} onClick={onRoom && press(() => onRoom(r.name))}
            onPointerEnter={onRoom && (() => drawing.current?.point(r.name))} onPointerLeave={onRoom && (() => drawing.current?.point(current ?? null))} />
        ))}
      </svg>
      {!mini && onRoom && rooms.map((r) => (
        <button key={r.name} type="button" className="f-room" data-room={r.name} data-shy={!named || undefined} aria-current={r.name === current || undefined} aria-label={says(r, marks.filter((m) => m.item.room === r.name).length)}
          onClick={press(() => onRoom(r.name))} onFocus={() => drawing.current?.point(r.name)} onBlur={() => drawing.current?.point(current ?? null)}>{r.name}</button>
      ))}
      {marks.map((m) => {
        const off = only && only !== m.item.room;
        return onMark ? (
          <button key={m.item.id} type="button" className="f-mark" data-mark={m.item.id} data-off={off || undefined} aria-label={m.says} title={mini ? undefined : m.item.name} aria-pressed={picked === undefined ? undefined : picked === m.item.id}
            {...grip(m)} onClick={press(() => { if (moved.current) moved.current = false; else onMark(m); })}><Dot mark={m} /></button>
        ) : <i key={m.item.id} className="f-mark" data-mark={m.item.id}><Dot mark={m} /></i>;
      })}
      {children}
    </div>
  );
}

/** One mark: filled once a person has decided, a ring while it is only a suggestion. Unsafe has an exclamation mark, so it never rests on colour. */
export const Dot = ({ mark, tone = mark?.tone, suggested = mark?.suggested }: { mark?: Mark; tone?: Mark["tone"]; suggested?: Mark["suggested"] }) => (
  <span className="f-dot" data-tone={tone === "open" && suggested ? suggested : tone} data-ring={tone === "open" || undefined} aria-hidden>{mark?.unsafe && <b>!</b>}</span>
);

/** Fetches the 3D part once the page is quiet, so the walk has it with no signal. */
export function keepFloor() {
  const start = () => void import("./scene.ts").then((s) => s.keepModels()).catch(() => {});
  if (document.readyState === "complete") setTimeout(start, 1500);
  else addEventListener("load", () => setTimeout(start, 1500), { once: true });
}
