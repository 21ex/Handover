import { useMemo, useRef, useState, type PointerEvent } from "react";
import type { Inspection, PlacedRoom, RoomSize } from "../../../shared/types.ts";
import { KINDS, type RoomKind } from "../art/kind.ts";
import { lightOfAll } from "../art/index.tsx";
import { PlanSheet } from "../dash/Plan.tsx";
import { LostScreen, Problem, useAct, useHealth } from "../desk/Page.tsx";
import { FloorMap } from "../floor/FloorMap.tsx";
import { boxesOf, change, moveTo, rowsOfFloor, step, type Drop, type Rows, type Way } from "../floor/layout.ts";
import { planOf, type Lens } from "../floor/plan.ts";
import { Dock, Glyph, GoButton, Panel, RoundButton, Screen, tell, TopBar, WaitScreen } from "../kit/index.tsx";
import { go } from "../router.ts";
import { actions, useInspection } from "../store.ts";
import { nameOf, roomsOf } from "./Home.tsx";
import { Locked } from "./Record.tsx";

/* The floor, put together from ready-made 3D rooms. They show where a room is, not how it really looks, so nobody needs a drawing of the apartment. */

export const KIND_NAMES: Record<RoomKind, string> = { entrance: "Entrance", living: "Living room", kitchen: "Kitchen", bathroom: "Bathroom", bedroom: "Bedroom", laundry: "Laundry", balcony: "Balcony", dining: "Dining", office: "Office", room: "Plain room" };
const SIZES: { value: RoomSize; name: string }[] = [{ value: "s", name: "Small" }, { value: "m", name: "Medium" }, { value: "l", name: "Large" }];
const WAYS: { way: Way; name: string; turn: number }[] = [{ way: "left", name: "Left", turn: 0 }, { way: "back", name: "Back", turn: 90 }, { way: "front", name: "Front", turn: -90 }, { way: "right", name: "Right", turn: 180 }];

