import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import { areaText, fits, lengthText, LONGEST, readLength, SHORTEST, sizeText, type Units } from "../../../shared/measure.ts";
import type { Box, FloorPlan, Inspection, PlanRead } from "../../../shared/types.ts";
import { KINDS, type RoomKind } from "../art/kind.ts";
import { lightOfAll } from "../art/index.tsx";
import { PlanSheet } from "../dash/Plan.tsx";
import { LostScreen, Problem, useAct, useHealth } from "../desk/Page.tsx";
import { FloorMap, type Hold } from "../floor/FloorMap.tsx";
import { floorOf, floorOfPlaces, floorOfPlan, floorOfRows, guides, landing, nudge, placesOf, resize, rowsOfFloor, swap, wallStep, type Guide, type Rects, type Side, type SizeFrom, type Sizes } from "../floor/layout.ts";
import { planOf, type Lens, type Plan, type Rect } from "../floor/plan.ts";
import { Dock, Glyph, GoButton, Panel, RoundButton, Screen, tell, TopBar, WaitScreen } from "../kit/index.tsx";
import { askBeforeLeaving, go } from "../router.ts";
import { actions, useInspection } from "../store.ts";
import { nameOf, roomsOf } from "./Home.tsx";
import { Locked } from "./Record.tsx";

/* The floor, put together from ready-made 3D rooms. They show where a room is, not how it really looks, so nobody needs a drawing of the apartment. */

export const KIND_NAMES: Record<RoomKind, string> = { entrance: "Entrance", living: "Living room", kitchen: "Kitchen", bathroom: "Bathroom", bedroom: "Bedroom", laundry: "Laundry", balcony: "Balcony", dining: "Dining", office: "Office", room: "Plain room" };
const WAYS: { way: Side; name: string; turn: number }[] = [{ way: "left", name: "Left", turn: 0 }, { way: "back", name: "Back", turn: 90 }, { way: "front", name: "Front", turn: -90 }, { way: "right", name: "Right", turn: 180 }];

/** One thing at a time, so the floor keeps its room. */
type Tool = "size" | "look" | "move";
const TOOLS: { value: Tool; name: string }[] = [{ value: "size", name: "Size" }, { value: "look", name: "Look" }, { value: "move", name: "Move" }];

