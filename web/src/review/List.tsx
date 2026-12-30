import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { changeOf, needsDecision, summarize } from "../../../shared/compare.ts";
import { type Health, type Inspection, type Item, type Label } from "../../../shared/types.ts";
import { fromTo } from "../desk/format.ts";
import { Figure, Figures, Icon, Meter, Notice, SideList } from "../kit/index.tsx";
import { foldedGroups, needsLabelGroups, type Group } from "./order.ts";
import { aiOffLine, figuresOf, labelOr, n, progressOf, restLine } from "./words.ts";

/** What a row says about its label. Undefined while nobody has decided. */
export type RowWord = { text: string; plain?: boolean } | undefined;
export interface Choice { label: Label | null; failed: boolean }

export function rowWord(item: Item, choice: Choice | null, finished: boolean): RowWord {
  if (choice?.failed && !finished) return { text: "Not saved" };
  if (choice) return { text: choice.label ? labelOr(choice.label) : "Nothing new" };
  if (needsDecision(item) || changeOf(item) === "to_do") return undefined;
  return { text: "No label", plain: true };
}

interface Props {
  inspection: Inspection;
  groups: Group[];
  openId: string;
  ai: Health["ai"] | null;
  choiceOf: (item: Item) => Choice | null;
  onOpen: (item: Item) => void;
  onStep: (by: 1 | -1) => void;
}

/** Starts with the item's own name, then where it is, what changed and what was decided. */
const rowName = (i: Item, word: RowWord) => `${i.name}. ${i.room}, ${changeOf(i) === "to_do" ? "not walked yet" : fromTo(i)}. ${word?.text ?? "Not decided"}`;
const isUnsafe = (i: Item) => i.moveOut.rating === 1;

/** Which folded part is open. The one that holds the open item always is. */
function useFolds(groups: Group[], openId: string) {
  const [open, setOpen] = useState({ rest: false, todo: false });
  const holds = (gs: Group[]) => gs.some((g) => g.items.some((i) => i.id === openId));
  const rest = foldedGroups(groups), todo = groups.filter((g) => g.place === "todo");
  const inRest = holds(rest), inTodo = holds(todo);
  useEffect(() => { if (inRest || inTodo) setOpen((o) => ({ rest: o.rest || inRest, todo: o.todo || inTodo })); }, [inRest, inTodo, openId]);
  return { rest, todo, open, turn: (which: "rest" | "todo") => setOpen((o) => ({ ...o, [which]: !o[which] })) };
}

const countIn = (gs: Group[]) => gs.reduce((sum, g) => sum + g.items.length, 0);
function roomsIn(items: Item[]): string {
  const rooms = [...new Set(items.map((i) => i.room))];
  return rooms.length > 4 ? `${rooms.slice(0, 3).join(", ")} and ${rooms.length - 3} more rooms` : rooms.length > 1 ? `${rooms.slice(0, -1).join(", ")} and ${rooms.at(-1)}` : rooms.join("");
}

function Counts({ items }: { items: Item[] }) {
  const figures = figuresOf(items);
  if (figures.length === 0) return null;
  return <Figures className="rv-counts">{figures.map((f) => <Figure key={f.key} value={f.value} name={f.name} more={f.under || undefined} />)}</Figures>;
}

