import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import { areaText, fits, lengthText, LONGEST, readLength, SHORTEST, sizeText, type Units } from "../../../shared/measure.ts";
import type { Box, FloorPlan, Inspection, PlacedRoom, PlanRead, RoomSize } from "../../../shared/types.ts";
import { KINDS, type RoomKind } from "../art/kind.ts";
import { lightOfAll } from "../art/index.tsx";
import { PlanSheet } from "../dash/Plan.tsx";
import { LostScreen, Problem, useAct, useHealth } from "../desk/Page.tsx";
import { FloorMap } from "../floor/FloorMap.tsx";
import { change, floorOfPlan, floorOfRows, moveTo, rowsOfFloor, rowsOfPlan, step, type Drop, type Rows, type SizeFrom, type Sizes, type Way } from "../floor/layout.ts";
import { planOf, type Lens, type Plan } from "../floor/plan.ts";
import { Dock, Glyph, GoButton, Panel, RoundButton, Screen, tell, TopBar, WaitScreen } from "../kit/index.tsx";
import { askBeforeLeaving, go } from "../router.ts";
import { actions, useInspection } from "../store.ts";
import { nameOf, roomsOf } from "./Home.tsx";
import { Locked } from "./Record.tsx";

/* The floor, put together from ready-made 3D rooms. They show where a room is, not how it really looks, so nobody needs a drawing of the apartment. */

export const KIND_NAMES: Record<RoomKind, string> = { entrance: "Entrance", living: "Living room", kitchen: "Kitchen", bathroom: "Bathroom", bedroom: "Bedroom", laundry: "Laundry", balcony: "Balcony", dining: "Dining", office: "Office", room: "Plain room" };
const SIZES: { value: RoomSize; name: string }[] = [{ value: "s", name: "Small" }, { value: "m", name: "Medium" }, { value: "l", name: "Large" }];
const WAYS: { way: Way; name: string; turn: number }[] = [{ way: "left", name: "Left", turn: 0 }, { way: "back", name: "Back", turn: 90 }, { way: "front", name: "Front", turn: -90 }, { way: "right", name: "Right", turn: 180 }];

/** One thing at a time, so the floor keeps its room. */
type Tool = "size" | "look" | "move";
const TOOLS: { value: Tool; name: string }[] = [{ value: "size", name: "Size" }, { value: "look", name: "Look" }, { value: "move", name: "Move" }];

