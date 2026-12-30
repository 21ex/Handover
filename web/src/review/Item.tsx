import { useLayoutEffect, useRef, type RefObject } from "react";
import { ageAtMoveOut } from "../../../shared/age.ts";
import { needsDecision } from "../../../shared/compare.ts";
import { LABELS, labelName, type Inspection, type Item, type Label, type When } from "../../../shared/types.ts";
import { RoomArt } from "../art/index.tsx";
import { Problem, useAct } from "../desk/Page.tsx";
import { AiTag, ChoiceTiles, Glyph, GoButton, RoundButton } from "../kit/index.tsx";
import { actions } from "../store.ts";
import { paths } from "../walk/where.ts";
import { canBeNothing, type Go } from "./act.ts";
import { Pictures, RatingTags } from "./Pictures.tsx";
import type { Say } from "./suggest.ts";
import { useAfter } from "./useReview.ts";
import { aiLine, nothingNew, ratingsLine, reasonOf, standing, type AiLine, type Chosen } from "./words.ts";

export interface ItemProps {
  inspection: Inspection;
  item: Item;
  say: Say;
  slow: boolean;
  /** The label on screen: the saved one, or the one on its way. */
  chosen: Chosen | null;
  save: { state: "sending" | "failed"; problem: string } | null;
  way: Go;
  wide: boolean;
  onGo: () => void;
  onPick: (label: Label | null) => void;
  onUndo: () => void;
  note: { text: string; focus: number; write: (text: string) => void; done: () => void; open: () => void };
  /** Why an earlier label is gone, when another screen cleared it. */
  cleared: string;
  onPhoto: (when: When) => void;
  onAi: () => void;
  onNotes: () => void;
}

/** Why AI is or isn't suggesting something, as one line that opens the rest. */
export const lineOf = (p: Pick<ItemProps, "say" | "chosen" | "slow">, finished: boolean): AiLine | null => aiLine(p.say, p.chosen, p.slow, finished);

/** One change: what it looked like and looks like now, what somebody wrote, and the three labels. */
export function ItemView(p: ItemProps) {
  const { inspection, item, chosen, way, wide } = p;
  const finished = Boolean(inspection.finishedAt);
  const pictured = item.moveIn.photos.length + item.moveOut.photos.length > 0;
  const deciding = needsDecision(item) || chosen !== null;
  const lit = inspection.items.every((i) => i.room !== item.room || i.moveOut.status !== "todo");

  return (
    <div className="rv">
      <div className="g-stage rv-see" key={`see ${item.id}`}>
        {pictured ? <Pictures item={item} wide={wide} onOpen={p.onPhoto} /> : <><div className="rv-room"><RoomArt name={item.room} lit={lit} big /></div><RatingTags item={item} /></>}
      </div>
      <article className="g-panel rv-card" data-rv-item aria-label={item.name}>
        <Words key={`words ${item.id}`} {...p} finished={finished} />
        <div className="rv-do" role="group" aria-label={`Your decision for ${item.name}`}>
          {deciding && !finished && <p className="rv-ask" aria-hidden>Pick the one that fits best.</p>}
          {deciding && !finished && <Tiles item={item} say={p.say} chosen={chosen} onPick={p.onPick} />}
          {finished && chosen && <Settled chosen={chosen} />}
          <NextRow {...p} finished={finished} deciding={deciding} key={`next ${item.id}`} />
        </div>
      </article>
      {way.kind === "wait" && way.title === "Saving" && <p className="sr-only" role="status">Saving</p>}
    </div>
  );
}

