import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { canFinish, changeOf, summarize } from "../../../shared/compare.ts";
import type { Health, Inspection } from "../../../shared/types.ts";
import { marksOf } from "../../../shared/map.ts";
import { lightOfAll, type BuildingRoom } from "../art/index.tsx";
import { drawnOf } from "../floor/layout.ts";
import { FloorMap } from "../floor/FloorMap.tsx";
import { AddWays } from "../desk/AddWays.tsx";
import { plainError } from "../desk/format.ts";
import { Problem, useAct, useHealth } from "../desk/Page.tsx";
import { Dock, Glyph, GoButton, MenuSheet, Panel, Qr, RoundButton, Screen, Sheet, SheetRow, TopBar, useWide } from "../kit/index.tsx";
import { go } from "../router.ts";
import { actions } from "../store.ts";
import { Link } from "../ui.tsx";

/* The building before there is an apartment. Nothing has been checked, so nothing is lit. */
export const EMPTY: BuildingRoom[] = ["Entrance", "Living room", "Kitchen", "Bathroom", "Bedroom", "Laundry", "Balcony"].map((name) => ({ name, lit: false, done: 0, total: 1 }));

/** The rooms in walking order. One is lit once every item in it has an answer. */
export function roomsOf(inspection: Inspection): BuildingRoom[] {
  return [...new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)])].flatMap((name) => {
    const items = inspection.items.filter((i) => i.room === name);
    const done = items.filter((i) => changeOf(i) !== "to_do").length;
    return items.length ? [{ name, lit: done === items.length, done, total: items.length }] : [];
  });
}
export const nameOf = (i: Inspection) => i.unit || i.building || i.sourceFile;

function whatIsNext(inspection: Inspection, rooms: BuildingRoom[]): string {
  const s = summarize(inspection.items);
  const left = s.toDecide - s.decided;
  if (inspection.finishedAt) return "Finished";
  if (s.entered < s.total) return `${rooms.filter((r) => r.lit).length} of ${rooms.length} rooms`;
  if (left > 0) return `${left} to decide`;
  return canFinish(inspection).ok ? "Ready" : "Empty";
}

/** The phone's first screen. On a computer it is the dashboard's, from dash/Apartments.tsx. */
export default function Home(_: { id: string; room?: string }) {
  const health = useHealth();
  const wide = useWide();
  const [all, setAll] = useState<Inspection[] | null>(null);
  const [listProblem, setListProblem] = useState("");
  const [open, setOpen] = useState<{ what: "menu" | "card" | "delete" | "add"; inspection?: Inspection } | null>(null);
  const file = useLoadFile();
  const load = () => actions.list().then((l) => { setAll([...l].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); setListProblem(""); }, (e) => setListProblem(plainError(e)));
  useEffect(() => { void load(); }, []);

  const first = all?.length === 0;
  const more = <RoundButton name="Menu" icon="info" onPress={() => setOpen({ what: "menu" })} />;
  const add = () => setOpen({ what: "add" });
  const pick = <GoButton icon={null} busy={Boolean(file.loading)} onPress={add}>{file.loading ? `Reading ${file.loading}` : "Add an apartment"}</GoButton>;
  const trouble = <Trouble>{file.problem || listProblem}</Trouble>;

  return (
    <div {...file.drop}>
      <Screen
        className={first ? "home home-first" : "home"}
        top={<TopBar left={more} title={first ? undefined : "Apartments"} right={!first && <RoundButton name="Add an apartment" icon="plus" busy={Boolean(file.loading)} onPress={add} />} />}
        light={all?.length ? lightOfAll(roomsOf(all[0]!)) : undefined}
        dock={first ? <Dock>{pick}</Dock> : undefined}
      >
        {first ? (
          <>
            <div className="g-stage home-dark"><FloorMap mini rooms={EMPTY} /></div>
            <Panel title="What changed since move-in?" line="Add an apartment, or try the sample first.">{trouble}<GoButton quiet icon={null} busy={Boolean(file.loading)} onPress={() => void file.sample()}>Try the sample apartment</GoButton></Panel>
          </>
        ) : (
          <>
            <h1 className="sr-only">Apartments</h1>
            {trouble}
            {all && <Cards all={all} onMore={(inspection) => setOpen({ what: "card", inspection })} />}
          </>
        )}
        <input ref={file.input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { const box = e.target; void file.load(box.files).then(() => { box.value = ""; }); }} />
        {file.over && <div className="home-over"><p>Let go to load it</p></div>}
      </Screen>
      {open?.what === "menu" && <AppSheet health={health} onClose={() => setOpen(null)} />}
      {open?.what === "add" && <AddWays onLoad={file.choose} onClose={() => setOpen((now) => (now?.what === "add" ? null : now))} />}
      {open?.what === "card" && (
        <MenuSheet inspection={open.inspection!} onClose={() => setOpen((now) => (now?.what === "card" ? null : now))}>
          <SheetRow icon="trash" onPress={() => setOpen({ what: "delete", inspection: open.inspection })}>{`Delete ${nameOf(open.inspection!)}`}</SheetRow>
        </MenuSheet>
      )}
      {open?.what === "delete" && <DeleteSheet inspection={open.inspection!} onClose={() => setOpen(null)} onGone={load} />}
    </div>
  );
}

const Trouble = ({ children }: { children: string }) => (children ? <p className="home-trouble g-glass flat" role="alert"><Glyph name="info" /><span>{children}</span></p> : null);

