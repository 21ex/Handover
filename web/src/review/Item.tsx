import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { changeOf, isUnsafe, needsDecision, nextStepForGap, questionFor, whyNotComparable } from "../../../shared/compare.ts";
import { LABELS, labelName, type Health, type Inspection, type Item, type Label, type When } from "../../../shared/types.ts";
import { ageText } from "../desk/format.ts";
import { Problem, useAct } from "../desk/Page.tsx";
import { DecisionRow, Fold, Go as GoCell, Icon, LabelSpot, SpotLine, UnsafeBadge, type IconName } from "../kit/index.tsx";
import { actions } from "../store.ts";
import { Busy, Link } from "../ui.tsx";
import { paths } from "../walk/where.ts";
import { canBeNothing, type Go } from "./act.ts";
import { AllNotes, Evidence, Flip } from "./Evidence.tsx";
import { HowChecked, Panel, PhotoFindings, Shortcuts } from "./Panels.tsx";
import { Facts, Plain, Small } from "./parts.tsx";
import type { Say } from "./suggest.ts";
import { useAfter } from "./useReview.ts";
import { canFlip, labelOr, lowerFirst, moveInEvidence, photoLine, readsLine, spotOf, twoAnswers, alsoLine, type Chosen } from "./words.ts";

type PanelName = "how" | "why" | "photos" | "notes" | "keys";

export interface ItemProps {
  inspection: Inspection;
  item: Item;
  ai: Health["ai"] | null;
  say: Say;
  slow: boolean;
  /** The label on screen: the saved one, or the one on its way. */
  chosen: Chosen | null;
  save: { state: "sending" | "failed"; problem: string } | null;
  go: Go;
  onGo: () => void;
  onPick: (label: Label | null) => void;
  onUndo: () => void;
  /** Another item: the last one labelled here, or one that couldn't be saved. */
  other: { item: Item; label: Label | null; failed: boolean; onUndo: () => void } | null;
  reason: { text: string; unsaved: boolean; open: boolean; focus: number };
  onReason: { write: (text: string) => void; done: () => void; open: () => void };
  /** Why an earlier label is gone, when another screen cleared it. */
  cleared: string;
  ask: { run: () => void; busy: boolean; problem: string };
  onPhoto: (when: When) => void;
  phone: boolean;
}

