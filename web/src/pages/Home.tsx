import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { canFinish, changeOf, plural, summarize } from "../../../shared/compare.ts";
import type { Health, Inspection } from "../../../shared/types.ts";
import { Building, type BuildingRoom } from "../art/index.tsx";
import { rowsOf } from "../art/kind.ts";
import { plainError } from "../desk/format.ts";
import { Problem, useAct, useHealth } from "../desk/Page.tsx";
import { Dock, Glyph, GoldButton, MenuSheet, RoundButton, Screen, Sheet, SheetRow, TopBar, useWide } from "../kit/index.tsx";
import { go } from "../router.ts";
import { actions } from "../store.ts";
import { Link } from "../ui.tsx";

/* The building before there is an apartment. Nothing has been checked, so nothing is lit. */
const EMPTY: BuildingRoom[] = ["Entrance", "Living room", "Kitchen", "Bathroom", "Bedroom", "Laundry", "Balcony"].map((name) => ({ name, lit: false, done: 0, total: 1 }));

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
  if (inspection.finishedAt) return "Report finished";
  if (s.entered < s.total) return `Next: ${rooms.find((r) => !r.lit)!.name}`;
  if (left > 0) return `${left} ${plural(left, "change")} to decide`;
  return canFinish(inspection).ok ? "Ready for the report" : "Nothing in it yet";
}

export default function Home(_: { id: string; room?: string }) {
  const health = useHealth();
  const wide = useWide();
  const [all, setAll] = useState<Inspection[] | null>(null);
  const [listProblem, setListProblem] = useState("");
  const [open, setOpen] = useState<{ what: "menu" | "card" | "delete"; inspection?: Inspection } | null>(null);
  const file = useLoadFile();
  const load = () => actions.list().then((l) => { setAll([...l].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); setListProblem(""); }, (e) => setListProblem(plainError(e)));
  useEffect(() => { void load(); }, []);

  const first = all?.length === 0;
  const more = <RoundButton name="More" icon="more" onPress={() => setOpen({ what: "menu" })} />;
  const pick = <GoldButton icon={null} busy={Boolean(file.loading)} onPress={file.choose}>{file.loading ? `Reading ${file.loading}` : "Load an Excel file"}</GoldButton>;
  const trouble = <Trouble>{file.problem || listProblem}</Trouble>;

  return (
    <div {...file.drop}>
      <Screen
        className={first ? "home home-first" : "home"}
        top={<TopBar left={first ? undefined : <h1>Apartments</h1>} right={<>{more}{!first && <RoundButton name="Load an Excel file" icon="plus" busy={Boolean(file.loading)} onPress={file.choose} />}</>} />}
        dock={first && !wide ? <Dock>{pick}</Dock> : undefined}
      >
        {first ? (
          <>
            <div className="home-start">
              <h1 data-hero>What changed since move-in?</h1>
              {trouble}
              {wide && <><div className="home-pick">{pick}</div><p className="g-dim">or drag it here</p></>}
            </div>
            <div className="home-dark"><Building mini rooms={EMPTY} /></div>
          </>
        ) : (
          <>
            {trouble}
            {all && <Cards all={all} onMore={(inspection) => setOpen({ what: "card", inspection })} />}
          </>
        )}
        <input ref={file.input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { const box = e.target; void file.load(box.files).then(() => { box.value = ""; }); }} />
        {file.over && <div className="home-over"><p>Let go to load it</p></div>}
      </Screen>
      {open?.what === "menu" && <AppSheet health={health} onClose={() => setOpen(null)} />}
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
function useLoadFile() {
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
  return { input, load, over, loading, problem, drop, choose: () => input.current?.click() };
}

const MOST_DOTS = 8;

/** One apartment at a time with a peek of the next on a phone, and a grid when there is room. */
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
  const rows = rowsOf(rooms);
  // How wide the building may get before it is taller than its place. A very tall one runs off the bottom instead of shrinking to nothing.
  const wide = rows.some((r) => r.length === 2) ? 2.11 : 1.11;
  const shape = Math.max(0.5, wide / ((rows.length - 1) * 0.612 + 0.98));
  return (
    <li className="home-card g-glass flat" data-done={Boolean(inspection.finishedAt) || undefined}>
      <Link to={`/i/${inspection.id}/walk`} className="home-open">
        <span className="home-art" style={{ "--shape": shape } as CSSProperties}><Building mini rooms={rooms} /></span>
        <span className="home-words">
          {inspection.building && inspection.unit && <small>{inspection.building}</small>}
          <b>{nameOf(inspection)}</b>
          <span className="g-dim">{whatIsNext(inspection, rooms)}</span>
        </span>
        <i className="home-go"><Glyph name={inspection.finishedAt ? "check" : "forward"} /></i>
      </Link>
      <button type="button" className="g-round home-more" aria-label={`More about ${nameOf(inspection)}`} aria-haspopup="dialog" onClick={onMore}><Glyph name="more" /></button>
    </li>
  );
}

function DeleteSheet({ inspection, onClose, onGone }: { inspection: Inspection; onClose: () => void; onGone: () => Promise<void> }) {
  const { act, busy, problem } = useAct();
  return (
    <Sheet title={`Delete ${nameOf(inspection)}?`} onClose={onClose}>
      {(close) => (
        <div className="home-ask">
          <p>Its ratings, notes, photos and decisions will be gone for good.</p>
          <Problem>{problem}</Problem>
          <GoldButton icon={null} onPress={close}>Keep it</GoldButton>
          <GoldButton quiet icon={null} first="trash" busy={busy} onPress={() => void act(() => actions.remove(inspection.id).then(onGone)).then((ok) => ok && close())}>Delete</GoldButton>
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
      <SheetRow icon="star" to="/accuracy" state={health ? (health.ai.ready ? "AI is on" : "AI is off") : undefined}>How well the AI does</SheetRow>
      {health && !health.ai.ready && <p className="home-note">{health.ai.why} Everything else works.</p>}
      {wide && <PhoneAddress address={phoneAddress(health)} />}
    </Sheet>
  );
}

/** What to type on a phone. "localhost" only works on this computer, so it is never shown. */
export function PhoneAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  if (!address) return <p className="home-note">To use a phone, connect it to the same Wi-Fi and open the phone address shown in the window where you started this tool.</p>;
  return (
    <div className="home-phone">
      <p>To use a phone, open this on the same Wi-Fi before you set off, and keep it open.</p>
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