/** The name, and one line: what was written at move-out. A desk has room for the move-in note too. Both in full are one press away. */
function Words({ inspection, item, say, chosen, slow, cleared, wide, onAi, onNotes, finished }: ItemProps & { finished: boolean }) {
  const line = lineOf({ say, chosen, slow }, finished);
  const written = item.moveOut.note.trim() || item.moveOut.notCheckedReason.trim();
  const before = item.moveIn.note.trim();
  const none = standing(item);
  const twins = inspection.items.filter((i) => i.name === item.name && i.room === item.room).length > 1;
  const ai = reasonOf(say);
  const said = written || (before ? `Was: ${before}` : ratingsLine(item));
  return (
    <div className="rv-words">
      <p className="rv-where">{[item.room, ageAtMoveOut(item.ageAtMoveIn, inspection.moveInDate, inspection.moveOutDate)].filter(Boolean).join(" · ")}</p>
      <header>
        <h1 id="rv-name" tabIndex={-1} title={item.name.length > 40 ? item.name : undefined} dir="auto">{item.name}{twins && <small> item {item.number}</small>}</h1>
        {!none && line && <span className="rv-ai" data-busy={say.state === "waiting" && !slow && !chosen ? true : undefined}><AiTag onPress={onAi}>{line.live || line.under ? <><span className="sr-only">{line.text} {line.under}</span><span aria-hidden>Why?</span></> : line.text}</AiTag></span>}
      </header>
      <div className="g-line">{none && <p className="rv-none">{none}</p>}<button type="button" className="rv-note" aria-haspopup="dialog" aria-label={`Both notes. ${said}`} onClick={onNotes} dir="auto">{said}</button></div>
      {ai && <p className="rv-why"><span className="rv-why-in"><b>{ai.differ ? "" : "AI: "}</b>{(ai.differ || ai.why).replace(/(\p{L})'(\p{L})/gu, "$1’$2")}</span>{ai.quotes.length > 0 && <span className="rv-why-in" dir="auto">From the note{ai.quotes.length > 1 && "s"}: {ai.quotes.map((q, n) => <span key={n}>{n > 0 && ", "}<q>{q.said}</q>{q.when === "move-in" && " (move-in)"}</span>)}</span>}</p>}
      {wide && written && before && <p className="rv-was" dir="auto">Move-in: {before}</p>}
      {cleared && !chosen && <p className="rv-cleared" role="status">{cleared}</p>}
    </div>
  );
}

/** The three labels, and a fourth when a mark may turn out to be old. None of them moves while the item is open. */
function Tiles({ item, say, chosen, onPick }: Pick<ItemProps, "item" | "say" | "chosen" | "onPick">) {
  const four = canBeNothing(item);
  return (
    <div className="rv-tiles" data-four={four || undefined}>
      <ChoiceTiles chosen={chosen?.label ?? null} suggested={chosen ? chosen.suggested : say.state === "agree" ? say.label : null} decided={chosen !== null} onPick={onPick} />
      {four && <button type="button" className="g-tile g-glass" aria-pressed={chosen !== null && chosen.label === null} onClick={() => onPick(null)}><span>{nothingNew}</span></button>}
    </div>
  );
}

/** The same places once the report is finished: only to look at, with the chosen one lit. */
function Settled({ chosen }: { chosen: Chosen }) {
  const name = chosen.label ? labelName(chosen.label) : nothingNew;
  return (
    <div className="rv-tiles rv-settled" role="img" aria-label={`Chosen: ${name}`}>
      {chosen.label ? <div className="g-tiles">{LABELS.map((l) => <div key={l.value} className="g-tile" data-chosen={l.value === chosen.label || undefined}><span>{l.name}</span></div>)}</div>
        : <div className="g-tile" data-chosen><Glyph name="check" /><span>{name}</span></div>}
    </div>
  );
}

/** The way on. Its place is kept, so nothing moves when it arrives. */
function NextRow({ inspection, item, chosen, save, way, wide, onGo, onUndo, note, finished, deciding }: ItemProps & { finished: boolean; deciding: boolean }) {
  const box = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { if (note.focus && wide) box.current?.focus({ preventScroll: true }); }, [note.focus]);
  const saving = useAfter(400, save?.state === "sending");
  const failed = save?.state === "failed";
  const next = <GoButton disabled={way.kind !== "next"} onPress={onGo}>{way.kind === "next" ? <><span aria-hidden>{way.short}</span><span className="sr-only">{way.title}</span></> : "Next"}</GoButton>;

  if (failed) return <div className="rv-next"><p className="rv-failed" role="alert"><b>Not saved.</b> {save.problem}</p><GoButton icon="again" onPress={onGo}>Try again</GoButton></div>;
  if (finished) return <div className="rv-next"><Reopen inspectionId={inspection.id} />{next}</div>;
  if (!deciding) {
    const gap = item.moveOut.rating === null;
    return <div className="rv-next">{gap && <GoButton quiet={item.moveOut.status !== "todo"} to={paths.item(inspection.id, item)}>{item.moveOut.status === "todo" ? "Check it now" : "Check it"}</GoButton>}{item.moveOut.status !== "todo" && next}</div>;
  }
  return (
    <div className="rv-next">
      {(chosen || note.text) && (wide && chosen ? <NoteField ref={box} note={note} /> : <RoundButton big on={Boolean(note.text)} name={saving ? "Saving" : note.text ? "Edit note" : "Add a note"} icon="pencil" onPress={note.open} />)}
      {chosen && <RoundButton big name="Undo" icon="undo" onPress={onUndo} />}
      {next}
    </div>
  );
}

/** On a desk the note is one line beside the labels. It is kept as it is typed, and saved a moment later. */
function NoteField({ ref, note }: { ref: RefObject<HTMLInputElement | null>; note: ItemProps["note"] }) {
  return (
    <input
      ref={ref} className="rv-field" type="text" maxLength={240} value={note.text} dir="auto" placeholder="Add a note" aria-label="Why, in a few words"
      onChange={(e) => note.write(e.target.value)} onBlur={(e) => { if (document.activeElement !== e.target) note.done(); /* not when only the window lost the focus */ }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        document.getElementById("rv-name")?.focus({ preventScroll: true }); // leaving the box saves it
      }}
    />
  );
}

function Reopen({ inspectionId }: { inspectionId: string }) {
  const { act, busy, problem } = useAct();
  return (
    <>
      <p className="rv-lock"><Glyph name="lock" />Finished</p>
      <GoButton quiet icon={null} busy={busy} onPress={() => { void act(() => actions.finish(inspectionId, false)).then((ok) => { if (ok) document.getElementById("rv-name")?.focus({ preventScroll: true }); }); }}>Reopen</GoButton>
      <Problem>{problem}</Problem>
    </>
  );
}
