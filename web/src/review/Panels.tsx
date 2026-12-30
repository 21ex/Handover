import { useEffect, useRef, type ReactNode } from "react";
import type { Health, Inspection, Item, Suggestion } from "../../../shared/types.ts";
import { Problem, useAct } from "../desk/Page.tsx";
import { Icon } from "../kit/index.tsx";
import { actions } from "../store.ts";
import { Busy, Link } from "../ui.tsx";
import { Plain, Small, useAfter } from "./parts.tsx";
import { alsoLine, heldBack, lowerFirst, readsLine } from "./words.ts";

/**
 * Something to read that lies over the evidence and never moves a button. It takes the focus when it opens,
 * and gives it back to what opened it. Escape closes it. On a phone it opens in the page instead.
 */
export function Panel({ title, id, onClose, children }: { title: string; id: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    box.current!.focus({ preventScroll: true });
    box.current!.scrollIntoView({ block: "nearest" });
    return () => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="rv-panel" ref={box} id={id} role="region" aria-label={title} tabIndex={-1} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="rv-panel-top"><h2>{title}</h2><button type="button" className="btn small" onClick={onClose}><Icon name="close" />Close</button></div>
      <div className="rv-panel-in">{children}</div>
    </div>
  );
}

/** Asks for a new suggestion. A person can always do this, also after deciding. */
export function useAskAgain(inspectionId: string, itemId: string) {
  const { act, busy, problem } = useAct();
  return { ask: () => act(() => actions.suggest(inspectionId, itemId)), busy, problem };
}

export function HowChecked({ s, why, again }: { s: Suggestion; why?: boolean; again?: ReactNode }) {
  const held = heldBack(s);
  return (
    <>
      {why && <p data-ai><Plain ai>{s.reason}</Plain></p>}
      {readsLine(s) && !why && <p>{readsLine(s)}</p>}
      {held && <p>{held}</p>}
      {alsoLine(s) && <p>{alsoLine(s)}</p>}
      {s.checkNext && <p><b>To be sure:</b> <Plain ai>{lowerFirst(s.checkNext)}</Plain></p>}
      <ul className="rv-checks">
        {s.checks.map((c, n) => <li key={n}><b>{c.name}: {c.passed ? "yes" : "no"}</b>{c.detail && c.detail !== held && <span>{c.detail}</span>}</li>)}
      </ul>
      {s.evidence.length > 0 && (
        <p>Words it used: {s.evidence.map((e, n) => <span key={n}>{n > 0 && ", "}“{e.quote}” <span className="k-2">({e.when === "moveIn" ? "move-in" : "move-out"})</span></span>)}</p>
      )}
      <p className="k-2">It read the two ratings, the two notes and the age. It is only a suggestion, and the report shows what a person chose. <Link to="/accuracy">How often it gets this right</Link></p>
      {again}
    </>
  );
}

/** What AI saw in the two photos, and a way to look again. */
export function PhotoFindings({ inspection, item, ai }: { inspection: Inspection; item: Item; ai: Health["ai"] | null }) {
  const { act, busy, problem } = useAct();
  const c = item.photoCheck;
  const ready = ai?.ready !== false && !inspection.finishedAt;
  const slow = useAfter(Date.parse(item.updatedAt) + 90_000 - Date.now(), !c && ready, item.id);
  const again = ready && <button type="button" className="btn small" aria-disabled={busy || undefined} onClick={() => { if (!busy) void act(() => actions.checkPhotos(inspection.id, item.id)); }}><Icon name="again" />{busy ? "Comparing" : c?.status === "ok" ? "Compare them again" : "Compare them"}</button>;
  if (!c && ready && !slow) return <><p><Busy>Comparing the two photos</Busy></p><Small>You can choose now without waiting.</Small></>;
  if (!c || c.status === "failed") return <><p>{c?.mismatch || "The photos haven’t been compared. Open them and look for yourself."}</p>{again}<Problem>{problem}</Problem></>;
  return (
    <>
      {c.sameView === "no" && <p><b>The two photos don’t show the same view, so compare them with care.</b></p>}
      {c.sameView === "partly" && <p>The two photos only partly show the same view.</p>}
      {c.differences.length > 0
        ? <ol className="rv-found">{c.differences.map((d, n) => <li key={n}><Plain ai>{d.what}</Plain>{d.where && <span className="k-2"> <Plain ai>{d.where}</Plain></span>}{!d.alsoInNote && <b> Not in the note.</b>}</li>)}</ol>
        : c.sameView !== "no" && <p>It found no clear difference between them.</p>}
      {c.mismatch && <p><Plain ai>{c.mismatch}</Plain></p>}
      {c.checkNext && <p><b>To be sure:</b> <Plain ai>{lowerFirst(c.checkNext)}</Plain></p>}
      {again}
      <Problem>{problem}</Problem>
    </>
  );
}

const Key = ({ children }: { children: string }) => <kbd className="k-key">{children}</kbd>;
export const Shortcuts = () => (
  <>
    <dl className="rv-keys">
      <div><dt><Key>J</Key> <Key>K</Key></dt><dd>Next and previous item</dd></div>
      <div><dt><Key>1</Key> <Key>2</Key> <Key>3</Key></dt><dd>Normal wear, Damage, Maintenance</dd></div>
      <div><dt><Key>0</Key></dt><dd>Nothing new here, for a mark that was there at move-in</dd></div>
      <div><dt><Key>Enter</Key></dt><dd>The last box in the row: agree with a suggestion, then go on</dd></div>
    </dl>
    <p className="k-2">Labels only answer to keys after you move to an item, and never while you type or while a button has the focus. In the list, the up and down arrows open the item above or below.</p>
  </>
);