export function ItemView(p: ItemProps) {
  const { inspection, item, say, chosen, save, go, phone } = p;
  const finished = Boolean(inspection.finishedAt);
  const deciding = needsDecision(item) || chosen !== null;
  const [flip, setFlip] = useState(false);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const panelId = useId();
  const box = useRef<HTMLElement>(null);
  const reasonBox = useRef<HTMLTextAreaElement>(null);
  const flipping = flip && canFlip(item);
  const turn = (name: PanelName) => setPanel((now) => (now === name ? null : name));
  // A panel is about what was on screen when it was opened. Choosing a label closes it.
  useEffect(() => setPanel((now) => (now === "photos" || now === "keys" ? now : null)), [chosen?.label]);
  useLayoutEffect(() => { if (p.reason.focus) reasonBox.current?.focus({ preventScroll: !phone }); }, [p.reason.focus]);

  const s = say.state === "agree" || say.state === "unsure" ? say.s : null;
  const suggested = chosen ? chosen.suggested : say.state === "agree" ? say.label : null;
  const spot = spotOf(item, say, chosen, finished);
  const reads = s && !spot.struck ? readsLine(s) : "";
  const photos = photoLine(item, p.ai !== null && !p.ai.ready);
  const showReason = deciding && !finished && (p.reason.open || Boolean(spot.struck));
  const saying = useAfter(400, save?.state === "sending" || (p.reason.unsaved && chosen !== null && !save));

  const folds: { name: PanelName; words: ReactNode }[] = [];
  if (s && (showReason || (finished && p.reason.text))) folds.push({ name: "why", words: suggested ? `Why AI suggested ${labelName(suggested)}` : "What AI said" });
  if (photos) folds.push({ name: "photos", words: photos });

  const fold = (name: PanelName, words: ReactNode) => <Fold key={name} open={panel === name} controls={panelId} onToggle={() => turn(name)}>{words}</Fold>;
  const titles: Record<PanelName, string> = { how: "How this was checked", why: suggested ? `Why AI suggested ${labelName(suggested)}` : "What AI said", photos: "What AI saw in the photos", notes: "Both notes", keys: "Keyboard shortcuts" };
  const askAgain = p.ai?.ready && !finished && questionFor(item) && (
    <><button type="button" className="btn small" aria-disabled={p.ask.busy || undefined} onClick={() => { if (!p.ask.busy) p.ask.run(); }}><Icon name="again" />{p.ask.busy ? "Asking" : "Ask again"}</button><Problem>{p.ask.problem}</Problem></>
  );
  const opened = panel && (
    <Panel key={panel} title={titles[panel]} id={panelId} onClose={() => setPanel(null)}>
      {panel === "how" && s && <HowChecked s={s} again={askAgain} />}
      {panel === "why" && s && <HowChecked s={s} why again={askAgain} />}
      {panel === "photos" && <PhotoFindings inspection={inspection} item={item} ai={p.ai} />}
      {panel === "notes" && <AllNotes inspection={inspection} item={item} />}
      {panel === "keys" && <Shortcuts />}
    </Panel>
  );

  const head = <h1 id="rv-name" tabIndex={-1} title={item.name.length > 40 ? item.name : undefined} dir="auto">{item.name}</h1>;
  const facts = <Facts of={[item.room, ageText(item.ageAtMoveIn), `Item ${item.number}`, item.addedLater && "Added here, not in the file", questionFor(item) === "new_mark" && deciding && "Same rating, new note"]} />;
  const unsafe = isUnsafe(item) && <UnsafeBadge big>Unsafe. Get this fixed today.</UnsafeBadge>;
  const evidence = flipping ? <Flip inspection={inspection} item={item} /> : <Evidence inspection={inspection} item={item} onPhoto={p.onPhoto} onNotes={() => turn("notes")} />;
  const label = (
    <LabelSpot state={spot.state === "empty" ? "blank" : spot.state} word={spot.word || undefined} was={spot.struck || undefined}>
      {spot.who.length > 0 && <SpotLine>{spot.who.map((w, n) => <span key={n}>{n > 0 && " "}{w.strong ? <b>{w.text}</b> : w.text}</span>)}</SpotLine>}
      {reads && s && <SpotLine>{fold("how", reads)}</SpotLine>}
    </LabelSpot>
  );
  const why = showReason
    ? <Reason ref={reasonBox} text={p.reason.text} saved={chosen !== null} on={p.onReason} cleared={p.cleared} />
    : <Why {...p} finished={finished} deciding={deciding} sure={s?.checkNext ? () => turn("how") : undefined} />;

  const row = !deciding || finished ? (
    <div className="k-decide" data-decided={chosen ? true : undefined}>
      <div className="rv-quiet">
        {finished ? <Finished inspectionId={inspection.id} /> : (item.moveOut.rating === null) && <Link className="btn" to={paths.item(inspection.id, item)}>Open {item.name.length > 30 ? "it" : item.name} on the walk</Link>}
      </div>
      <Cell go={go} onPress={p.onGo} />
    </div>
  ) : (
    <DecisionRow chosen={chosen?.label ?? null} suggested={suggested} decided={chosen !== null} onPick={p.onPick} go={<Cell go={go} onPress={p.onGo} busy={p.ask.busy && go.kind === "ask-again"} />} />
  );

  const state = save?.state === "failed" ? <Problem>{save.problem}</Problem>
    : chosen && !finished && <span className="k-2 rv-saved">{save || p.reason.unsaved ? (saying ? "Saving" : "") : "Saved"}</span>;
  const undo = chosen && !finished && save?.state !== "failed" && <button type="button" className="k-link" onClick={p.onUndo}>Undo</button>;
  // A mark that AI calls new can still be an old one, and then the fourth box is taken by Agree.
  const nothing = go.kind === "agree" && canBeNothing(item) && <button type="button" className="k-link" onClick={() => p.onPick(null)}>Nothing new here</button>;
  const add = deciding && !finished && !showReason && <button type="button" className="k-fold" onClick={p.onReason.open}><Icon name="note" />{chosen && p.reason.text ? "Edit note" : "Add a note"}</button>;
  const other = p.other && !finished && (p.other.failed
    ? <span className="rv-last"><span className="k-cut"><b>{p.other.item.name}</b> isn’t saved.</span><button type="button" className="k-link" onClick={p.other.onUndo}>Try again</button></span>
    : !chosen && <span className="k-2 rv-last"><span className="k-cut">Last: {p.other.item.name}, <b>{labelOr(p.other.label)}</b></span><button type="button" className="k-link" aria-label={`Undo ${p.other.item.name}`} onClick={p.other.onUndo}>Undo</button></span>);
  const askProblem = p.ask.problem && go.kind === "ask-again" && <Problem>{p.ask.problem}</Problem>;

  if (phone) return (
    <>
      <article className="rv-mi-in" ref={box} data-rv-item aria-label={item.name}>
        {head}<p className="k-2">{facts}</p>{unsafe}
        {evidence}
        {canFlip(item) && <div className="rv-tools"><FlipButton on={flipping} onPress={() => setFlip(!flip)} /></div>}
        {label}
        {panel === "how" && opened}
        {why}
        <div className="rv-folds">{add}{folds.map((f) => fold(f.name, f.words))}{nothing}</div>
        {panel && panel !== "how" && opened}
        {deciding && !finished && <dl className="rv-mean">{LABELS.map((l) => <div key={l.value}><dt>{l.name}</dt><dd>{l.meaning}</dd></div>)}</dl>}
      </article>
      <div className="k-foot">
        {(undo || state || other || askProblem) && <div className="rv-m-under">{undo}{state}{askProblem}{other}</div>}
        <div role="group" aria-label={`Your decision for ${item.name}`}>{row}</div>
      </div>
    </>
  );

  return (
    <article className="rv-item" ref={box} data-rv-item aria-label={item.name}>
      <div className="rv-top">
        <div>{head}<p>{facts}</p></div>
        <div className="rv-tools">
          {unsafe}
          {canFlip(item) && <FlipButton on={flipping} onPress={() => setFlip(!flip)} />}
          {item.moveIn.photos.length + item.moveOut.photos.length > 0 && <button type="button" className="btn small" onClick={() => p.onPhoto(item.moveOut.photos.length ? "moveOut" : "moveIn")}><Icon name="large" />Enlarge</button>}
        </div>
      </div>
      {evidence}
      <div className="rv-say">{label}{why}{opened}</div>
      <div className="rv-row" role="group" aria-label={`Your decision for ${item.name}`}>{row}</div>
      <div className="rv-under">
        {undo}{state}{add}{nothing}{folds.map((f) => fold(f.name, f.words))}{askProblem}{other}
        <button type="button" className="k-link rv-keys-link" aria-expanded={panel === "keys"} onClick={() => turn("keys")}>Keyboard shortcuts</button>
      </div>
    </article>
  );
}

