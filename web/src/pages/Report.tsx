import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { reportFileName } from "../../../server/report/names.ts";
import { beforeYouLeave, canFinish, changeOf, fixList, isDecided, isUnsafe, needsDecision, plural, summarize } from "../../../shared/compare.ts";
import { countTones, marksOf } from "../../../shared/map.ts";
import { labelName, type Inspection, type Label } from "../../../shared/types.ts";
import { lightOfAll } from "../art/index.tsx";
import { drawnOf } from "../floor/layout.ts";
import { FloorMap } from "../floor/FloorMap.tsx";
import { day, fromTo, plainError } from "../desk/format.ts";
import { LostScreen, Problem, useAct } from "../desk/Page.tsx";
import { Dock, GoButton, MenuSheet, Panel, ReadAloud, RoundButton, Screen, Sheet, SheetRow, TopBar, useBackCloses, useModal, useWide, WaitScreen } from "../kit/index.tsx";
import { reviewPath } from "../router.ts";
import { checkedWords, STEPS } from "../steps.tsx";
import { actions, useInspection } from "../store.ts";

export default function Report({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (!inspection) return error ? <LostScreen why={error} /> : <WaitScreen>Opening the inspection</WaitScreen>;
  const stale = error && <p className="notice" role="status">{error} What you see here may be out of date.</p>;
  const says = { inspection, stale };
  return !canFinish(inspection).ok ? <NotReady {...says} /> : inspection.finishedAt ? <Finished {...says} /> : <Ready {...says} />;
}
type Says = { inspection: Inspection; stale: ReactNode };

const roomPath = (i: Inspection, room: string) => `/i/${i.id}/walk/${encodeURIComponent(room)}`;
const roomsOf = (i: Inspection) => [...new Set([...i.rooms, ...i.items.map((x) => x.room)])].map((name) => ({ name, items: i.items.filter((x) => x.room === name) })).filter((r) => r.items.length > 0);

/**
 * The three states share one screen. On a phone: the cover, one title, one line, and the way on in the dock.
 * From 900 px the same words stand in the panel, and `beside` (the report itself, or a large cover) stands next to it.
 */
function Shell({ inspection, stale, title, line, dock, menu, children, beside, onOpen }: Says & {
  title: string; line: ReactNode; dock: ReactNode; menu?: (close: () => void) => ReactNode; children?: ReactNode; beside: ReactNode; onOpen?: () => void;
}) {
  const wide = useWide();
  const [more, setMore] = useState(false);
  const top = (
    <TopBar left={<RoundButton name="Back to the apartment" icon="back" to={`/i/${inspection.id}/walk`} />} title={STEPS.report} right={<><ReadAloud id={`report ${inspection.id}`} text={spokenReport(inspection)} name="Read the summary aloud" /><RoundButton name="Menu" icon="more" onPress={() => setMore(true)} /></>} />
  );
  const words = <Panel title={title} line={line}>{stale}{children}</Panel>;
  return (
    <>
      <Screen
        title={`Report · ${inspection.unit}`} className="rep" sideName="The report" light={lightOfAll(litRooms(inspection))}
        top={!wide && top} dock={!wide && dock}
        side={<div className="rep-panel">{top}{words}{dock}</div>}
      >
        {wide ? beside : <><div className="g-stage rep-stage"><Cover inspection={inspection} onOpen={onOpen} /></div>{words}</>}
      </Screen>
      <p className="rep-on-paper">{inspection.finishedAt ? "To print the report, press Print on this page." : "To print the report, finish it, then press Print."}</p>
      {more && <MenuSheet inspection={inspection} current="report" onClose={() => setMore(false)}>{menu?.(() => setMore(false))}</MenuSheet>}
    </>
  );
}

/** The report in a few sentences, for reading aloud. Only what the report itself counts, and only labels a person chose. */
export function spokenReport({ unit, building, items }: Inspection): string {
  const s = summarize(items), n = (many: number, word: string) => `${many} ${plural(many, word)}`;
  const unsafe = items.filter(isUnsafe);
  const labels = countTones(marksOf(items)).filter((t) => t.tone === "damage" || t.tone === "maintenance" || t.tone === "wear");
  return [
    `${[unit, building].filter(Boolean).join(", ") || "This apartment"}.`,
    `${checkedWords(items)}.`,
    s.worse ? `${s.worse} got worse.` : "Nothing got worse.",
    labels.length ? `${labels.map((t) => `${t.count} ${labelName(t.tone as Label).toLowerCase()}`).join(", ")}.` : "",
    s.decided < s.toDecide ? `${n(s.toDecide - s.decided, "change")} still to decide.` : "",
    s.cannotCompare ? `${s.cannotCompare} can’t be compared.` : "",
    unsafe.length ? `Unsafe: ${unsafe.map((i) => `${i.name}, ${i.room}`).join("; ")}.` : "",
    fixList(items).length ? `${n(fixList(items).length, "thing")} to fix.` : "",
  ].filter(Boolean).join(" ");
}

const litRooms = (inspection: Inspection) => roomsOf(inspection).map((r) => {
  const done = r.items.filter((x) => changeOf(x) !== "to_do").length;
  return { name: r.name, done, total: r.items.length, lit: done === r.items.length && r.items.some((x) => x.moveOut.rating !== null) };
});

/** The front page of the report as an object to pick up. A drawing of the real one, so it is there before anything has loaded. */
function Cover({ inspection, large, onOpen }: { inspection: Inspection; large?: boolean; onOpen?: () => void }) {
  const rooms = litRooms(inspection);
  const title = inspection.unit || inspection.building || "Apartment";
  const marks = useMemo(() => marksOf(inspection.items), [inspection]);
  const paper = (
    <span className="rep-sheet" aria-hidden data-long={title.length > 16 || undefined} data-lit={rooms.some((r) => r.lit) || undefined}>
      <span className="rep-title"><b>{title}</b>{inspection.unit && inspection.building}</span>
      <span className="rep-home"><FloorMap mini rooms={rooms} marks={marks} drawn={drawnOf(inspection)} /></span>
    </span>
  );
  return (
    <div className="rep-cover" data-large={large || undefined}>
      {onOpen ? <button type="button" aria-label="Open the report" aria-haspopup="dialog" onClick={onOpen}>{paper}<span className="rep-open g-glass">Open</span></button> : paper}
    </div>
  );
}

// ------------------------------------------------------------------ something is missing

type Left = { key: string; to: string; name: string; about: string; does: string };

/** What is left, each with a link to where it gets done. The main button goes to the first. */
function NotReady({ inspection, stale }: Says) {
  const wide = useWide();
  const [all, setAll] = useState(false);
  const rooms = roomsOf(inspection);
  const toWalk = rooms.map((r) => ({ ...r, left: r.items.filter((x) => changeOf(x) === "to_do") })).filter((r) => r.left.length > 0);
  const toDecide = rooms.flatMap((r) => r.items).filter((x) => needsDecision(x) && !isDecided(x));
  const unseen = toWalk.reduce((n, r) => n + r.left.length, 0);
  const left: Left[] = [
    ...toWalk.map((r) => ({ key: r.name, to: roomPath(inspection, r.name), name: r.name, about: "", does: `${r.left.length} to check` })),
    ...toDecide.map((x) => ({ key: x.id, to: reviewPath(inspection.id, x.id), name: x.name, about: `${x.room}, ${fromTo(x)}`, does: "Decide" })),
  ];
  const line = [unseen > 0 && `${unseen} to check`, toDecide.length > 0 && `${toDecide.length} to decide`].filter(Boolean).join(", ");
  const row = (x: Left, full: boolean) => <SheetRow key={x.key} to={x.to} state={x.does}>{x.name}{full && x.about && <small className="rep-about">{x.about}</small>}</SheetRow>;
  const first = left[0];
  return (
    <>
      <Shell
        inspection={inspection} stale={stale} title={line} line="Do these first. Then you can finish the report." beside={<Cover inspection={inspection} large />}
        dock={<Dock>{first && <GoButton to={first.to}>{`Next: ${first.name}`}</GoButton>}</Dock>}
      >
        {wide ? <nav className="rep-left g-glass flat" aria-label="Still to do">{left.map((x) => row(x, true))}</nav>
          : left.length > 1 && <button type="button" className="rep-see" onClick={() => setAll(true)}>See all</button>}
      </Shell>
      {all && <Sheet title="Still to do" onClose={() => setAll(false)}><nav className="g-rows" aria-label="Still to do">{left.map((x) => row(x, true))}</nav></Sheet>}
    </>
  );
}

// ------------------------------------------------------------------ everything is there

function Ready({ inspection, stale }: Says) {
  const { act, busy, problem } = useAct();
  const [thin, setThin] = useState(false);
  const [open, setOpen] = useState<"read" | "print" | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const wide = useWide();
  usePrintKey(() => (wide ? printFrame(frame) : setOpen("print")), !open);
  const asks = beforeYouLeave(inspection.items);
  return (
    <>
      <Shell
        inspection={inspection} stale={stale} title="Ready to finish" line="Read it through, then press Finish report." menu={asks.length ? (close) => <SheetRow icon="camera" state={`${asks.length}`} onPress={() => { close(); setThin(true); }}>Worth adding</SheetRow> : undefined} onOpen={() => setOpen("read")} beside={<Preview inspection={inspection} frame={frame} />}
        dock={<Dock><GoButton icon="check" busy={busy} onPress={() => act(() => actions.finish(inspection.id, true))}>Finish report</GoButton></Dock>}
      >
        <Problem>{problem}</Problem>
      </Shell>
      {open && <Reader inspection={inspection} print={open === "print"} onClose={() => setOpen(null)} />}
      {thin && (
        <Sheet title="Worth adding" onClose={() => setThin(false)}>
          {[...new Set(asks.map((a) => a.ask))].map((ask) => (
            <section key={ask} className="rep-ask">
              <h3>{ask}</h3>
              {asks.filter((a) => a.ask === ask).map((a) => {
                const x = inspection.items.find((i) => i.id === a.itemId)!;
                return <SheetRow key={x.id} to={roomPath(inspection, x.room)} state={x.room}>{x.name}</SheetRow>;
              })}
            </section>
          ))}
        </Sheet>
      )}
    </>
  );
}

// ------------------------------------------------------------------ finished

type Kind = "pdf" | "html";

/** Fetches first, so trouble becomes a sentence on the page and never a broken file in Downloads. */
async function getFile(address: string, name: string, type: string): Promise<File> {
  const res = await fetch(address);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The file couldn’t be made. Try again.");
  return new File([await res.blob()], name, { type });
}
function save(file: File) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
/** Only over https or on this computer, and only where a file can be handed to another app. */
const canShare = () => {
  try { return Boolean(navigator.canShare?.({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] })); } catch { return false; }
};

