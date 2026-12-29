import { useEffect, useRef, useState } from "react";
import { changeOf, isUnsafe, needsDecision, nextStepForGap, questionFor, whyNotComparable } from "../../../shared/compare.ts";
import { LABELS, labelName, type Health, type Inspection, type Item, type Label, type When } from "../../../shared/types.ts";
import { actions } from "../store.ts";
import { Busy, Link, Quoted } from "../ui.tsx";
import { ageText, day, ratingText } from "./format.ts";
import { Problem, useAct } from "./Page.tsx";
import { Shot } from "./Photos.tsx";
import { sayFor, wording, type Say } from "./suggest.ts";

/** What the page asks of a card when a key is pressed. */
export interface CardKeys {
  choose: (label: Label | null) => void;
  agree: () => boolean;
}

export function ItemCard({ inspection, item, ai, current, onCurrent, onPhoto, onDecided, keys }: {
  inspection: Inspection;
  item: Item;
  ai: Health["ai"] | null;
  current: boolean;
  onCurrent: () => void;
  onPhoto: (when: When) => void;
  onDecided: (text: string) => void;
  keys: Map<string, CardKeys>;
}) {
  const box = useRef<HTMLElement>(null);
  const [changing, setChanging] = useState(false);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState(item.decision?.note ?? "");
  const { act, busy, problem } = useAct();
  useEffect(() => setNote(item.decision?.note ?? ""), [item.decision?.note]);

  const change = changeOf(item);
  const deciding = needsDecision(item);
  const isMark = questionFor(item) === "new_mark";
  const say = sayFor(item, ai);
  const decision = item.decision;
  const open = deciding && (!decision || changing);
  const hasPhoto = item.moveIn.photos.length + item.moveOut.photos.length > 0;

  const choose = async (label: Label | null) => {
    if (busy || !deciding) return;
    const ok = await act(() => actions.decide(inspection.id, item.id, label, note.trim()));
    if (!ok) return;
    setChanging(false);
    setNoting(false);
    onDecided(`${item.name}: ${label ? labelName(label) : "nothing new here"}.`);
    box.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    keys.set(item.id, {
      choose: (label) => { if (open && (label !== null || isMark)) void choose(label); },
      agree: () => {
        if (!open || changing || say.state !== "agree") return false;
        void choose(say.label);
        return true;
      },
    });
    return () => { keys.delete(item.id); };
  });

  const quotes = (when: When) => (say.state === "agree" || say.state === "unsure" ? say.s.evidence.filter((e) => e.when === when).map((e) => e.quote) : []);

  return (
    <article ref={box} id={`item-${item.id}`} className="item" tabIndex={-1} aria-labelledby={`name-${item.id}`} data-current={current || undefined} data-decided={(decision && !changing) || undefined} onFocus={onCurrent} onPointerDown={onCurrent}>
      <header className="item-head">
        <h3 id={`name-${item.id}`}>{item.name}</h3>
        <p className="facts">{[`Item ${item.number}`, item.room, ageText(item.ageAtMoveIn), item.addedLater && "Added here, not in the file"].filter(Boolean).join(" · ")}</p>
      </header>

      <div className="sides">
        {(["moveIn", "moveOut"] as const).map((when) => {
          const side = item[when];
          const missing = when === "moveOut" ? item.moveOut.notCheckedReason : "";
          return (
            <section key={when} className="side" data-photo={hasPhoto || undefined} aria-label={when === "moveIn" ? "At move-in" : "At move-out"}>
              <div>
                <p className="side-when">{when === "moveIn" ? "Move-in" : "Move-out"}<span> · </span><span className="date">{day(when === "moveIn" ? inspection.moveInDate : inspection.moveOutDate)}</span></p>
                <p className={`rate${side.rating === 1 ? " unsafe" : side.rating === null ? " none" : ""}`}>{ratingText(side.rating)}</p>
                <p className="side-note">{side.note ? <Quoted text={side.note} quotes={quotes(when)} /> : missing ? missing : <span className="muted">No note</span>}</p>
              </div>
              {hasPhoto && <Shot item={item} when={when} onOpen={onPhoto} />}
            </section>
          );
        })}
      </div>

      {hasPhoto && change !== "to_do" && <PhotoFindings inspection={inspection} item={item} ai={ai} />}

      {change === "cannot_compare" && (
        <div className="say">
          <p className="say-line">{isUnsafe(item) && "Can’t be compared. "}{whyNotComparable(item)}</p>
          <p className="muted">{nextStepForGap(item)}</p>
          {item.moveOut.rating === null && <Link className="btn" to={`/i/${inspection.id}/walk/${encodeURIComponent(item.room)}`}>Open {item.room} on the walk</Link>}
        </div>
      )}
      {change === "better" && !deciding && <p className="say muted">It got better. That’s a change, but it needs no label.</p>}
      {change === "same" && !deciding && <p className="say muted">Same rating as at move-in, so it needs no label.</p>}

      {deciding && <SuggestionArea say={say} inspectionId={inspection.id} item={item} />}

      {deciding && (
        <footer className="decide">
          {open ? (
            <div className="decide-row" role="group" aria-label={`Your decision for ${item.name}`}>
              {say.state === "agree" && !changing && (
                <button type="button" className="btn primary" disabled={busy} onClick={() => choose(say.label)}>Agree: {labelName(say.label).toLowerCase()}<Key>Enter</Key></button>
              )}
              {LABELS.map((l, n) => (say.state === "agree" && !changing && say.label === l.value ? null : (
                <button key={l.value} type="button" className="btn" title={l.meaning} disabled={busy} aria-pressed={changing ? decision?.label === l.value : undefined} onClick={() => choose(l.value)}>{l.name}<Key>{n + 1}</Key></button>
              )))}
              {isMark && <button type="button" className="btn" disabled={busy} aria-pressed={changing ? decision?.label === null : undefined} onClick={() => choose(null)}>Nothing new here<Key>0</Key></button>}
              <span className="decide-side">
                {changing && <button type="button" className="btn quiet" disabled={busy} onClick={() => act(() => actions.undecide(inspection.id, item.id)).then((ok) => { if (ok) { setChanging(false); box.current?.focus({ preventScroll: true }); } })}>Clear my choice</button>}
                {changing && <button type="button" className="btn quiet" onClick={() => { setChanging(false); setNoting(false); }}>Keep it as it was</button>}
                {!changing && !noting && <button type="button" className="btn quiet" onClick={() => setNoting(true)}>Add a note</button>}
              </span>
            </div>
          ) : decision && (
            <div className="decide-row done">
              <p>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4 10.5 4 4 8-9" /></svg>
                <span>
                  <span className="sr-only">You chose </span><b>{decision.label ? labelName(decision.label) : "Nothing new here"}</b>
                  {decision.suggested && decision.suggested !== decision.label && <span className="muted"> · changed from {labelName(decision.suggested).toLowerCase()}</span>}
                  {decision.note && !noting && <span className="done-note">{decision.note}</span>}
                </span>
              </p>
              <span className="decide-side">
                {!noting && <button type="button" className="btn quiet" onClick={() => setNoting(true)}>{decision.note ? "Edit note" : "Add a note"}</button>}
                <button type="button" className="btn" onClick={() => setChanging(true)}>Change</button>
              </span>
            </div>
          )}
          {noting && (
            <form className="decide-note" onSubmit={(e) => { e.preventDefault(); if (decision && !changing) void choose(decision.label); else setNoting(false); }}>
              <label htmlFor={`why-${item.id}`} className="small muted">Why, in a few words. {decision && !changing ? "It goes in the report." : "It’s saved with your choice."}</label>
              <div>
                <input id={`why-${item.id}`} className="field" value={note} maxLength={240} autoFocus onChange={(e) => setNote(e.target.value)} />
                {decision && !changing && <button type="submit" className="btn" disabled={busy}>Save note</button>}
                {decision && !changing && <button type="button" className="btn quiet" onClick={() => { setNote(decision.note); setNoting(false); }}>Cancel</button>}
              </div>
            </form>
          )}
          <Problem>{problem}</Problem>
        </footer>
      )}
    </article>
  );
}