const FlipButton = ({ on, onPress }: { on: boolean; onPress: () => void }) => <button type="button" className="btn small" aria-pressed={on} onClick={onPress}><Icon name="flip" />Flip</button>;

const ICON: Partial<Record<Go["kind"], IconName>> = { next: "next", "save-again": "again", "ask-again": "again" };
const LOOK = { agree: "agree", nothing: "other", "save-again": "again", "ask-again": "other", next: "next", wait: "wait" } as const;
function Cell({ go, onPress, busy }: { go: Go; onPress: () => void; busy?: boolean }) {
  return <GoCell kind={LOOK[go.kind]} name={go.title} about={<Plain>{busy ? "Asking" : go.under}</Plain>} icon={ICON[go.kind]} onPress={onPress} busy={busy} />;
}

function Finished({ inspectionId }: { inspectionId: string }) {
  const { act, busy, problem, pending } = useAct();
  return (
    <>
      <Icon name="lock" />
      <div><p>This report is finished. Reopen it to change anything.</p><Problem>{problem}</Problem></div>
      <button type="button" className="btn" {...pending} onClick={() => { void act(() => actions.finish(inspectionId, false)).then((ok) => { if (ok) document.getElementById("rv-name")?.focus({ preventScroll: true }); }); }}>{busy ? "Reopening" : "Reopen"}</button>
    </>
  );
}