export default function Layout({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Builder inspection={inspection} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

/** What is on the screen and not saved yet. `drawing` is set while the floor follows a drawing, and `rows` is what it is otherwise. */
interface Draft { rows: Rows; drawing: Pick<FloorPlan, "rooms" | "wide" | "wideFrom"> | null; sizes: Sizes; units: Units }

function Builder({ inspection }: { inspection: Inspection }) {
  const { id, floorPlan } = inspection;
  const names = roomsOf(inspection).map((r) => r.name);
  const saved = useMemo((): Draft => ({
    rows: rowsOfFloor(names, inspection.layout), sizes: inspection.sizes ?? {}, units: inspection.units ?? "m",
    drawing: !inspection.layout?.length && floorPlan && Object.keys(floorPlan.rooms).length ? floorPlan : null,
  }), [inspection]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picked, setPicked] = useState("");
  const [tool, setTool] = useState<Tool>("size");
  const [drawing, setDrawing] = useState(false);
  const { act, busy, problem } = useAct();
  const ai = useHealth()?.ai ?? null;
  const now = draft ?? saved, { rows, units } = now;
  const own = now.drawing && floorPlan ? { ...now.drawing, photo: floorPlan.photo } : null;
  const floor = useMemo(() => (own ? floorOfPlan(names, own, now.sizes) : floorOfRows(rows, now.sizes)), [now, floorPlan]);
  const boxes = floor.boxes;
  const plan = useMemo(() => planOf(names, boxes), [boxes]);
  const room = names.includes(picked) ? picked : "";
  const locked = Boolean(inspection.finishedAt);
  const set = (part: Partial<Draft>) => setDraft({ ...now, ...part });
  const put = (next: Rows) => { if (next !== rows) set({ rows: next }); };
  const measure = (name: string, side: "w" | "d", metres: number) => { const { w, d } = floor.sizes[name]!; set({ sizes: { ...now.sizes, [name]: { w, d, [side]: metres, from: "typed" } } }); };
  const forget = (name: string) => { const { [name]: _, ...sizes } = now.sizes; set({ sizes }); };
  const back = `/i/${id}/walk`;
  const save = () => void act(() => (now.drawing ? actions.placeRooms(id, now.drawing.rooms, { wide: now.drawing.wide, wideFrom: now.drawing.wideFrom, sizes: now.sizes, units }) : actions.arrange(id, rows, { sizes: now.sizes, units })))
    .then((ok) => { if (ok) { setDraft(null); tell("Floor plan saved"); setTimeout(() => go(back)); } });
  /** What a drawing gave. Sizes a person typed stay. */
  const build = (rooms: Record<string, Box>, read?: PlanRead) => {
    const typed = Object.fromEntries(Object.entries(now.sizes).filter(([, s]) => s.from === "typed"));
    const wide = read ?? now.drawing ?? floorPlan;
    setPicked("");
    setDraft({ rows: rowsOfFloor(names), drawing: Object.keys(rooms).length ? { rooms, wide: wide?.wide ?? null, wideFrom: wide?.wideFrom ?? "judged" } : null, sizes: read ? { ...read.sizes, ...typed } : now.sizes, units: read?.units ?? units });
  };
  useEffect(() => (draft ? askBeforeLeaving("The floor plan isn’t saved yet. Leave anyway and lose the changes?") : undefined), [Boolean(draft)]);
  const missing = now.drawing ? names.filter((n) => !now.drawing!.rooms[n]) : [];
  const kindOf = plan.rooms.find((r) => r.name === room)?.kind ?? "room";
  const setKind = (kind: RoomKind) => {
    if (!now.drawing) return put(change(rows, room, { kind }));
    const box = now.drawing.rooms[room];
    if (box) set({ drawing: { ...now.drawing, rooms: { ...now.drawing.rooms, [room]: { ...box, kind } } } });
  };
  const toolNow: Tool = tool === "move" && now.drawing ? "size" : tool;
  const placed = rows.flat().find((r) => r.name === room)!;
  const unitsBar = <div className="lay-seg lay-units" role="group" aria-label="Units">{(["m", "ft"] as const).map((u) => <button key={u} type="button" aria-label={u === "m" ? "Metres" : "Feet"} aria-pressed={units === u} onClick={() => set({ units: u })}>{u}</button>)}</div>;

  // ---- carrying a room with a finger or the mouse
  const stage = useRef<HTMLDivElement>(null), eye = useRef<Lens | null>(null);
  const press = useRef<{ name: string; x: number; y: number } | null>(null);
  const [carry, setCarry] = useState<{ name: string; x: number; y: number; drop: Drop | null; line: [number, number, number, number] | null } | null>(null);
  const spot = (e: PointerEvent) => { const b = stage.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const under = (p: { x: number; y: number }) => {
    const f = eye.current?.floor(p.x, p.y);
    if (!f) return null;
    const x = Math.min(plan.w - 0.01, Math.max(0.01, f.x)), y = Math.min(plan.h - 0.01, Math.max(0.01, f.y));
    const r = plan.rooms.find((o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h);
    return r ? { r, u: (x - r.x) / r.w, v: (y - r.y) / r.h, inside: f.x > -0.4 && f.x < plan.w + 0.4 && f.y > -0.4 && f.y < plan.h + 0.4 } : null;
  };
  const aim = (name: string, p: { x: number; y: number }) => {
    const on = under(p);
    if (!on || !eye.current || now.drawing) return { drop: null, line: null };
    const row = rows.findIndex((x) => x.some((o) => o.name === on.r.name)), at = rows[row]!.findIndex((o) => o.name === on.r.name);
    const edge = on.v < 0.24 ? 0 : on.v > 0.76 ? 1 : null;
    const drop: Drop = edge !== null ? { between: row + edge } : { row, at: at + (on.u > 0.5 ? 1 : 0) };
    if (moveTo(rows, name, drop) === rows) return { drop: null, line: null };
    const y = on.r.y + on.r.h * (edge ?? 0), x = on.r.x + (on.u > 0.5 ? on.r.w : 0);
    const [a, b] = (edge !== null ? [{ x: 0, y }, { x: plan.w, y }] : [{ x, y: on.r.y }, { x, y: on.r.y + on.r.h }]).map((q) => eye.current!.at({ ...q, z: 0.95 }));
    return { drop, line: [a!.x, a!.y, b!.x, b!.y] as [number, number, number, number] };
  };
  const down = (e: PointerEvent) => {
    if (locked || busy || e.button !== 0) return;
    const p = spot(e), on = under(p);
    press.current = on?.inside ? { name: on.r.name, ...p } : null;
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const from = press.current;
    if (!from) return;
    const p = spot(e);
    if (now.drawing || (!carry && Math.hypot(p.x - from.x, p.y - from.y) < 9)) return;
    if (!carry) { e.currentTarget.setPointerCapture(e.pointerId); setPicked(from.name); }
    setCarry({ name: from.name, ...p, ...aim(from.name, p) });
  };
  /** A finger on a name is handled here with the rest of the floor, so its click that follows is only for the keyboard. */
  const touched = useRef(0);
  const up = () => {
    touched.current = performance.now();
    if (carry?.drop) put(moveTo(rows, carry.name, carry.drop));
    else if (press.current && !carry) setPicked(press.current.name === picked ? "" : press.current.name);
    press.current = null;
    setCarry(null);
  };

  return (
    <Screen
      className="lay" floor title={`Floor plan · ${nameOf(inspection)}`} light={lightOfAll(names.map((name) => ({ name, lit: true })))}
      top={<TopBar left={<RoundButton name="Back to the apartment" icon="back" to={back} />} title="Floor plan" right={!locked && <RoundButton name="Use a drawing of the floor" word="Drawing" icon="picture" onPress={() => setDrawing(true)} />} />}
      dock={locked ? undefined : <Dock>{draft && <RoundButton big name="Undo all changes" icon="undo" onPress={() => { setDraft(null); setPicked(""); }} />}<GoButton icon="check" busy={busy} onPress={save}>Save</GoButton></Dock>}
    >
      <div ref={stage} className="g-stage lay-stage" data-carry={carry ? "" : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; setCarry(null); }}>
        <FloorMap still glides deep names="always" eye={eye} rooms={names.map((name) => ({ name, lit: true }))} drawn={boxes} current={picked || null} lifted={carry?.name ?? null} onRoom={(name) => { if (!locked && performance.now() - touched.current > 400) setPicked(name); }} />
        {room && !carry && <Ruler eye={eye} plan={plan} room={room} size={floor.sizes[room]!} units={units} />}
        {carry?.line && <svg className="lay-line" aria-hidden><line x1={carry.line[0]} y1={carry.line[1]} x2={carry.line[2]} y2={carry.line[3]} /></svg>}
        {carry && <i className="lay-chip" aria-hidden style={{ transform: `translate(${carry.x}px, ${carry.y}px) translate(-50%, -150%)` }}>{carry.name}</i>}
      </div>
      <Panel title={room || "Floor plan"} line={locked ? undefined : room ? `${areaText(floor.sizes[room]!, units)} · ${FROM[floor.sizes[room]!.from]}` : missing.length ? `Not on the drawing: ${missing.join(", ")}.` : now.drawing ? "Built from your drawing. Tap a room to edit." : "Drag a room to move it. Tap it to change it."} live
        aside={!locked && (room ? <button type="button" className="lay-done" onClick={() => setPicked("")}><Glyph name="check" />Done</button> : unitsBar)}>
        {locked && <Locked id={id}>Reopen the report to change this</Locked>}
        {!room && <div className="lay-names" role="group" aria-label="Rooms">{!locked && now.drawing && <button type="button" onClick={() => set({ drawing: null, rows: rowsOfPlan(boxes) })}><b>Move rooms</b></button>}{names.map((n) => <button key={n} type="button" disabled={locked} onClick={() => setPicked(n)}><b>{n}</b><span>{sizeText(floor.sizes[n]!, units)}</span></button>)}</div>}
        {!locked && room && (
          <div className="lay-tools">
            <div className="lay-seg" role="group" aria-label="What to change">
              {TOOLS.filter((t) => t.value !== "move" || !now.drawing).map((t) => <button key={t.value} type="button" aria-pressed={toolNow === t.value} onClick={() => setTool(t.value)}>{t.name}</button>)}
            </div>
            {toolNow === "size" && <><div className="lay-sides">
              {([["w", "Width"], ["d", "Length"]] as const).map(([side, name]) => <Side key={`${room} ${side}`} name={name} metres={floor.sizes[room]![side]} units={units} onChange={(m) => measure(room, side, m)} />)}
            </div>
            <div className="lay-row">
              {!now.drawing ? <Quick room={placed} sized={Boolean(now.sizes[room])} onSize={(size) => { const { [room]: _, ...sizes } = now.sizes; set({ sizes, rows: change(rows, room, { size }) }); }} />
                : now.sizes[room]?.from === "typed" && <button type="button" className="lay-done" onClick={() => forget(room)}><Glyph name="undo" />Automatic size</button>}
              {unitsBar}
            </div></>}
            {toolNow === "look" && <Kinds kind={kindOf} onPick={setKind} />}
            {toolNow === "move" && <Moves room={placed} rows={rows} onChange={put} />}
          </div>
        )}
        <Problem>{problem}</Problem>
      </Panel>
      {drawing && <PlanSheet inspection={inspection} ai={ai} start={now.drawing?.rooms ?? {}} onBuild={build} onClose={() => setDrawing(false)} />}
    </Screen>
  );
}

const FROM: Record<SizeFrom, string> = { typed: "Typed in", plan: "Printed on the drawing", scaled: "Measured on the drawing", usual: "Estimate" };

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

/** Measuring lines along two sides of the chosen room. They follow the camera while it moves. */
function Ruler({ eye, plan, room, size, units }: { eye: RefObject<Lens | null>; plan: Plan; room: string; size: { w: number; d: number }; units: Units }) {
  const w = useRef<SVGGElement>(null), d = useRef<SVGGElement>(null);
  useEffect(() => {
    let frame = 0;
    const r = plan.rooms.find((x) => x.name === room)!;
    const lay = (g: SVGGElement | null, a: { x: number; y: number }, b: { x: number; y: number }) => {
      const lens = eye.current;
      if (!g || !lens) return;
      const p = lens.at({ ...a, z: 0.06 }), q = lens.at({ ...b, z: 0.06 }), long = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const nx = (-(q.y - p.y) / long) * 6, ny = ((q.x - p.x) / long) * 6;
      g.querySelector("path")!.setAttribute("d", `M${p.x} ${p.y}L${q.x} ${q.y}M${p.x - nx} ${p.y - ny}L${p.x + nx} ${p.y + ny}M${q.x - nx} ${q.y - ny}L${q.x + nx} ${q.y + ny}`);
      // The words stand just outside the room, so two short sides never cover each other.
      const c = lens.at({ x: r.x + r.w / 2, y: r.y + r.h / 2, z: 0 }), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, off = Math.hypot(mx - c.x, my - c.y) || 1;
      g.querySelector("g")!.setAttribute("transform", `translate(${mx + ((mx - c.x) / off) * 26} ${my + ((my - c.y) / off) * 18})`);
    };
    const each = () => {
      const e = 0.12;
      lay(w.current, { x: r.x + e, y: r.y + e }, { x: r.x + r.w - e, y: r.y + e });
      lay(d.current, { x: r.x + r.w - e, y: r.y + e }, { x: r.x + r.w - e, y: r.y + r.h - e });
      frame = requestAnimationFrame(each);
    };
    each();
    return () => cancelAnimationFrame(frame);
  }, [plan, room]);
  const tag = (text: string) => { const wide = text.length * 7.4 + 16; return <><path /><g><rect x={-wide / 2} y={-12} width={wide} height={24} rx={12} /><text textAnchor="middle" y={4.5}>{text}</text></g></>; };
  return <svg className="lay-ruler" aria-hidden><g ref={w}>{tag(lengthText(size.w, units) + (units === "m" ? " m" : ""))}</g><g ref={d}>{tag(lengthText(size.d, units) + (units === "m" ? " m" : ""))}</g></svg>;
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

/** Quick sizes, for a floor of ready-made rooms. */
const Quick = ({ room, sized, onSize }: { room: PlacedRoom; sized: boolean; onSize: (size: RoomSize) => void }) => (
  <div className="lay-seg" role="group" aria-label={`Size of ${room.name}`}>
    {SIZES.map((s) => <button key={s.value} type="button" aria-label={s.name} aria-pressed={!sized && room.size === s.value} onClick={() => onSize(s.value)}>{s.value.toUpperCase()}</button>)}
  </div>
);

/** Moving with buttons, for anyone who can't drag. */
function Moves({ room, rows, onChange }: { room: PlacedRoom; rows: Rows; onChange: (rows: Rows) => void }) {
  return (
    <div className="lay-ways" role="group" aria-label={`Move ${room.name}`}>
      {WAYS.map(({ way, name, turn }) => {
        const next = step(rows, room.name, way);
        return <button key={way} type="button" aria-label={`Move ${name.toLowerCase()}`} aria-disabled={next === rows || undefined} onClick={() => onChange(next)}><i style={{ rotate: `${turn}deg` }}><Glyph name="back" /></i></button>;
      })}
    </div>
  );
}