function Finished({ inspection, stale }: Says) {
  const reopen = useAct();
  const frame = useRef<HTMLIFrameElement>(null);
  const [making, setMaking] = useState<Kind | "share" | null>(null);
  const [said, setSaid] = useState("");
  const [trouble, setTrouble] = useState<{ kind: Kind; why: string } | null>(null);
  const [open, setOpen] = useState<"read" | "print" | null>(null);
  const made = useRef<{ of: string; file: File } | null>(null);
  const wide = useWide();
  const base = `/api/inspections/${inspection.id}/report`;

  const file = async (kind: Kind) => {
    if (kind === "pdf" && made.current?.of === inspection.updatedAt) return made.current.file;
    const got = await getFile(`${base}.${kind}?download`, reportFileName(inspection, kind), kind === "pdf" ? "application/pdf" : "text/html");
    if (kind === "pdf") made.current = { of: inspection.updatedAt, file: got };
    return got;
  };
  const run = async (what: Kind | "share") => {
    if (making) return;
    const kind = what === "share" ? "pdf" : what;
    setMaking(what);
    setSaid("");
    try {
      const got = await file(kind);
      setTrouble(null);
      if (what !== "share") {
        save(got);
        setSaid(`Saved: ${got.name}`);
      } else await navigator.share({ files: [got], title: got.name.replace(/\.pdf$/, "") });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError") setSaid("The PDF is made. Press share again."); // making it took longer than a phone lets a press count
      else if (name !== "AbortError") setTrouble({ kind, why: plainError(e) });
    } finally {
      setMaking(null);
    }
  };
  const print = () => (wide && frame.current?.contentDocument?.querySelector("main") ? printFrame(frame) : setOpen("print"));
  usePrintKey(print, !open);
  const reopenIt = () => reopen.act(() => actions.finish(inspection.id, false));

  const extra = (close: () => void) => (
    <>
      <SheetRow icon="download" onPress={() => { close(); void run("html"); }}>Save as web page</SheetRow>
      <SheetRow icon="again" onPress={() => { close(); void reopenIt(); }}>Reopen</SheetRow>
    </>
  );
  return (
    <>
      <Shell
        inspection={inspection} stale={stale} title="Report finished" line={`${day(inspection.finishedAt)}. Download it, print it, or go to the fix list.`} onOpen={() => setOpen("read")} beside={<Preview inspection={inspection} frame={frame} />} menu={wide ? undefined : extra}
        dock={trouble?.kind === "pdf" ? (
          <Dock>
            <RoundButton big name="Try the PDF again" icon="again" busy={making === "pdf"} onPress={() => run("pdf")} />
            <GoButton icon={null} first="print" onPress={print}>Print it instead</GoButton>
          </Dock>
        ) : (
          <Dock>
            {canShare() && <RoundButton big name="Share the PDF" icon="share" busy={making === "share"} disabled={making !== null} onPress={() => run("share")} />}
            <GoButton icon={null} first="download" busy={making === "pdf"} disabled={making !== null} onPress={() => run("pdf")}>{making === "pdf" ? "Making the PDF" : "Download PDF"}</GoButton>
          </Dock>
        )}
      >
        <div className="g-two-ways rep-ways">
          <GoButton quiet icon={null} first="print" onPress={print}>Print</GoButton>
          <GoButton quiet icon={null} first="maintenance" to={`/i/${inspection.id}/fix`}>Fix list</GoButton>
        </div>
        <p className="rep-said" role="status">{making === "html" ? "Making the web page" : said}</p>
        <Problem>{reopen.problem}</Problem>
        {trouble && <p className="rep-trouble g-glass flat" role="alert">{trouble.why}</p>}
        {wide && <nav className="rep-parts" aria-label="In this report"><Parts inspection={inspection} frame={frame} /></nav>}
        {wide && <nav className="rep-parts" aria-label="More to do with it">{extra(() => {})}</nav>}
      </Shell>
      {open && <Reader inspection={inspection} print={open === "print"} onClose={() => setOpen(null)} />}
    </>
  );
}