const Key = ({ children }: { children: string | number }) => <kbd aria-hidden>{children}</kbd>;

/** Says how long we have been waiting, so a lost answer never looks like a slow one. */
function useWaitedLong(since: string, waiting: boolean, seconds = 45): boolean {
  const [, redraw] = useState(0);
  const left = Date.parse(since) + seconds * 1000 - Date.now();
  useEffect(() => {
    if (!waiting || left <= 0) return;
    const t = setTimeout(() => redraw((n) => n + 1), left + 50);
    return () => clearTimeout(t);
  }, [waiting, since]);
  return waiting && left <= 0;
}

/** Once room has been kept for an answer it stays, so the buttons below don't move when the answer arrives. */
function useKeptRoom(waiting: boolean): true | undefined {
  const kept = useRef(false);
  if (waiting) kept.current = true;
  return kept.current || undefined;
}

function SuggestionArea({ say, inspectionId, item }: { say: Say; inspectionId: string; item: Item }) {
  const room = useKeptRoom(say.state === "waiting");
  const { act, busy, problem } = useAct();
  const slow = useWaitedLong(item.updatedAt, say.state === "waiting");
  const again = <button type="button" className="btn" disabled={busy} onClick={() => act(() => actions.suggest(inspectionId, item.id))}>{busy ? "Asking" : "Ask again"}</button>;
  const isMark = questionFor(item) === "new_mark";
  const choose = item.decision ? "You chose this one yourself." : isMark ? "Read both notes and say if anything is new." : "Read both notes and choose the label yourself.";

  if (say.state === "none") return null;
  if (say.state === "waiting") return (
    <div className="say" data-room={room} aria-busy={!slow}>
      {slow ? <><p className="say-line">No suggestion yet</p><p className="muted">This is taking longer than it should. {choose}</p>{again}</>
        : <><p className="say-line wait"><Busy>Reading both notes</Busy></p><p className="muted">{item.decision ? choose : "You can choose now without waiting."}</p></>}
      <Problem>{problem}</Problem>
    </div>
  );
  if (say.state === "off") return <div className="say"><p className="say-line">No suggestion, because AI is off</p><p className="muted">{choose}</p></div>;
  if (say.state === "failed") return (
    <div className="say" data-room={room}>
      <p className="say-line">No suggestion this time</p>
      <p className="muted">{say.why} {choose}</p>
      {again}
      <Problem>{problem}</Problem>
    </div>
  );
  const { s } = say;
  const { heading, reason, held } = wording(say);
  // The label is suggested from the notes alone. Once the photos have been compared, their advice is the better one.
  const photosSayMore = item.photoCheck?.status === "ok" && item.photoCheck.checkNext !== "";
  return (
    <div className="say" data-room={room}>
      <p className="say-by">AI suggestion</p>
      <p className="say-line">{heading}</p>
      <p>{reason}</p>
      {held && <p>{held}</p>}
      {s.checkNext && !photosSayMore && <p><span className="muted">What to look at: </span>{s.checkNext}</p>}
      {say.state === "unsure" && !held && <p className="muted">Nothing is picked for you here.</p>}
      <details className="how">
        <summary>How this was checked</summary>
        <ul>
          {s.checks.map((c, n) => (
            <li key={n}><b>{c.name}: {c.passed ? "yes" : "no"}</b>{c.detail && <span className="muted">{c.detail}</span>}</li>
          ))}
        </ul>
        <p className="muted">It read the two ratings, the two notes and the age. It is only a suggestion, and the report shows what you choose. <Link to="/accuracy">How often it gets this right</Link></p>
      </details>
    </div>
  );
}

