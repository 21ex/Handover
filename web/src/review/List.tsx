import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { changeOf, needsDecision, summarize } from "../../../shared/compare.ts";
import { labelName, type Inspection, type Item } from "../../../shared/types.ts";
import { Glyph, Sheet } from "../kit/index.tsx";
import { STEPS } from "../steps.tsx";
import { foldedGroups, needsLabelGroups, type Group } from "./order.ts";
import type { Choice } from "./useReview.ts";
import { n, progressOf, ratingsLine } from "./words.ts";

interface Props {
  inspection: Inspection;
  groups: Group[];
  openId: string;
  choiceOf: (item: Item) => Choice | null;
  onOpen: (item: Item) => void;
}

const stateOf = (item: Item, choice: Choice | null) => (choice?.failed ? "Not saved" : choice ? (choice.label ? labelName(choice.label) : "Nothing new") : needsDecision(item) ? "Not decided" : "");
/** Why nobody has to choose: what the person wrote, or the ratings. */
const why = (item: Item) => (changeOf(item) === "cannot_compare" ? item.moveOut.notCheckedReason.trim() || ratingsLine(item) : ratingsLine(item));

function Row({ item, room, choice, open, onOpen }: { item: Item; room: boolean; choice: Choice | null; open: boolean; onOpen: () => void }) {
  const state = stateOf(item, choice);
  const under = needsDecision(item) ? (room ? item.room : "") : [room && item.room, why(item)].filter(Boolean).join(", ");
  return (
    <button type="button" className="rv-row" aria-current={open || undefined} aria-label={[item.name, item.room, why(item), state].filter(Boolean).join(". ")} onClick={onOpen}>
      <span><b dir="auto">{item.name}</b>{under && <small dir="auto">{under}</small>}</span>
      {choice?.failed ? <small>Not saved</small> : choice ? <i className="rv-mark" data-chosen><Glyph name={choice.label ?? "check"} /></i> : needsDecision(item) && <i className="rv-mark" />}
    </button>
  );
}

const count = (groups: Group[]) => groups.reduce((sum, g) => sum + g.items.length, 0);

/** Every item: the unsafe ones first, new marks, the rooms, and behind one line each what needs no label and what nobody has walked. */
export function List({ inspection, groups, openId, choiceOf, onOpen }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const rest = foldedGroups(groups), todo = groups.filter((g) => g.place === "todo");
  const holds = (gs: Group[]) => gs.some((g) => g.items.some((i) => i.id === openId));
  const [open, setOpen] = useState({ rest: false, todo: false });
  const inRest = holds(rest), inTodo = holds(todo);
  useEffect(() => { if (inRest || inTodo) setOpen((o) => ({ rest: o.rest || inRest, todo: o.todo || inTodo })); }, [inRest, inTodo]);
  useEffect(() => { box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }); }, [openId]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const rows = [...box.current!.querySelectorAll<HTMLElement>(".rv-row")];
    (e.key === "Home" ? rows[0] : rows.at(-1))?.focus();
  };
  const section = (g: Group) => (
    <section key={g.key}>
      <h3 data-unsafe={g.place === "unsafe" || undefined}>{g.name}</h3>
      {g.items.map((i) => <Row key={i.id} item={i} room={g.place !== "room"} choice={choiceOf(i)} open={i.id === openId} onOpen={() => onOpen(i)} />)}
    </section>
  );
  const fold = (which: "rest" | "todo", words: string, gs: Group[]) => gs.length > 0 && (
    <>
      <button type="button" className="rv-fold" aria-expanded={open[which]} onClick={() => setOpen({ ...open, [which]: !open[which] })}>{words}<Glyph name="down" /></button>
      {open[which] && gs.map(section)}
    </>
  );
  const quiet = count(rest);
  return (
    <div className="rv-list" ref={box} data-rv-list onKeyDown={onKey}>
      {needsLabelGroups(groups).map(section)}
      {fold("todo", `${n(count(todo), "item")} not walked yet`, todo)}
      {fold("rest", `${quiet} ${quiet === 1 ? "needs" : "need"} no label`, rest)}
    </div>
  );
}

export const listTitle = (inspection: Inspection) => (summarize(inspection.items).toDecide ? progressOf(inspection.items).text : STEPS.review);

export const ListSheet = ({ onClose, onOpen, ...rest }: Props & { onClose: () => void }) => (
  <Sheet title={listTitle(rest.inspection)} onClose={onClose}>{(close) => <List {...rest} onOpen={(i) => { close(); onOpen(i); }} />}</Sheet>
);
