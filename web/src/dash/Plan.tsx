import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Mark } from "../../../shared/map.ts";
import type { Box, FloorPlan, Health, Inspection, PlanRead } from "../../../shared/types.ts";
import { Problem, useAct } from "../desk/Page.tsx";
import { Dot, type MapRoom } from "../floor/FloorMap.tsx";
import { Glyph, GoButton, Sheet } from "../kit/index.tsx";
import { roomsOf } from "../pages/Home.tsx";
import { actions, photoUrl, shrinkPhoto } from "../store.ts";

const pc = (n: number) => `${(n * 100).toFixed(2)}%`;
const at = (b: Box) => ({ left: pc(b.x), top: pc(b.y), width: pc(b.w), height: pc(b.h) });
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** The manager's own drawing with the marks on it. A mark nobody has placed is somewhere in its room, so those stand in a row. */
export function PlanPicture({ plan, rooms, marks, picked, onMark }: { plan: FloorPlan; rooms: MapRoom[]; marks: Mark[]; picked?: string; onMark: (m: Mark) => void }) {
  const placed = marks.filter((m) => plan.rooms[m.item.room]);
  const away = marks.length - placed.length;
  return (
    <div className="d-plan" style={{ aspectRatio: `${plan.photo.width} / ${plan.photo.height}` }}>
      <img src={photoUrl(plan.photo)} alt="Floor plan" />
      {rooms.map((r) => plan.rooms[r.name] && <i key={r.name} className="d-plan-room" style={at(plan.rooms[r.name]!)}><span>{r.name}</span></i>)}
      {placed.map((m) => {
        const box = plan.rooms[m.item.room]!, free = placed.filter((x) => x.item.room === m.item.room && !x.item.spot), n = free.indexOf(m);
        const spot = m.item.spot ?? { x: (n + 1) / (free.length + 1), y: 0.62 };
        return <button key={m.item.id} type="button" className="d-pin" aria-label={m.says} title={m.item.name} aria-pressed={picked === m.item.id} style={{ left: pc(box.x + box.w * spot.x), top: pc(box.y + box.h * spot.y) }} onClick={() => onMark(m)}><Dot mark={m} /></button>;
      })}
      {away > 0 && <p className="d-plan-note">{away} in rooms that aren’t on the plan</p>}
    </div>
  );
}

/** A drawing of the floor. AI reads the rooms and sizes as soon as it is added. What comes out stands in 3D on the page behind this, and is saved there by a person. */
export function PlanSheet({ inspection, ai, start, onBuild, onClose }: { inspection: Inspection; ai: Health["ai"] | null; start: Record<string, Box>; onBuild: (rooms: Record<string, Box>, read?: PlanRead) => void; onClose: () => void }) {
  const { id, floorPlan: plan } = inspection;
  const names = roomsOf(inspection).map((r) => r.name);
  const [boxes, setBoxes] = useState<Record<string, Box>>(start);
  const [room, setRoom] = useState(names.find((n) => !start[n]) ?? names[0] ?? "");
  const [reading, setReading] = useState(false);
  const { act, busy, problem } = useAct();
  const input = useRef<HTMLInputElement>(null);
  const put = (name: string, box: Box | null) => setBoxes((now) => { const next = { ...now }; if (box) next[name] = box; else delete next[name]; return next; });
  const drawn = (box: Box) => { put(room, box); setRoom(names.find((n) => n !== room && !boxes[n]) ?? room); };
  const read = async () => {
    setReading(true);
    try {
      const found = await actions.readFloorPlan(id);
      if (!Object.keys(found.rooms).length) throw new Error("AI couldn’t find these rooms. Draw a box over each one.");
      onBuild(found.rooms, found);
      return true;
    } finally { setReading(false); }
  };

  return (
    <Sheet title="Floor plan" onClose={onClose}>
      {(close) => {
        const add = (file?: File) => file && void act(async () => {
          await actions.addFloorPlan(id, await shrinkPhoto(file));
          setBoxes({}); setRoom(names[0] ?? "");
          if (ai?.ready && (await read())) close();
        });
        return (
          <div className="d-planner">
            <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { add(e.target.files?.[0]); e.target.value = ""; }} />
            {!plan ? (
              <>
                <p className="d-dim">{ai?.ready ? "AI reads the rooms and sizes, and builds it in 3D." : "Add a picture, then draw a box over each room."}</p>
                <Problem>{problem}</Problem>
                <GoButton icon={null} first="picture" busy={busy} onPress={() => input.current?.click()}>Choose a picture</GoButton>
              </>
            ) : (
              <>
                <p role="status">{reading ? "Reading the rooms and sizes" : `Draw a box over the ${room}.`}</p>
                <Drawing plan={plan} boxes={boxes} room={room} locked={busy} reading={reading} onDraw={drawn} onPick={setRoom} onChange={put} />
                {!reading && <div className="d-filter" role="group" aria-label="Rooms">{names.map((n) => <button key={n} type="button" aria-pressed={n === room} onClick={() => setRoom(n)}>{boxes[n] && <Glyph name="check" />}{n}</button>)}</div>}
                <Problem>{problem}</Problem>
                {!reading && (
                  <div className="d-planner-do">
                    {ai?.ready && <button type="button" className="d-btn" disabled={busy} onClick={() => void act(async () => { if (await read()) close(); })}><Glyph name="search" />Read with AI</button>}
                    {boxes[room] && <button type="button" className="d-btn" onClick={() => put(room, null)}><Glyph name="close" />Clear {room}</button>}
                    <button type="button" className="d-btn" disabled={busy} onClick={() => input.current?.click()}><Glyph name="picture" />New picture</button>
                    <button type="button" className="d-btn" disabled={busy} onClick={() => void act(() => actions.removeFloorPlan(id)).then((ok) => { if (ok) { onBuild({}); close(); } })}><Glyph name="trash" />Remove</button>
                    <GoButton icon={null} busy={busy} disabled={!Object.keys(boxes).length} onPress={() => { onBuild(boxes); close(); }}>Build in 3D</GoButton>
                  </div>
                )}
              </>
            )}
          </div>
        );
      }}
    </Sheet>
  );
}

