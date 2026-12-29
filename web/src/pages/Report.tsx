import { useEffect, useRef, useState, type MouseEvent } from "react";
import { reportFileName } from "../../../server/report/names.ts";
import { beforeYouLeave, canFinish, changeOf, isDecided, needsDecision, plural, summarize } from "../../../shared/compare.ts";
import type { Inspection, Item } from "../../../shared/types.ts";
import { day, fromTo, plainError } from "../desk/format.ts";
import { DeskPage, Problem, useAct } from "../desk/Page.tsx";
import { go } from "../router.ts";
import { actions } from "../store.ts";
import { Busy, Link } from "../ui.tsx";
import "./report.css";

export default function Report({ id }: { id: string; room?: string }) {
  return (
    <DeskPage id={id} current="report" title="Report">
      {(inspection) =>
        !canFinish(inspection).ok ? <NotReady inspection={inspection} />
        : inspection.finishedAt ? <Finished inspection={inspection} />
        : <Ready inspection={inspection} />}
    </DeskPage>
  );
}

const roomPath = (i: Inspection, room: string) => `/i/${i.id}/walk/${encodeURIComponent(room)}`;
const inRooms = (i: Inspection, items: Item[]) =>
  [...new Set([...i.rooms, ...items.map((x) => x.room)])].map((room) => ({ room, items: items.filter((x) => x.room === room) })).filter((g) => g.items.length > 0);