/** Picking or dropping one Excel file, reading it, and opening what was in it. */
export function useLoadFile() {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState("");
  const [problem, setProblem] = useState("");

  const load = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || loading) return;
    setProblem("");
    if (files.length > 1) return setProblem("Load one file at a time. Each file is one apartment.");
    if (!/\.xlsx$/i.test(file.name)) {
      return setProblem(/\.(xls|xlsm|csv|numbers|ods)$/i.test(file.name)
        ? `Open ${file.name} in Excel, save it as an Excel Workbook (.xlsx), and load that.`
        : `${file.name} isn’t an Excel file. Choose one that ends in .xlsx.`);
    }
    setLoading(file.name);
    try {
      const made = await actions.importFile(file);
      go(`/i/${made.id}`);
    } catch (e) {
      setProblem(plainError(e));
      setLoading("");
    }
  };
  const sample = async () => {
    if (loading) return;
    setProblem("");
    setLoading("the sample");
    try { go(`/i/${(await actions.loadSample()).id}`); } catch (e) { setProblem(plainError(e)); setLoading(""); }
  };
  const holdsFile = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const move = (e: DragEvent, by: number) => {
    if (!holdsFile(e)) return;
    e.preventDefault();
    depth.current = Math.max(0, depth.current + by);
    setOver(depth.current > 0);
  };
  const drop = {
    onDragEnter: (e: DragEvent) => move(e, 1),
    onDragLeave: (e: DragEvent) => move(e, -1),
    onDragOver: (e: DragEvent) => { if (holdsFile(e)) e.preventDefault(); },
    onDrop: (e: DragEvent) => {
      if (!holdsFile(e)) return;
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      void load(e.dataTransfer.files);
    },
  };
  return { input, load, sample, over, loading, problem, drop, choose: () => input.current?.click() };
}

const MOST_DOTS = 8;

/** One apartment at a time on a phone, and a grid when there is room. */
function Cards({ all, onMore }: { all: Inspection[]; onMore: (inspection: Inspection) => void }) {
  const row = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const look = () => {
    const el = row.current!, [a, b] = el.children as unknown as HTMLElement[];
    if (a && b) setAt(Math.min(all.length - 1, Math.max(0, Math.round(el.scrollLeft / (b.offsetLeft - a.offsetLeft)))));
  };
  return (
    <>
      <ul ref={row} className="home-cards" data-one={all.length === 1 || undefined} onScroll={look}>
        {all.map((i) => <Card key={i.id} inspection={i} onMore={() => onMore(i)} />)}
      </ul>
      {all.length > 1 && <p className="home-dots" aria-hidden>{all.length <= MOST_DOTS ? all.map((i, n) => <i key={i.id} data-on={n === at || undefined} />) : `${at + 1} of ${all.length}`}</p>}
    </>
  );
}

function Card({ inspection, onMore }: { inspection: Inspection; onMore: () => void }) {
  const rooms = roomsOf(inspection);
  const marks = useMemo(() => marksOf(inspection.items), [inspection]);
  return (
    <li className="home-card" data-done={Boolean(inspection.finishedAt) || undefined}>
      <Link to={`/i/${inspection.id}/walk`} className="home-open">
        <span className="home-art"><FloorMap mini rooms={rooms} marks={marks} drawn={drawnOf(inspection)} /></span>
        <span className="home-words g-pane">
          <b>{nameOf(inspection)}</b>
          <span className="g-line">{whatIsNext(inspection, rooms)}</span>
          <span className="g-go main" aria-hidden><span>Open</span><Glyph name="forward" /></span>
        </span>
      </Link>
      <button type="button" className="g-round home-more" aria-label={`More about ${nameOf(inspection)}`} aria-haspopup="dialog" onClick={onMore}><Glyph name="more" /><span>Menu</span></button>
    </li>
  );
}

export function DeleteSheet({ inspection, onClose, onGone }: { inspection: Inspection; onClose: () => void; onGone: () => Promise<void> }) {
  const { act, busy, problem } = useAct();
  return (
    <Sheet title={`Delete ${nameOf(inspection)}?`} onClose={onClose}>
      {(close) => (
        <div className="home-ask">
          <p>Its ratings, notes, photos and decisions will be gone for good.</p>
          <Problem>{problem}</Problem>
          <GoButton icon={null} onPress={close}>Keep it</GoButton>
          <GoButton quiet icon={null} first="trash" busy={busy} onPress={() => void act(() => actions.remove(inspection.id).then(onGone)).then((ok) => ok && close())}>Delete</GoButton>
        </div>
      )}
    </Sheet>
  );
}

/** Behind "..." on the first screen: how good the AI is, whether it is on, and the address for a phone. */
function AppSheet({ health, onClose }: { health: Health | null; onClose: () => void }) {
  const wide = useWide(); // on a phone there is no need to say how to open it on a phone
  return (
    <Sheet title="Handover" onClose={onClose}>
      <SheetRow icon="score" to="/accuracy" state={health ? (health.ai.ready ? "On" : "Off") : undefined}>AI accuracy</SheetRow>
      {health && !health.ai.ready && <p className="home-note">{health.ai.why} Everything else works.</p>}
      {wide && <PhoneAddress address={phoneAddress(health)} />}
    </Sheet>
  );
}

/** What to type on a phone. "localhost" only works on this computer, so it is never shown. */
export function PhoneAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  if (!address) return <p className="home-note">The address for a phone is in the window where you started this tool.</p>;
  return (
    <div className="home-phone">
      <p>On a phone, same Wi-Fi</p>
      <Qr text={address} name="A code with the address, for a phone’s camera" />
      <p className="home-address">{address}</p>
      {navigator.clipboard && <button type="button" className="g-go g-glass flat" onClick={() => navigator.clipboard.writeText(address).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy the address"}</button>}
    </div>
  );
}
export function phoneAddress(health: Health | null): string {
  const told = health?.phoneUrl;
  if (told) return told.replace(/\/$/, "");
  return /^(localhost|127\.|\[?::1)/.test(location.hostname) ? "" : location.origin;
}
