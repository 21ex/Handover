import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { needsDecision } from "../../../shared/compare.ts";
import { LABELS, labelName, type Inspection, type Item, type Label, type When } from "../../../shared/types.ts";
import { RoomArt, roomKind } from "../art/index.tsx";
import { Problem, useAct } from "../desk/Page.tsx";
import { AiTag, ChoiceTiles, Glyph, GoldButton, UnsafeTag } from "../kit/index.tsx";
import { actions } from "../store.ts";
import { paths } from "../walk/where.ts";
import { canBeNothing, type Go } from "./act.ts";
import { Pictures } from "./Pictures.tsx";
import type { Say } from "./suggest.ts";
import { useAfter } from "./useReview.ts";
import { aiLine, nothingNew, ratingsLine, standing, type AiLine, type Chosen } from "./words.ts";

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

const sizeOf = (name: string) => (name.length <= 16 ? "big" : name.length <= 40 ? "mid" : "small");

/** One change: what it looked like and looks like now, what somebody wrote, and the three labels. */
export function ItemView(p: ItemProps) {
  const { inspection, item, chosen, way, wide } = p;
  const finished = Boolean(inspection.finishedAt);
  const pictured = item.moveIn.photos.length + item.moveOut.photos.length > 0;
  const deciding = needsDecision(item) || chosen !== null;
  const unsafe = item.moveOut.rating === 1;
  const lit = inspection.items.every((i) => i.room !== item.room || i.moveOut.status !== "todo");

  // On a phone the card grows upwards to make room for Next, and the labels stay where they are.
  const first = useRef({ id: item.id, chosen: chosen !== null });
  if (first.current.id !== item.id) first.current = { id: item.id, chosen: chosen !== null };
  const grew = chosen !== null && !first.current.chosen;

  return (
    <div className="rv" data-look={pictured ? "photos" : "room"} data-chosen={chosen ? true : undefined} data-grew={grew || undefined}>
      <div className="rv-see" key={`see ${item.id}`}>
        {pictured ? <Pictures item={item} wide={wide} onOpen={p.onPhoto} /> : <div className="rv-room"><RoomArt name={item.room} lit={lit} unsafe={unsafe} big fade /></div>}
      </div>
      <article className="rv-card" data-rv-item aria-label={item.name}>
        <Words key={`words ${item.id}`} {...p} finished={finished} pictured={pictured} unsafe={unsafe} />
        <div className="rv-do" role="group" aria-label={`Your decision for ${item.name}`}>
          {deciding && !finished && <Tiles item={item} say={p.say} chosen={chosen} onPick={p.onPick} />}
          {finished && chosen && <Settled chosen={chosen} />}
          <NextRow {...p} finished={finished} deciding={deciding} key={`next ${item.id}`} />
        </div>
      </article>
      {way.kind === "wait" && way.title === "Saving" && <p className="sr-only" role="status">Saving</p>}
    </div>
  );
}

function Words({ inspection, item, say, chosen, slow, cleared, note, onAi, onNotes, finished, pictured, unsafe }: ItemProps & { finished: boolean; pictured: boolean; unsafe: boolean }) {
  const line = lineOf({ say, chosen, slow }, finished);
  const written = item.moveOut.note.trim() || item.moveOut.notCheckedReason.trim();
  const before = item.moveIn.note.trim();
  const [box, over] = useOverflows();
  const [was, wasOver] = useOverflows();
  const none = standing(item);
  const twins = inspection.items.filter((i) => i.name === item.name && i.room === item.room).length > 1;
  return (
    <div className="rv-words">
      <div className="rv-line">
        {unsafe && <UnsafeTag />}
        {pictured || twins || roomKind(item.room) === "room" ? <p className="rv-where" dir="auto">{item.room}{twins && `, item ${item.number}`}</p> : !unsafe && <span className="sr-only">{item.room}</span>}
        {none ? <p className="rv-none">{none}</p> : line && (
          <span className="rv-ai" data-quiet={!line.gold || undefined} data-busy={say.state === "waiting" && !slow && !chosen ? true : undefined}><AiTag onPress={onAi}>{line.gold || line.under ? <><span className="sr-only">{line.text} {line.under}</span><span aria-hidden>Why?</span></> : line.text}</AiTag></span>
        )}
      </div>
      <h1 id="rv-name" tabIndex={-1} data-size={sizeOf(item.name)} title={item.name.length > 40 ? item.name : undefined} dir="auto">{item.name}</h1>
      {written && <p className="rv-note" ref={box} dir="auto">{written}</p>}
      {(before || !pictured) && <p className="rv-was" ref={was} dir="auto">{!pictured && <span>{ratingsLine(item)}</span>}{before && <span><span className="sr-only">Move-in: </span>Was: {before}</span>}</p>}
      {(over || wasOver) && <button type="button" className="rv-text" onClick={onNotes}>Read all of it</button>}
      {cleared && !chosen && <p className="rv-cleared" role="status">{cleared}</p>}
      {chosen && note.text && <p className="rv-why" dir="auto"><Glyph name="pencil" /><span>{note.text}</span></p>}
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
  const next = way.kind === "next" && <GoldButton onPress={onGo}><span aria-hidden>{way.short}</span><span className="sr-only">{way.title}</span></GoldButton>;

  if (failed) return <div className="rv-next" data-on><p className="rv-failed" role="alert"><b>Not saved.</b> {save.problem}</p><GoldButton icon="again" onPress={onGo}>Try again</GoldButton></div>;
  if (finished) return <div className="rv-next" data-on><Reopen inspectionId={inspection.id} />{next}</div>;
  if (!deciding) {
    const gap = item.moveOut.rating === null;
    return <div className="rv-next" data-on data-alone>{gap && <GoldButton quiet={item.moveOut.status !== "todo"} to={paths.item(inspection.id, item)}>{item.moveOut.status === "todo" ? "Check it now" : "Check it"}</GoldButton>}{item.moveOut.status !== "todo" && next}</div>;
  }
  if (!chosen) return <div className="rv-next">{note.text && <button type="button" className="rv-text" onClick={note.open}>Edit note</button>}</div>;
  return (
    <div className="rv-next" data-on>
      <button type="button" className="rv-text" onClick={onUndo}>Undo</button>
      {wide ? <NoteField ref={box} note={note} /> : <button type="button" className="rv-text" onClick={note.open}>{saving ? "Saving" : note.text ? "Edit note" : "Add a note"}</button>}
      {next || <span className="rv-text" role="status">{saving && "Saving"}</span>}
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
      <GoldButton quiet icon={null} busy={busy} onPress={() => { void act(() => actions.finish(inspectionId, false)).then((ok) => { if (ok) document.getElementById("rv-name")?.focus({ preventScroll: true }); }); }}>Reopen</GoldButton>
      <Problem>{problem}</Problem>
    </>
  );
}

/** A text in the space it has, and whether some of it doesn't fit. */
function useOverflows(): [(el: HTMLElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!el) return setOver(false);
    const look = () => setOver(el.scrollHeight > el.clientHeight + 2);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return [setEl, over];
}