/** The list beside the board: the figures, the progress, and every item with its two ratings and its label. */
export function ListPane({ inspection, groups, openId, ai, choiceOf, onOpen, onStep }: Props) {
  const nav = useRef<HTMLElement>(null);
  const { rest, todo, open, turn } = useFolds(groups, openId);
  const progress = progressOf(inspection.items);
  const below = useBelow(nav, `${openId}${open.rest}${open.todo}${inspection.updatedAt}`);
  const nothingWalked = summarize(inspection.items).entered === 0;
  const finished = Boolean(inspection.finishedAt);

  // The open row is always in view, and the page itself never moves for it.
  useEffect(() => {
    const box = nav.current, row = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !row) return;
    const b = box.getBoundingClientRect(), r = row.getBoundingClientRect(), room = 44;
    if (r.top - room < b.top) box.scrollTop += r.top - room - b.top;
    else if (r.bottom + room > b.bottom) box.scrollTop += r.bottom + room - b.bottom;
  }, [openId, open.rest, open.todo]);

  // One stop for the Tab key: the open row, or the first one.
  const first = openId || groups[0]?.items[0]?.id;
  const heads = <span className="rv-heads" aria-hidden><span>In</span><span>Out</span><span>{nothingWalked ? "" : "Label"}</span></span>;
  const group = (g: Group) => (
    <section key={g.key} className="k-group" data-stack={g.name.length > 15 || undefined}>
      <h2 className="k-group-name k-cut" title={g.name.length > 15 ? g.name : undefined} data-unsafe={g.place === "unsafe" || undefined}>{g.name}</h2>
      <ul>
        {g.items.map((i) => {
          const word = rowWord(i, choiceOf(i), finished);
          return (
            <li className="k-item" key={i.id}>
              <button type="button" className="k-row" aria-current={i.id === openId || undefined} aria-label={rowName(i, word)} title={`${i.name}, ${i.room}`} tabIndex={i.id === first ? 0 : -1} onClick={() => onOpen(i)}>
                <span className="k-cut">{i.name}</span>
                <span className="k-num k-in">{i.moveIn.rating ?? "–"}</span>
                <span className="k-num k-out" data-unsafe={isUnsafe(i) || undefined}>{changeOf(i) === "to_do" ? "" : i.moveOut.rating ?? "–"}</span>
                {word ? <span className="k-said" data-none={word.plain || undefined}>{word.text}</span> : <span className="k-empty" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
  const onKey = (e: KeyboardEvent) => {
    const row = (e.target as HTMLElement).closest(".k-row");
    if (row && (e.key === "Home" || e.key === "End")) {
      e.preventDefault();
      const rows = [...nav.current!.querySelectorAll<HTMLElement>(".k-row")];
      (e.key === "Home" ? rows[0] : rows.at(-1))?.focus();
    }
  };

  return (
    <SideList label="Progress and list of changes">
      <div className="k-list-top">
        <Counts items={inspection.items} />
        <div className="rv-prog">
          {progress.total > 1 && <Meter value={progress.done} of={progress.total} />}
          <div className="rv-prog-line" data-done={progress.finished || undefined}>
            <b>{progress.text}</b>
            {!nothingWalked && progress.total > 1 && <>
              <button type="button" aria-label="Previous item" onClick={() => onStep(-1)}><Icon name="chevron-up" /></button>
              <button type="button" aria-label="Next item" onClick={() => onStep(1)}><Icon name="chevron-down" /></button>
            </>}
            {heads}
          </div>
        </div>
        {ai && !ai.ready && !nothingWalked && !finished && <Notice>{aiOffLine(inspection.items)}</Notice>}
      </div>
      <nav className="k-scroll rv-scroll" aria-label="Changes" ref={nav} data-rv-list onKeyDown={onKey}>
        {heads}
        {nothingWalked ? roomGroups(todo).map(group) : needsLabelGroups(groups).map(group)}
        {!nothingWalked && todo.length > 0 && <>
          <div className="rv-rest">
            <button type="button" className="k-fold" aria-expanded={open.todo} onClick={() => turn("todo")}>{n(countIn(todo), "item")} not walked yet<Icon name="down" /></button>
            {!open.todo && <p>{roomsIn(todo[0]!.items)}</p>}
          </div>
          {open.todo && roomGroups(todo).map(group)}
        </>}
        {rest.length > 0 && <>
          <div className="rv-rest">
            <button type="button" className="k-fold" aria-expanded={open.rest} onClick={() => turn("rest")}>{countIn(rest)} {countIn(rest) === 1 ? "needs" : "need"} no label<Icon name="down" /></button>
            {!open.rest && <p>{restLine(rest.flatMap((g) => g.items))}</p>}
          </div>
          {open.rest && rest.map(group)}
        </>}
      </nav>
      {below > 0 && <button type="button" className="k-more" tabIndex={-1} onClick={() => nav.current?.scrollBy({ top: nav.current.clientHeight * 0.8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}><span>{below} more below</span><Icon name="chevron-down" /></button>}
    </SideList>
  );
}

/** Items nobody has walked, room by room. */
const roomGroups = (todo: Group[]): Group[] => {
  const items = todo.flatMap((g) => g.items);
  return [...new Set(items.map((i) => i.room))].map((room) => ({ key: `todo ${room}`, place: "todo", name: room, items: items.filter((i) => i.room === room) }));
};

/** How many rows are below the edge of the list, and a line on top once it is scrolled. */
function useBelow(nav: RefObject<HTMLElement | null>, about: string): number {
  const [below, setBelow] = useState(0);
  useEffect(() => {
    const box = nav.current;
    if (!box) return;
    const look = () => {
      const edge = box.getBoundingClientRect().bottom;
      const all = [...box.querySelectorAll(".k-row")];
      setBelow(box.scrollHeight > box.clientHeight + 2 ? all.filter((r) => r.getBoundingClientRect().bottom > edge + 2).length : 0);
      box.toggleAttribute("data-scrolled", box.scrollTop > 4);
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(box);
    box.addEventListener("scroll", look, { passive: true });
    return () => { watch.disconnect(); box.removeEventListener("scroll", look); };
  }, [about]);
  return below;
}

/** The same list as a page of its own, for a phone. */
export function ListPage({ inspection, groups, openId, ai, choiceOf, onOpen }: Omit<Props, "onStep">) {
  const { rest, todo, open, turn } = useFolds(groups, openId);
  const progress = progressOf(inspection.items);
  const finished = Boolean(inspection.finishedAt);
  const nothingWalked = summarize(inspection.items).entered === 0;
  const group = (g: Group) => (
    <section className="rv-m-group" key={g.key}>
      <h2 data-unsafe={g.place === "unsafe" || undefined}>{g.name}</h2>
      <ul>
        {g.items.map((i) => {
          const word = rowWord(i, choiceOf(i), finished);
          const change = fromTo(i);
          return (
            <li key={i.id}>
              <button type="button" className="rv-m-row" id={`row-${i.id}`} aria-label={rowName(i, word)} onClick={() => onOpen(i)}>
                <span><b>{i.name}</b><small data-unsafe={isUnsafe(i) || undefined}>{g.place === "room" || g.place === "todo" ? "" : `${i.room}, `}{changeOf(i) === "to_do" ? (i.moveIn.rating === null ? "no move-in rating" : `was ${i.moveIn.rating}`) : g.place === "room" ? change.charAt(0).toUpperCase() + change.slice(1) : change}</small></span>
                {word ? <span className="k-said" data-none={word.plain || undefined}>{word.text}</span> : <span className="k-empty" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
  return (
    <>
      <div className="rv-m-top" data-rv-list>
        <h1>{progress.text}</h1>
        {progress.total > 1 && <Meter value={progress.done} of={progress.total} />}
        <Counts items={inspection.items} />
        {ai && !ai.ready && !nothingWalked && !finished && <Notice>{aiOffLine(inspection.items)}</Notice>}
        {finished && <Notice icon="lock">This report is finished. Reopen it to change anything.</Notice>}
      </div>
      {nothingWalked ? roomGroups(todo).map(group) : needsLabelGroups(groups).map(group)}
      {!nothingWalked && todo.length > 0 && <div className="rv-m-fold"><button type="button" className="k-fold" aria-expanded={open.todo} onClick={() => turn("todo")}>{n(countIn(todo), "item")} not walked yet<Icon name="down" /></button></div>}
      {!nothingWalked && open.todo && roomGroups(todo).map(group)}
      {rest.length > 0 && <div className="rv-m-fold"><button type="button" className="k-fold" aria-expanded={open.rest} onClick={() => turn("rest")}>{countIn(rest)} {countIn(rest) === 1 ? "needs" : "need"} no label<Icon name="down" /></button></div>}
      {open.rest && rest.map(group)}
    </>
  );
}