export default function Layout({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Builder inspection={inspection} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

function Builder({ inspection }: { inspection: Inspection }) {
  const { id } = inspection;
  const names = roomsOf(inspection).map((r) => r.name);
  const saved = useMemo(() => rowsOfFloor(names, inspection.layout), [inspection]);
  const [draft, setDraft] = useState<Rows | null>(null);
  const [picked, setPicked] = useState("");
  const [drawing, setDrawing] = useState(false);
  const { act, busy, problem } = useAct();
  const ai = useHealth()?.ai ?? null;
  const rows = draft ?? saved;
  const boxes = useMemo(() => boxesOf(rows), [rows]);
  const plan = useMemo(() => planOf(names, boxes), [boxes]);
  const room = rows.flat().find((r) => r.name === picked);
  const locked = Boolean(inspection.finishedAt);
  const put = (next: Rows) => { if (next !== rows) setDraft(next); };
  const back = `/i/${id}/walk`;
  const save = () => void act(() => actions.arrange(id, rows)).then((ok) => { if (ok) { tell("Floor plan saved"); go(back); } });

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
    if (!on || !eye.current) return { drop: null, line: null };
    const row = rows.findIndex((x) => x.some((o) => o.name === on.r.name)), at = rows[row]!.findIndex((o) => o.name === on.r.name);
    const edge = on.v < 0.24 ? 0 : on.v > 0.76 ? 1 : null;
    const drop: Drop = edge !== null ? { between: row + edge } : { row, at: at + (on.u > 0.5 ? 1 : 0) };
    if (moveTo(rows, name, drop) === rows) return { drop: null, line: null };
    const y = on.r.y + on.r.h * (edge ?? 0), x = on.r.x + (on.u > 0.5 ? on.r.w : 0);
    const [a, b] = (edge !== null ? [{ x: 0, y }, { x: plan.w, y }] : [{ x, y: on.r.y }, { x, y: on.r.y + on.r.h }]).map((q) => eye.current!.at({ ...q, z: 0.95 }));
    return { drop, line: [a!.x, a!.y, b!.x, b!.y] as [number, number, number, number] };
  };
  const down = (e: PointerEvent) => {
    if (locked || busy || e.button !== 0 || (e.target as Element).closest("button")) return;
    const p = spot(e), on = under(p);
    press.current = on?.inside ? { name: on.r.name, ...p } : null;
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const from = press.current;
    if (!from) return;
    const p = spot(e);
    if (!carry && Math.hypot(p.x - from.x, p.y - from.y) < 9) return;
    if (!carry) { e.currentTarget.setPointerCapture(e.pointerId); setPicked(from.name); }
    setCarry({ name: from.name, ...p, ...aim(from.name, p) });
  };
  const up = () => {
    if (carry?.drop) put(moveTo(rows, carry.name, carry.drop));
    else if (press.current && !carry) setPicked(press.current.name === picked ? "" : press.current.name);
    press.current = null;
    setCarry(null);
  };

  return (
    <Screen
      className="lay" title={`Floor plan · ${nameOf(inspection)}`} light={lightOfAll(names.map((name) => ({ name, lit: true })))}
      top={<TopBar left={<RoundButton name="Back to the apartment" icon="back" to={back} />} title="Floor plan" right={!locked && <RoundButton name="Use a drawing of the floor" word="Drawing" icon="picture" onPress={() => setDrawing(true)} />} />}
      dock={locked ? undefined : <Dock>{draft && <RoundButton big name="Undo all changes" icon="undo" onPress={() => { setDraft(null); setPicked(""); }} />}<GoButton icon="check" busy={busy} onPress={save}>Save</GoButton></Dock>}
    >
      <div ref={stage} className="g-stage lay-stage" data-carry={carry ? "" : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; setCarry(null); }}>
        <FloorMap still glides deep names="always" eye={eye} rooms={names.map((name) => ({ name, lit: true }))} drawn={boxes} current={picked || null} lifted={carry?.name ?? null} onRoom={() => {}} />
        {carry?.line && <svg className="lay-line" aria-hidden><line x1={carry.line[0]} y1={carry.line[1]} x2={carry.line[2]} y2={carry.line[3]} /></svg>}
        {carry && <i className="lay-chip" aria-hidden style={{ transform: `translate(${carry.x}px, ${carry.y}px) translate(-50%, -150%)` }}>{carry.name}</i>}
      </div>
      <Panel title={room?.name ?? "Floor plan"} line={locked ? undefined : room ? undefined : "Drag a room to move it. Tap it to change it."} live>
        {locked && <Locked id={id}>Reopen the report to change this</Locked>}
        {!locked && !room && <div className="lay-names" role="group" aria-label="Rooms">{names.map((n) => <button key={n} type="button" onClick={() => setPicked(n)}>{n}</button>)}</div>}
        {!locked && room && <Tools room={room} rows={rows} onChange={put} onDone={() => setPicked("")} />}
        <Problem>{problem}</Problem>
      </Panel>
      {drawing && <PlanSheet inspection={inspection} ai={ai} onClose={() => { setDrawing(false); setDraft(null); }} />}
    </Screen>
  );
}

/** The chosen one is never hidden at the side. */
const inView = (el: HTMLElement | null) => { const box = el?.parentElement; if (el && box) box.scrollLeft = el.offsetLeft - box.offsetLeft - (box.clientWidth - el.offsetWidth) / 2; };

/** What can be done with one room: which ready-made one it is, how big, and where it goes. */
function Tools({ room, rows, onChange, onDone }: { room: PlacedRoom; rows: Rows; onChange: (rows: Rows) => void; onDone: () => void }) {
  return (
    <div className="lay-tools">
      <div className="lay-kinds" role="group" aria-label="Looks like">
        {KINDS.map((kind) => (
          <button key={kind} type="button" ref={room.kind === kind ? inView : undefined} aria-pressed={room.kind === kind} onClick={() => onChange(change(rows, room.name, { kind }))}>
            <span><FloorMap mini rooms={[{ name: KIND_NAMES[kind], lit: true }]} /></span>{KIND_NAMES[kind]}
          </button>
        ))}
      </div>
      <div className="lay-sizes" role="group" aria-label="Size">{SIZES.map((s) => <button key={s.value} type="button" aria-pressed={room.size === s.value} onClick={() => onChange(change(rows, room.name, { size: s.value }))}>{s.name}</button>)}</div>
      <div className="lay-ways" role="group" aria-label={`Move ${room.name}`}>
        {WAYS.map(({ way, name, turn }) => {
          const next = step(rows, room.name, way);
          return <button key={way} type="button" aria-label={`Move ${name.toLowerCase()}`} aria-disabled={next === rows || undefined} onClick={() => onChange(next)}><i style={{ rotate: `${turn}deg` }}><Glyph name="back" /></i><span>{name}</span></button>;
        })}
        <button type="button" onClick={onDone}><i><Glyph name="check" /></i><span>Done</span></button>
      </div>
    </div>
  );
}