/** Opens What changed with this item's card in view. The card appears a moment after the page does, so look for it. */
function openCard(e: MouseEvent, i: Inspection, item: Item) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  go(`/i/${i.id}/review`);
  let tries = 60;
  const look = () => {
    const card = document.getElementById(`item-${item.id}`);
    if (card) {
      card.scrollIntoView({ block: "start" });
      card.focus({ preventScroll: true });
    } else if (tries-- > 0) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** Exactly what is left, each with a link to where it gets done. */
function NotReady({ inspection }: { inspection: Inspection }) {
  const toWalk = inspection.items.filter((x) => changeOf(x) === "to_do");
  const toDecide = inspection.items.filter((x) => needsDecision(x) && !isDecided(x));
  const rooms = inRooms(inspection, toWalk);
  const left = [
    toWalk.length > 0 && `${toWalk.length} ${plural(toWalk.length, "item")} to walk`,
    toDecide.length > 0 && `${toDecide.length} ${plural(toDecide.length, "change")} to decide`,
  ].filter(Boolean);
  return (
    <div className="rep">
      <div className="lead">
        <div>
          <h1>The report isn’t ready yet</h1>
          <p className="lead-line">Still to do: {left.join(" and ")}. After that you can finish it and download it.</p>
        </div>
      </div>
      {toWalk.length > 0 && (
        <section className="card rep-left" aria-labelledby="rep-walk">
          <h2 id="rep-walk">Not walked yet <span className="muted">{toWalk.length}</span></h2>
          <ul>
            {rooms.map((g) => (
              <li key={g.room}>
                <Link to={roomPath(inspection, g.room)}>
                  <span><b>{g.room}</b><span className="muted">{g.items.map((x) => x.name).join(" · ")}</span></span>
                  <span className="rep-go">Walk this room</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {toDecide.length > 0 && (
        <section className="card rep-left" aria-labelledby="rep-decide">
          <h2 id="rep-decide">No decision yet <span className="muted">{toDecide.length}</span></h2>
          <ul>
            {inRooms(inspection, toDecide).flatMap((g) => g.items).map((x) => (
              <li key={x.id}>
                <Link to={`/i/${inspection.id}/review`} onClick={(e) => openCard(e, inspection, x)}>
                  <span><b>{x.name}</b><span className="muted">{[x.room, fromTo(x), x.moveOut.note.trim()].filter(Boolean).join(" · ")}</span></span>
                  <span className="rep-go">Decide</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Ready({ inspection }: { inspection: Inspection }) {
  const { act, busy, problem } = useAct();
  const s = summarize(inspection.items);
  const asks = beforeYouLeave(inspection.items);
  const thin = [...new Set(asks.map((a) => a.ask))].map((ask) => ({
    ask,
    items: asks.filter((a) => a.ask === ask).map((a) => inspection.items.find((x) => x.id === a.itemId)!),
  }));
  return (
    <div className="rep">
      <div className="lead">
        <div>
          <h1>Ready to finish</h1>
          <p className="lead-line">
            {s.total} {plural(s.total, "item")} walked · {s.decided} {plural(s.decided, "change")} decided
            {s.unsafe > 0 && ` · ${s.unsafe} unsafe`}
            {s.cannotCompare > 0 && ` · ${s.cannotCompare} can’t be compared, and the report says why`}
          </p>
          <p className="lead-line">You can reopen it later if something has to change.</p>
        </div>
        <div className="lead-actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => act(() => actions.finish(inspection.id, true))}>
            {busy ? <Busy>Finishing</Busy> : "Finish the report"}
          </button>
        </div>
      </div>
      <Problem>{problem}</Problem>
      {thin.length > 0 && (
        <section className="card rep-thin" aria-labelledby="rep-thin">
          <h2 id="rep-thin">Worth adding, if you can</h2>
          <p className="muted">None of this stops you from finishing.</p>
          <dl>
            {thin.map((t) => (
              <div key={t.ask}>
                <dt>{t.ask}</dt>
                <dd>{t.items.map((x) => <Link key={x.id} to={roomPath(inspection, x.room)}>{x.name}, {x.room}</Link>)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}

/** Fetches first, so trouble becomes a sentence on the page and never a broken file in Downloads. */
async function saveFile(address: string, name: string): Promise<void> {
  const res = await fetch(address);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The file couldn’t be made. Try again.");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await res.blob());
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

type Kind = "pdf" | "html";

/** Keeps the date and the file ending on one line. */
function FileName({ name }: { name: string }) {
  const cut = name.lastIndexOf(" ") + 1;
  return <>{name.slice(0, cut)}<span className="rep-nowrap">{name.slice(cut)}</span></>;
}

function Finished({ inspection }: { inspection: Inspection }) {
  const reopen = useAct();
  const frame = useRef<HTMLIFrameElement>(null);
  const [making, setMaking] = useState<Kind | null>(null);
  const [saved, setSaved] = useState("");
  const [trouble, setTrouble] = useState<{ kind: Kind; why: string } | null>(null);
  const [preview, setPreview] = useState<{ state: "loading" | "ready" | "failed"; why: string }>({ state: "loading", why: "" });
  const base = `/api/inspections/${inspection.id}/report`;
  const names = { pdf: reportFileName(inspection, "pdf"), html: reportFileName(inspection, "html") };
  const address = `${base}.html?v=${encodeURIComponent(inspection.updatedAt)}`;
  useEffect(() => setPreview({ state: "loading", why: "" }), [address]);

  const save = async (kind: Kind) => {
    setMaking(kind);
    setTrouble(null);
    setSaved("");
    try {
      await saveFile(`${base}.${kind}?download`, names[kind]);
      setSaved(names[kind]);
    } catch (e) {
      setTrouble({ kind, why: plainError(e) });
    } finally {
      setMaking(null);
    }
  };
  const loaded = () => {
    const doc = frame.current?.contentDocument;
    if (doc?.querySelector("main")) return setPreview({ state: "ready", why: "" });
    let why = "The preview didn’t open. Check that the tool is still running on this computer, then reload this page.";
    try {
      why = JSON.parse(doc?.body.textContent ?? "").error ?? why;
    } catch { /* not a message from the tool, so keep the plain one */ }
    setPreview({ state: "failed", why });
  };
  const print = () => {
    frame.current?.contentWindow?.focus();
    frame.current?.contentWindow?.print();
  };

  return (
    <div className="rep">
      <div className="lead">
        <div>
          <h1>The report is finished</h1>
          <p className="lead-line">Finished {day(inspection.finishedAt)}. File it, send it, or print it. It opens on any computer without this tool.</p>
        </div>
        <div className="lead-actions">
          <button type="button" className="btn quiet" disabled={reopen.busy} onClick={() => reopen.act(() => actions.finish(inspection.id, false))}>Reopen to change something</button>
        </div>
      </div>
      <Problem>{reopen.problem}</Problem>

      <div className="card rep-files">
        <div>
          <button type="button" className="btn primary" disabled={making !== null} onClick={() => save("pdf")}>{making === "pdf" ? <Busy>Making the PDF</Busy> : "Download PDF"}</button>
          <p className="muted small"><FileName name={names.pdf} /></p>
        </div>
        <div>
          <button type="button" className="btn" disabled={making !== null} onClick={() => save("html")}>{making === "html" ? <Busy>Making the web page</Busy> : "Download web page"}</button>
          <p className="muted small"><FileName name={names.html} /></p>
        </div>
        <div>
          <button type="button" className="btn" disabled={preview.state !== "ready"} onClick={print}>Print</button>
          <p className="muted small">Letter size, fine in black and white</p>
        </div>
      </div>
      <p className="rep-saved muted small" role="status">{saved && `Saved to your downloads: ${saved}`}</p>
      {trouble && (
        <div className="problem rep-trouble" role="alert">
          <p>{trouble.why}</p>
          {trouble.kind === "pdf" && preview.state === "ready" && <button type="button" className="btn" onClick={print}>Print, then choose Save as PDF</button>}
        </div>
      )}

      <section aria-labelledby="rep-preview" className="rep-preview">
        <h2 id="rep-preview">Preview</h2>
        <div className="rep-paper">
          {preview.state === "loading" && <p className="rep-wait"><Busy>Opening the preview</Busy></p>}
          {preview.state === "failed" && <p className="rep-wait" role="alert">{preview.why}</p>}
          <iframe ref={frame} src={address} title="The finished report" sandbox="allow-same-origin allow-modals" onLoad={loaded} data-ready={preview.state === "ready" || undefined} />
        </div>
      </section>
    </div>
  );
}