/** From the panel, straight to a part of the report beside it. */
function Parts({ inspection, frame }: { inspection: Inspection; frame: RefObject<HTMLIFrameElement | null> }) {
  const show = (id: string) => frame.current?.contentDocument?.getElementById(id)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const unsafe = inspection.items.filter(isUnsafe).length;
  const changed = inspection.items.filter((x) => changeOf(x) === "better" || (x.decision?.label && changeOf(x) !== "cannot_compare")).length;
  const overruled = inspection.items.filter((x) => x.decision?.suggested && x.decision.suggested !== x.decision.label && x.decision.label);
  const parts: [string, string, number][] = [["urgent", "Urgent", unsafe], ["changed", "What changed", changed], [`item-${overruled[0]?.number}`, "Changed by a person", overruled.length], ["fix", "Fix list", fixList(inspection.items).length]];
  return <>{parts.filter(([, , n]) => n > 0).map(([id, name, n]) => <SheetRow key={id} state={`${n}`} onPress={() => show(id)}>{name}</SheetRow>)}</>;
}

// ------------------------------------------------------------------ the report itself

const printFrame = (frame: RefObject<HTMLIFrameElement | null>) => {
  frame.current?.contentWindow?.focus();
  frame.current?.contentWindow?.print();
};

/** Ctrl+P and Cmd+P print the report, not the screen around it. Inside the report the browser already does the right thing. */
function usePrintKey(print: () => void, on = true) {
  const latest = useRef(print);
  useEffect(() => { latest.current = print; });
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "p" || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      e.preventDefault();
      latest.current();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [on]);
}