function PhotoFindings({ inspection, item, ai }: { inspection: Inspection; item: Item; ai: Health["ai"] | null }) {
  const { act, busy, problem } = useAct();
  const both = item.moveIn.photos.length > 0 && item.moveOut.photos.length > 0;
  const c = item.photoCheck;
  const off = ai !== null && !ai.ready;
  const slow = useWaitedLong(item.updatedAt, both && !c && !off, 90);
  const room = useKeptRoom(both && !c && !off);
  if (!both) {
    const gap = item.moveIn.photos.length === 0 ? "move-in" : "move-out";
    return <p className="photos-say muted">There’s no {gap} photo, so the photos can’t be compared. Go by the ratings and notes.</p>;
  }
  const again = <button type="button" className="btn quiet" disabled={busy} onClick={() => act(() => actions.checkPhotos(inspection.id, item.id))}>{busy ? "Comparing" : c ? "Compare them again" : "Compare them"}</button>;
  if (off && (!c || c.status === "failed")) return <p className="photos-say muted">AI is off, so open the photos and compare them yourself.</p>;
  if (!c && !slow) return <div className="photos-say muted" data-room={room} aria-busy><Busy>Comparing the two photos</Busy></div>;
  if (!c || c.status === "failed") return (
    <div className="photos-say">
      <p className="muted">{c?.mismatch || "The photos haven’t been compared. Open them and look for yourself."} {again}</p>
      <Problem>{problem}</Problem>
    </div>
  );
  return (
    <div className="photos-say" data-room={room}>
      <p className="say-by">AI looked at the photos</p>
      {c.sameView === "no" && <p><b>The two photos don’t show the same view, so compare them with care.</b></p>}
      {c.sameView === "partly" && <p>The two photos only partly show the same view.</p>}
      {c.differences.length > 0 ? (
        <ul>{c.differences.map((d, n) => <li key={n}>{d.what.replace(/[.\s]+$/, "")}{d.where && <span className="muted">, {d.where.charAt(0).toLowerCase() + d.where.slice(1)}</span>}{!d.alsoInNote && <b> · not in the note</b>}</li>)}</ul>
      ) : c.sameView !== "no" && <p>It found no clear difference between them.</p>}
      {c.mismatch && <p>{c.mismatch}</p>}
      {c.checkNext && <p><span className="muted">What to look at: </span>{c.checkNext}</p>}
    </div>
  );
}