/** The picture to draw on. Drag over empty space to draw the chosen room, drag a box to move it, or its corner to size it. Arrow keys move the chosen box, with Shift they size it. */
function Drawing({ plan, boxes, room, locked, reading, onDraw, onPick, onChange }: { plan: FloorPlan; boxes: Record<string, Box>; room: string; locked: boolean; reading: boolean; onDraw: (b: Box) => void; onPick: (room: string) => void; onChange: (room: string, b: Box) => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: "draw" | "move" | "size"; name: string; from: { x: number; y: number }; box: Box } | null>(null);
  const [fresh, setFresh] = useState<Box | null>(null);
  const where = (e: PointerEvent) => { const r = sheet.current!.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) }; };
  const span = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  const move = (b: Box, dx: number, dy: number): Box => ({ ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) });
  const size = (b: Box, dx: number, dy: number): Box => ({ ...b, w: clamp(b.w + dx, 0.04, 1 - b.x), h: clamp(b.h + dy, 0.04, 1 - b.y) });
  const down = (e: PointerEvent<HTMLElement>) => {
    if (locked || e.button !== 0) return;
    const on = (e.target as Element).closest<HTMLElement>("[data-box]"), name = on?.dataset.box ?? room, from = where(e);
    sheet.current!.setPointerCapture(e.pointerId);
    if (on) onPick(name);
    drag.current = { kind: !on ? "draw" : (e.target as Element).closest("[data-corner]") ? "size" : "move", name, from, box: boxes[name] ?? { ...from, w: 0, h: 0 } };
  };
  const go = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = where(e);
    if (d.kind === "draw") return setFresh(span(d.from, p));
    onChange(d.name, (d.kind === "move" ? move : size)(d.box, p.x - d.from.x, p.y - d.from.y));
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setFresh(null);
    if (d?.kind === "draw") { const b = span(d.from, where(e)); if (b.w > 0.03 && b.h > 0.03) onDraw(b); }
  };
  const keys = (e: KeyboardEvent, name: string) => {
    const by = ({ ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] } as Record<string, [number, number]>)[e.key];
    if (!by || locked) return;
    e.preventDefault();
    onChange(name, (e.shiftKey ? size : move)(boxes[name]!, by[0], by[1]));
  };
  return (
    <div ref={sheet} className="d-plan drawing" data-reading={reading || undefined} style={{ aspectRatio: `${plan.photo.width} / ${plan.photo.height}` }} onPointerDown={down} onPointerMove={go} onPointerUp={up} onPointerCancel={() => { drag.current = null; setFresh(null); }}>
      <img src={photoUrl(plan.photo)} alt="Your floor plan" draggable={false} />
      {Object.entries(boxes).map(([name, b]) => (
        <button key={name} type="button" className="d-plan-room" data-box={name} aria-pressed={name === room} aria-label={`${name}. Arrow keys move it, with Shift they size it.`} style={at(b)} onKeyDown={(e) => keys(e, name)} onFocus={() => onPick(name)}><span>{name}</span><i data-corner /></button>
      ))}
      {fresh && <i className="d-plan-room" data-fresh style={at(fresh)} />}
    </div>
  );
}