/** The real report on its white paper. `onReady` runs once it can be read. */
function Preview({ inspection, frame, onReady }: { inspection: Inspection; frame?: RefObject<HTMLIFrameElement | null>; onReady?: () => void }) {
  const own = useRef<HTMLIFrameElement>(null);
  const box = frame ?? own;
  const address = `/api/inspections/${inspection.id}/report.html?v=${encodeURIComponent(inspection.updatedAt)}`;
  const [state, setState] = useState<{ of: string; why: string | null } | null>(null);
  const loaded = () => {
    const doc = box.current?.contentDocument;
    if (doc?.querySelector("main")) {
      setState({ of: address, why: null });
      return onReady?.();
    }
    let why = "The report didn’t open. Check that the tool is still running on the computer, then reload this page.";
    try {
      why = JSON.parse(doc?.body.textContent ?? "").error ?? why;
    } catch { /* not a message from the tool, so keep the plain one */ }
    setState({ of: address, why });
  };
  const now = state?.of === address ? state : null;
  return (
    <div className="rep-paper">
      {!now && <p className="g-wait" role="status"><i className="g-spin" />Opening the report</p>}
      {now?.why && <p className="rep-lost" role="alert">{now.why}</p>}
      <iframe ref={box} src={address} title="The finished report" sandbox="allow-same-origin allow-modals" onLoad={loaded} data-ready={(now && !now.why) || undefined} />
    </div>
  );
}

/** The report over the whole phone, to read or to print. Back, Escape and the round button close it. */
function Reader({ inspection, print, onClose }: { inspection: Inspection; print?: boolean; onClose: () => void }) {
  const dialog = useModal();
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  usePrintKey(() => ready && printFrame(frame));
  useBackCloses(useCallback(() => dialog.current?.close(), [dialog]));
  const printed = useRef(false);
  useEffect(() => {
    if (!ready || !print || printed.current) return;
    printed.current = true;
    printFrame(frame);
  }, [ready, print]);
  return (
    <dialog ref={dialog} className="rep-reader" aria-label="The report" onClose={onClose}>
      <Preview inspection={inspection} frame={frame} onReady={() => setReady(true)} />
      <div className="rep-tools"><RoundButton name="Close" icon="close" onPress={() => dialog.current?.close()} /><RoundButton name="Print" icon="print" disabled={!ready} onPress={() => printFrame(frame)} /></div>
    </dialog>
  );
}