export default function Layout({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Builder inspection={inspection} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

/** What is on the screen and not saved yet. `places` is set once a person moved or resized a room. Until then the floor follows the `drawing`, or stands in rows. */
interface Draft { places: Rects | null; drawing: Pick<FloorPlan, "rooms" | "wide" | "wideFrom"> | null; sizes: Sizes; units: Units }

function Builder({ inspection }: { inspection: Inspection }) {
  const { id, floorPlan } = inspection;
  const names = roomsOf(inspection).map((r) => r.name);
  const saved = useMemo((): Draft => ({
    places: inspection.layout?.flat().some((r) => r.at) ? floorOf(inspection)!.rects : null, sizes: inspection.sizes ?? {}, units: inspection.units ?? "m",
    drawing: !inspection.layout?.length && floorPlan && Object.keys(floorPlan.rooms).length ? floorPlan : null,
  }), [inspection]);
  const [past, setPast] = useState<Draft[]>([]); // every change so far, so Undo takes back one at a time
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picked, setPicked] = useState("");
  const [tool, setTool] = useState<Tool>("size");
  const [drawing, setDrawing] = useState(false);
  const { act, busy, problem } = useAct();
  const ai = useHealth()?.ai ?? null;
  const now = draft ?? saved, { units } = now;
  const rows = rowsOfFloor(names, inspection.layout);
  const floorFor = (d: Draft) => (d.places ? floorOfPlaces(names, placesOf(d.places).flat(), d.sizes, floorPlan) : d.drawing && floorPlan ? floorOfPlan(names, { ...d.drawing, photo: floorPlan.photo }, d.sizes) : floorOfRows(rows, d.sizes));
  const floor = useMemo(() => floorFor(now), [now, floorPlan]);
  const boxes = floor.boxes;
  const plan = useMemo(() => planOf(names, boxes), [boxes]);
  const room = names.includes(picked) ? picked : "";
  const locked = Boolean(inspection.finishedAt);
  const set = (part: Partial<Draft>) => { setPast([...past, now]); setDraft({ ...now, ...part }); };
  const undo = () => { setDraft(past.length > 1 ? past.at(-1)! : null); setPast(past.slice(0, -1)); };
  /** A floor where a person changed something. A side they set is a real size from then on. */
  const put = (rects: Rects, sized?: string) => { if (rects !== floor.rects) set({ places: rects, drawing: null, sizes: sized ? { ...now.sizes, [sized]: { w: rects[sized]!.w, d: rects[sized]!.h, from: "typed" } } : now.sizes }); };
  const measure = (name: string, side: "w" | "d", metres: number) => put(resize(floor.rects, name, side === "w" ? "right" : "front", metres - floor.rects[name]![side === "w" ? "w" : "h"]), name);
  const back = `/i/${id}/walk`;
  const save = () => void act(() => (now.drawing ? actions.placeRooms(id, now.drawing.rooms, { wide: now.drawing.wide, wideFrom: now.drawing.wideFrom, sizes: now.sizes, units }) : actions.arrange(id, now.places ? placesOf(floor.rects) : rows, { sizes: now.sizes, units })))
    .then((ok) => { if (ok) { setDraft(null); setPast([]); tell("Floor plan saved"); setTimeout(() => go(back)); } });
  /** What a drawing gave. Sizes a person typed stay. */
  const build = (rooms: Record<string, Box>, read?: PlanRead) => {
    const typed = Object.fromEntries(Object.entries(now.sizes).filter(([, s]) => s.from === "typed"));
    const wide = read ?? now.drawing ?? floorPlan;
    setPicked("");
    set({ places: null, drawing: Object.keys(rooms).length ? { rooms, wide: wide?.wide ?? null, wideFrom: wide?.wideFrom ?? "judged" } : null, sizes: read ? { ...read.sizes, ...typed } : now.sizes, units: read?.units ?? units });
  };
  useEffect(() => (draft ? askBeforeLeaving("The floor plan isn’t saved yet. Leave anyway and lose the changes?") : undefined), [Boolean(draft)]);
  const missing = now.drawing ? names.filter((n) => !now.drawing!.rooms[n]) : [];
  const kindOf = plan.rooms.find((r) => r.name === room)?.kind ?? "room";
  const setKind = (kind: RoomKind) => {
    const box = now.drawing?.rooms[room];
    if (box) set({ drawing: { ...now.drawing!, rooms: { ...now.drawing!.rooms, [room]: { ...box, kind } } } });
    else put({ ...floor.rects, [room]: { ...floor.rects[room]!, kind } });
  };
  const unitsBar = <div className="lay-seg lay-units" role="group" aria-label="Units">{(["m", "ft"] as const).map((u) => <button key={u} type="button" aria-label={u === "m" ? "Metres" : "Feet"} aria-pressed={units === u} onClick={() => set({ units: u })}>{u}</button>)}</div>;

  // ---- a room or one of its walls, moved with a finger or the mouse. It follows the finger, and the others make room while it moves.
  const stage = useRef<HTMLDivElement>(null), eye = useRef<Lens | null>(null), hold = useRef<Hold | null>(null);
  const press = useRef<{ name: string; side: Side | null; x: number; y: number; at: { x: number; y: number } } | null>(null);
  /** `rects` is the floor as it will be when the finger lets go. */
  const [carry, setCarry] = useState<{ side: Side | null; name: string; rects: Rects; lines: Guide[] } | null>(null);
  const all = Object.values(floor.rects), left = Math.min(...all.map((r) => r.x)), foot = Math.max(...all.map((r) => r.y + r.h)), k = plan.rooms[0]!.w / floor.rects[plan.rooms[0]!.name]!.w;
  /** From metres to the measure of the 3D floor, where y runs to the back. */
  const onPlan = (r: Box) => ({ x: (r.x - left) * k, y: (foot - r.y - r.h) * k, w: r.w * k, h: r.h * k });
  const ground = (e: PointerEvent) => {
    const b = stage.current!.getBoundingClientRect(), f = eye.current?.floor(e.clientX - b.left, e.clientY - b.top);
    return f ? { x: f.x / k + left, y: foot - f.y / k } : null;
  };
  const roomAt = (p: { x: number; y: number }, edge = 0) => Object.entries(floor.rects).find(([, r]) => p.x >= r.x + r.w * edge && p.x < r.x + r.w * (1 - edge) && p.y >= r.y + r.h * edge && p.y < r.y + r.h * (1 - edge))?.[0];
  /** Once, when the page opens, one room lifts out and goes back, so it is clear that rooms can be moved. */
  const [ready, setReady] = useState(false), [show, setShow] = useState(""), [met, setMet] = useState(false);
  useEffect(() => {
    if (!ready || met || locked || draft || names.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = plan.rooms.reduce((a, b) => (b.x + b.w - b.y > a.x + a.w - a.y ? b : a));
    const timers = [setTimeout(() => { setShow(r.name); hold.current?.pose({ ...Object.fromEntries(plan.rooms.map((o) => [o.name, o])), [r.name]: { ...r, x: r.x + 0.7, y: r.y - 0.5 } }, null); }, 700), setTimeout(() => { setShow(""); hold.current?.pose(null, null); }, 1500)];
    return () => { timers.forEach(clearTimeout); setShow(""); hold.current?.pose(null, null); };
  }, [ready, met]);
  const down = (e: PointerEvent, side: Side | null = null) => {
    if (locked || busy || e.button !== 0) return;
    setMet(true);
    const at = ground(e), name = side ? room : at && roomAt(at);
    press.current = at && name ? { name, side, x: e.clientX, y: e.clientY, at } : null;
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const from = press.current, p = from && ground(e);
    if (!from || !p || (!carry && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 7)) return;
    if (!carry) e.currentTarget.setPointerCapture(e.pointerId); // the panel stays as it is, so the floor never shifts under the finger
    const { name, side } = from, by = { x: p.x - from.at.x, y: p.y - from.at.y }, me = floor.rects[name]!;
    if (side) {
      const out = side === "right" ? by.x : side === "left" ? -by.x : side === "front" ? by.y : -by.y;
      const rects = resize(floor.rects, name, side, wallStep(floor.rects, name, side, out, units === "m" ? 0.1 : 0.0762));
      hold.current?.pose(Object.fromEntries(Object.entries(rects).map(([n, r]) => [n, onPlan(r)])), name);
      return setCarry({ side, name, rects, lines: guides(rects, name) });
    }
    const hand = { ...me, x: me.x + by.x, y: me.y + by.y }, over = roomAt(p, 0.2);
    const home = over === name || Math.hypot(by.x, by.y) < 0.3, place = home ? null : landing(floor.rects, name, hand);
    const rects = (over && !home && swap(floor.rects, name, over, floor.sizes)) || (place ? { ...floor.rects, [name]: place } : floor.rects);
    hold.current?.pose(Object.fromEntries(Object.entries(rects).map(([n, r]) => [n, onPlan(n === name ? hand : r)])), name);
    setCarry({ side, name, rects, lines: rects === floor.rects ? [] : guides(rects, name) });
  };
  /** A finger on a name is handled here with the rest of the floor, so its click that follows is only for the keyboard. */
  const touched = useRef(0);
  const up = (e: PointerEvent) => {
    touched.current = performance.now();
    const from = press.current, p = from && ground(e);
    if (carry && from && p && carry.rects !== floor.rects) {
      // The next floor starts from exactly what is on the screen.
      const sizes: Sizes = carry.side ? { ...now.sizes, [carry.name]: { w: carry.rects[carry.name]!.w, d: carry.rects[carry.name]!.h, from: "typed" } } : now.sizes;
      const next = floorFor({ ...now, places: carry.rects, drawing: null, sizes }), to = planOf(names, next.boxes), rs = Object.values(next.rects);
      const l = Math.min(...rs.map((r) => r.x)), f = Math.max(...rs.map((r) => r.y + r.h)), z = to.rooms[0]!.w / next.rects[to.rooms[0]!.name]!.w;
      const shown: Rects = carry.side ? carry.rects : { ...carry.rects, [carry.name]: { ...floor.rects[carry.name]!, x: floor.rects[carry.name]!.x + p.x - from.at.x, y: floor.rects[carry.name]!.y + p.y - from.at.y } };
      hold.current?.from({
        plan: { ...to, held: carry.side ? null : carry.name, rooms: to.rooms.map((r) => { const s = shown[r.name]!; return { ...r, x: (s.x - l) * z, y: (f - s.y - s.h) * z, w: s.w * z, h: s.h * z }; }) },
        mid: { x: (l + to.w / z / 2 - left) * k, y: (foot - (f - to.h / z / 2)) * k }, zoom: k / z,
      });
      put(carry.rects, carry.side ? carry.name : undefined);
      if (picked) setPicked(carry.name);
    } else if (carry) hold.current?.pose(null, null);
    else if (from && !from.side) setPicked(from.name === picked ? "" : from.name);
    press.current = null;
    setCarry(null);
  };
  const drop = () => { press.current = null; setCarry(null); hold.current?.pose(null, null); };
  const at = (carry?.rects ?? floor.rects)[carry?.name ?? room];

  return (
    <Screen
      className="lay" floor title={`Floor plan · ${nameOf(inspection)}`} light={lightOfAll(names.map((name) => ({ name, lit: true })))}
      top={<TopBar left={<RoundButton name="Back to the apartment" icon="back" to={back} />} title="Floor plan" right={!locked && <RoundButton name="Use a drawing of the floor" word="Drawing" icon="picture" onPress={() => setDrawing(true)} />} />}
      dock={locked ? undefined : <Dock>{draft && <RoundButton big name="Undo the last change" word="Undo" icon="undo" onPress={undo} />}<GoButton icon="check" busy={busy} onPress={save}>Save</GoButton></Dock>}
    >
      <div ref={stage} className="g-stage lay-stage" data-carry={carry ? "" : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={drop}>
        <FloorMap still glides deep names="always" pad={34} eye={eye} hold={hold} rooms={names.map((name) => ({ name, lit: true }))} drawn={boxes} current={carry?.name ?? (picked || null)} lifted={carry ? (carry.side ? null : carry.name) : show || null} onShown={(how) => setReady(how === "on")} onRoom={(name) => { if (!locked && performance.now() - touched.current > 400) setPicked(name); }} />
        {!locked && !carry && !room && names.length > 1 && <p className="lay-hint" aria-hidden><Glyph name="move" />Drag any room</p>}
        {at && !locked && <Measures key={carry?.name ?? room} eye={eye} r={onPlan(at)} size={{ w: at.w, d: at.h }} units={units} lines={(carry?.lines ?? []).map((g) => { const a = onPlan({ x: g.x1, y: g.y1, w: 0, h: 0 }), b = onPlan({ x: g.x2, y: g.y2, w: 0, h: 0 }); return [a, b] as const; })}
          ghost={Boolean(carry && !carry.side)} active={carry?.side ?? null} onDown={(e, side) => { e.stopPropagation(); down(e, side); }} />}
      </div>
      <Panel title={room || "Floor plan"} line={locked ? undefined : room ? `${areaText(floor.sizes[room]!, units)} · ${FROM[floor.sizes[room]!.from]}` : missing.length ? `Not on the drawing: ${missing.join(", ")}.` : now.drawing ? "Built from your drawing. Drag a room to move it." : "Drag a room to move it. Tap it to change its size."} live
        aside={!locked && (room ? <button type="button" className="lay-done" onClick={() => setPicked("")}><Glyph name="check" />Done</button> : unitsBar)}>
        {locked && <Locked id={id}>Reopen the report to change this</Locked>}
        {!room && <div className="lay-names" role="group" aria-label="Rooms">{names.map((n) => <button key={n} type="button" disabled={locked} onClick={() => setPicked(n)}><b>{n}</b><span>{sizeText(floor.sizes[n]!, units)}</span></button>)}</div>}
        {!locked && room && (
          <div className="lay-tools">
            <div className="lay-seg" role="group" aria-label="What to change">
              {TOOLS.map((t) => <button key={t.value} type="button" aria-pressed={tool === t.value} onClick={() => setTool(t.value)}>{t.name}</button>)}
            </div>
            {tool === "size" && <><div className="lay-sides">
              {([["w", "Width"], ["d", "Length"]] as const).map(([side, name]) => <Side key={`${room} ${side}`} name={name} metres={floor.sizes[room]![side]} units={units} onChange={(m) => measure(room, side, m)} />)}
            </div>
            <div className="lay-row">
              {unitsBar}
            </div></>}
            {tool === "look" && <Kinds kind={kindOf} onPick={setKind} />}
            {tool === "move" && <><p className="lay-say">Drag the room on the floor, or move it one step.</p><Moves room={room} go={(side) => nudge(floor.rects, room, side, floor.sizes)} rects={floor.rects} onChange={put} /></>}
          </div>
        )}
        <Problem>{problem}</Problem>
      </Panel>
      {drawing && <PlanSheet inspection={inspection} ai={ai} start={now.drawing?.rooms ?? {}} onBuild={build} onClose={() => setDrawing(false)} />}
    </Screen>
  );
}

const FROM: Record<SizeFrom, string> = { typed: "Set by hand", plan: "Printed on the drawing", scaled: "Measured on the drawing", usual: "Estimate" };

/** One side of a room: type it, or nudge it. */
function Side({ name, metres, units, onChange }: { name: string; metres: number; units: Units; onChange: (metres: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const read = typed === null ? null : readLength(typed, units);
  const wrong = typed !== null && !fits(read);
  const done = () => { if (typed !== null && fits(read) && lengthText(read, units) !== lengthText(metres, units)) onChange(read); if (!wrong) setTyped(null); };
  const grid = units === "m" ? 0.1 : 0.0254;
  const nudge = (by: number) => { setTyped(null); onChange(Math.min(LONGEST, Math.max(SHORTEST, (Math.round(metres / grid) + by) * grid))); };
  return (
    <div className="lay-side" data-wrong={wrong || undefined}>
      <button type="button" aria-label={`${name} smaller`} onClick={() => nudge(-1)}><Glyph name="minus" /></button>
      <label><span>{name}</span><input type="text" inputMode={units === "m" ? "decimal" : "text"} autoComplete="off" enterKeyHint="done" aria-invalid={wrong || undefined} value={typed ?? `${lengthText(metres, units)}${units === "m" ? " m" : ""}`} onFocus={() => setTyped(lengthText(metres, units))} onClick={(e) => { if (typed === null || typed === lengthText(metres, units)) e.currentTarget.select(); }} onChange={(e) => setTyped(e.target.value)} onBlur={() => { done(); setTyped(null); }} onKeyDown={(e) => { if (e.key === "Enter") { done(); if (!wrong) e.currentTarget.blur(); } }} /></label>
      <button type="button" aria-label={`${name} larger`} onClick={() => nudge(1)}><Glyph name="plus" /></button>
    </div>
  );
}

type Flat = { x: number; y: number };
const SIDES: { side: Side; name: string; at: [number, number] }[] = [{ side: "left", name: "left", at: [0, 0.5] }, { side: "right", name: "right", at: [1, 0.5] }, { side: "back", name: "back", at: [0.5, 1] }, { side: "front", name: "front", at: [0.5, 0] }];

/** The chosen room with its measures, and a handle on each wall. While a room is carried it shows where it will land and which walls line up. It follows the camera. */
function Measures({ eye, r, size, units, lines, ghost, active, onDown }: { eye: RefObject<Lens | null>; r: Omit<Rect, "name" | "kind">; size: { w: number; d: number }; units: Units; lines: (readonly [Flat, Flat])[]; ghost: boolean; active: Side | null; onDown: (e: PointerEvent, side: Side) => void }) {
  const box = useRef<HTMLDivElement>(null), live = useRef({ r, lines });
  live.current = { r, lines };
  const place = () => {
    const el = box.current, lens = eye.current, { r, lines } = live.current;
    if (!el || !lens) return;
    const on = (x: number, y: number, z = 0.06) => lens.at({ x, y, z });
    const path = (p: Flat[]) => p.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join("");
    el.querySelector(".lay-spot")!.setAttribute("d", `${path([on(r.x, r.y), on(r.x + r.w, r.y), on(r.x + r.w, r.y + r.h), on(r.x, r.y + r.h)])}Z`);
    el.querySelector(".lay-guides")!.setAttribute("d", lines.map(([a, b]) => path([on(a.x, a.y), on(b.x, b.y)])).join(""));
    const c = on(r.x + r.w / 2, r.y + r.h / 2);
    for (const [name, at] of [["w", [0.5, 1]], ["d", [1, 0.5]]] as const) { // just outside the room, clear of the handles
      const p = on(r.x + r.w * at[0], r.y + r.h * at[1]), far = Math.hypot(p.x - c.x, p.y - c.y) || 1;
      const x = Math.min(el.clientWidth - 38, Math.max(38, p.x + ((p.x - c.x) / far) * 44)), y = Math.max(14, p.y + ((p.y - c.y) / far) * 32);
      el.querySelector(`[data-side="${name}"]`)!.setAttribute("transform", `translate(${x} ${y})`);
    }
    const grip = el.querySelector<HTMLElement>(".lay-grip");
    if (grip) grip.style.transform = `translate(${c.x}px, ${c.y}px)`;
    for (const { side, at } of SIDES) { const p = on(r.x + r.w * at[0], r.y + r.h * at[1]), b = el.querySelector<HTMLElement>(`[data-wall="${side}"]`); if (b) b.style.transform = `translate(${p.x}px, ${p.y}px)`; }
  };
  useLayoutEffect(place);
  useEffect(() => {
    let frame = requestAnimationFrame(function each() { place(); frame = requestAnimationFrame(each); });
    return () => cancelAnimationFrame(frame);
  }, []);
  const tag = (name: string, metres: number) => { const text = lengthText(metres, units) + (units === "m" ? " m" : ""), wide = text.length * 7.4 + 16; return <g data-side={name}><rect x={-wide / 2} y={-12} width={wide} height={24} rx={12} /><text textAnchor="middle" y={4.5}>{text}</text></g>; };
  return (
    <div ref={box} className="lay-over" data-ghost={ghost || undefined} aria-hidden>
      <svg><path className="lay-spot" /><path className="lay-guides" />{!ghost && <>{tag("w", size.w)}{tag("d", size.d)}</>}{ghost && <><g data-side="w" /><g data-side="d" /></>}</svg>
      {!ghost && !active && <i className="lay-grip"><b><Glyph name="move" /></b></i>}
      {!ghost && SIDES.map(({ side }) => <i key={side} className="lay-wall" data-wall={side} data-on={active === side || undefined} onPointerDown={(e) => onDown(e, side)}><b /></i>)}
    </div>
  );
}

/** The chosen one is never hidden at the side. */
const inView = (el: HTMLElement | null) => { const box = el?.parentElement; if (el && box) box.scrollLeft = el.offsetLeft - box.offsetLeft - (box.clientWidth - el.offsetWidth) / 2; };

/** Which ready-made room it looks like. */
function Kinds({ kind, onPick }: { kind: RoomKind; onPick: (kind: RoomKind) => void }) {
  return (
    <div className="lay-kinds" role="group" aria-label="Looks like">
      {KINDS.map((k) => <button key={k} type="button" ref={kind === k ? inView : undefined} aria-pressed={kind === k} onClick={() => onPick(k)}><span><FloorMap mini rooms={[{ name: KIND_NAMES[k], lit: true }]} /></span>{KIND_NAMES[k]}</button>)}
    </div>
  );
}

/** Moving with buttons, for anyone who can't drag. */
function Moves({ room, rects, go, onChange }: { room: string; rects: Rects; go: (side: Side) => Rects; onChange: (rects: Rects) => void }) {
  return (
    <div className="lay-ways" role="group" aria-label={`Move ${room}`}>
      {WAYS.map(({ way, name, turn }) => {
        const next = go(way);
        return <button key={way} type="button" aria-label={`Move ${name.toLowerCase()}`} aria-disabled={next === rects || undefined} onClick={() => onChange(next)}><i style={{ rotate: `${turn}deg` }}><Glyph name="back" /></i>{name}</button>;
      })}
    </div>
  );
}