/** The reason box. What is typed is kept in this browser at once, and saved with the label a moment later. */
function Reason({ ref, text, saved, on, cleared }: { ref: RefObject<HTMLTextAreaElement | null>; text: string; saved: boolean; on: ItemProps["onReason"]; cleared: string }) {
  const id = useId();
  return (
    <div className="rv-why">
      {cleared && <p className="rv-cleared">{cleared}</p>}
      <div className="k-ask">
        <label htmlFor={id}>Why, in a few words. {saved ? "It goes in the report." : "It’s saved with your choice."}</label>
        <textarea
          id={id} ref={ref} className="field" rows={1} maxLength={240} value={text} dir="auto" onChange={(e) => on.write(e.target.value.replace(/\n/g, " "))} onBlur={(e) => { if (document.activeElement !== e.target) on.done(); /* not when only the window lost the focus */ }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
            e.preventDefault();
            document.getElementById("rv-name")?.focus({ preventScroll: true }); // leaving the box saves it
          }}
        />
      </div>
    </div>
  );
}

/** What there is to say beside the label: AI's reason, or why there is none, or why no label belongs here. */
function Why({ inspection, item, say, chosen, cleared, reason, slow, finished, deciding, ask, sure }: ItemProps & { finished: boolean; deciding: boolean; sure?: () => void }) {
  const evidence = <Plain>{moveInEvidence(item)}</Plain>;
  const notes = questionFor(item) === "new_mark" ? "Read both notes and say if anything is new." : "Read both notes and choose the label yourself.";
  const gone = cleared && <p className="rv-cleared">{cleared}</p>;
  if (reason.text && chosen) return <div className="rv-why"><p className="k-2 rv-small">Why, printed in the report</p><p className="rv-said" dir="auto">{reason.text}</p></div>;

  if (!deciding) {
    const change = changeOf(item);
    if (change === "cannot_compare") return <div className="rv-why"><p>Can’t be compared. <Plain>{whyNotComparable(item)}</Plain></p><Small><Plain>{nextStepForGap(item)}</Plain></Small></div>;
    if (change === "to_do") return <div className="rv-why"><p>Nobody has looked at this item yet.</p><Small>It shows up in the list as soon as it’s entered on the walk.</Small></div>;
    if (change === "better") return <div className="rv-why"><p>It got better. That’s a change, but it needs no label.</p>{item.moveOut.note.trim() && <Small>There is a move-out note, so read that too.</Small>}</div>;
    const old = item.suggestion?.mark === "already_there" && item.suggestion.reason;
    return <div className="rv-why"><p>Same rating as at <span className="k-keep">move-in</span>, so it needs no label.</p>{old && <p data-ai>AI compared the notes: <Plain ai>{old}</Plain></p>}</div>;
  }

  if (say.state === "agree" || say.state === "unsure") {
    const { s } = say;
    const two = twoAnswers(s);
    if (two) return (
      <div className="rv-why">
        {gone}
        <div className="rv-two">{two.map((a, n) => <div key={n}><h2>{n ? "The other" : "One read"} said {a.said}</h2><p><Plain ai>{a.why || "It gave no reason."}</Plain></p></div>)}</div>
      </div>
    );
    const also = alsoLine(s);
    return (
      <div className="rv-why">
        {gone}
        <p data-ai><Plain ai>{s.reason}</Plain></p>
        <p className="rv-sure">
          {also && <><b>{also}</b> </>}{evidence}
          {s.checkNext && <><span className="rv-sure-text"> To be sure: <Plain ai>{lowerFirst(s.checkNext)}</Plain></span>{sure && <button type="button" className="k-fold rv-sure-fold" onClick={sure}>To be sure<Icon name="down" /></button>}</>}
        </p>
      </div>
    );
  }
  return (
    <div className="rv-why">
      {gone}
      {say.state === "waiting" && !slow ? <><p><Busy>Reading both notes</Busy></p><Small>You can choose now without waiting. Nothing will move when the answer comes.</Small></>
        : say.state === "waiting" ? <><p>No suggestion yet. This is taking longer than it should.</p><Small>{notes}</Small></>
        : say.state === "off" ? <><p>No suggestion, because AI is off.</p><Small>{notes}</Small></>
        : say.state === "failed" ? <><p>No suggestion this time. <Plain ai>{say.why}</Plain></p><Small>{notes}{canBeNothing(item) && !finished && <> <button type="button" className="k-link" aria-disabled={ask.busy || undefined} onClick={() => { if (!ask.busy) ask.run(); }}>{ask.busy ? "Asking" : "Ask again"}</button></>}</Small></>
        : <p className="k-2">AI made no suggestion for this item.</p>}
      <Small>{evidence}</Small>
      {inspection.finishedAt && !chosen && <Small>No label was chosen.</Small>}
    </div>
  );
}
