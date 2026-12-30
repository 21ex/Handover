import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { LABELS, type Label, type Rating } from "../../../shared/types.ts";
import { Link, ratingWord } from "../ui.tsx";
import { useModal } from "./focus.ts";
import { Icon, type IconName } from "./icons.tsx";

export { useBackCloses, useMedia, useModal, usePhone } from "./focus.ts";
export { Icon, Mark, type IconName } from "./icons.tsx";
export { Glyph, type GlyphName } from "./glyphs.tsx";
export { AiTag, ChoiceTiles, Dock, Glass, GoldButton, RatingBar, RatingDot, RoundButton, Screen, TopBar, UnsafeTag, useWide, WaitScreen, type Progress, type Tone } from "./glass.tsx";
export { MenuSheet, Sheet, SheetRow, type MenuPlace } from "./sheet.tsx";
export { PhotoPair } from "./photos.tsx";

/* The parts every screen shares. They may gain optional props, but never lose or rename one. */

/** Rating 1, wherever it appears: an octagon and the words, so it never rests on colour. `children` replaces the words. */
export function UnsafeBadge({ big, children }: { big?: boolean; children?: ReactNode }) {
  return <span className={big ? "k-unsafe big" : "k-unsafe"}><Icon name="unsafe" />{children ?? <>1 {ratingWord(1)}</>}</span>;
}

/** A rating in words. `big` is the 20 px one on an open item. Without it, it takes the size of the words around it and 1 shows as the badge. */
export function RatingText({ rating, big }: { rating: Rating | null; big?: boolean }) {
  if (rating === 1 && !big) return <UnsafeBadge />;
  return (
    <span className="k-rating" data-inline={!big || undefined} data-unsafe={rating === 1 || undefined} data-none={rating === null || undefined}>
      {rating === null ? ratingWord(null) : <><span className="k-num">{rating}</span> {ratingWord(rating)}</>}
    </span>
  );
}

/** An empty ring, a ring with a bar once it is started (`part`), or a ticked disc. Screen readers skip it, so say it in words too. */
export function StateMark({ done, part }: { done: boolean; part?: boolean }) {
  return (
    <span className="k-state" data-state={done ? "done" : part ? "part" : "todo"} aria-hidden>
      {done ? <Icon name="check" /> : part && <Icon name="half" />}
    </span>
  );
}

/** Pick one of a few views. The chosen one says so with aria-pressed. `small` is for a desk toolbar. */
export function Segmented<T extends string>({ label, value, options, onChange, small }: { label: string; value: T; options: readonly { value: T; name: string }[]; onChange: (value: T) => void; small?: boolean }) {
  return (
    <div className={small ? "k-seg small" : "k-seg"} role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.name}</button>)}
    </div>
  );
}

/** One group of figures, one group per screen. Holds Figure and nothing else. */
export const Figures = ({ children, className }: { children: ReactNode; className?: string }) => <dl className={className ? `k-figures ${className}` : "k-figures"}>{children}</dl>;

/** One large number over its words: "5 got worse". `more` is a second line. Goes inside Figures. */
export function Figure({ value, name, more }: { value: number | string; name: ReactNode; more?: ReactNode }) {
  return (
    <div className="k-figure">
      <dt><span className="k-line">{name}</span>{more && <> <span className="k-line">{more}</span></>}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** How far along something is. Say the numbers in words beside it: screen readers skip the bar. */
export const Meter = ({ value, of }: { value: number; of: number }) => (
  <div className="k-meter" aria-hidden><span style={{ transform: `scaleX(${of ? Math.min(1, value / of) : 0})` }} /></div>
);

/**
 * Who a word comes from. AI's word is light, a person's is dark, and where nobody has decided there is a blank line,
 * which reads out as the words inside. `struck` is AI's word after a person chose another. Takes the size of the text around it.
 */
export function Word({ by, struck, children }: { by: "ai" | "person" | "nobody"; struck?: boolean; children: string }) {
  if (by === "nobody") return <span className="k-word" data-by={by}><span className="sr-only">{children}</span></span>;
  const Tag = struck ? "s" : "span";
  return <Tag className="k-word" data-by={by}>{children}</Tag>;
}

/**
 * The one place on an item that says who chose what. AI's word is light on a dashed line, a person's is dark on a solid one,
 * and with nobody's word the line is empty. `was` is AI's word after a person chose another. The children are the lines under it.
 */
export function LabelSpot({ state, word, was, children }: { state: "suggested" | "blank" | "chosen" | "none"; word?: string; was?: string; children?: ReactNode }) {
  return (
    <div className="k-spot" data-state={state}>
      <p className="k-spot-name">Label</p>
      <p className="k-spot-word">
        {state === "chosen" && was && <del>{was}</del>}
        {word && (state === "suggested" ? <span data-ai>{word}</span> : word)}
      </p>
      {children}
    </div>
  );
}

/** A line under the label spot: "Suggested by AI. Not decided yet." */
export const SpotLine = ({ children }: { children: ReactNode }) => <p className="k-spot-who">{children}</p>;

/** "Read twice. Both said Damage." with an arrow. Shows or hides what `controls` names. */
export const Fold = ({ open, onToggle, controls, children }: { open: boolean; onToggle: () => void; controls?: string; children: ReactNode }) => (
  <button type="button" className="k-fold" aria-expanded={open} aria-controls={open ? controls : undefined} onClick={onToggle}>{children}<Icon name="down" /></button>
);

/**
 * The way on, in two lines. "next" is the one filled button of a screen, "agree" and "again" have a heavy edge, "other" a plain one,
 * and "wait" is only words in the same place. It is named by its first line, and the second is read out as its description.
 */
export function Go({ kind, name, about, icon, to, onPress, busy, ref }: {
  kind: "agree" | "other" | "again" | "next" | "wait"; name: string; about?: ReactNode; icon?: IconName; to?: string; onPress?: () => void; busy?: boolean; ref?: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  const inside = <><b>{name}</b>{about && <span id={id}>{about}</span>}{icon && <Icon name={icon} />}</>;
  const says = { className: "k-go", "data-kind": kind, "aria-label": name, "aria-describedby": about ? id : undefined };
  if (kind === "wait") return <p className="k-go" data-kind={kind}>{inside}</p>;
  if (to) return <Link to={to} {...says}>{inside}</Link>;
  return <button ref={ref} type="button" {...says} aria-disabled={busy || undefined} onClick={() => { if (!busy) onPress?.(); }}>{inside}</button>;
}

/**
 * The decision row: the three labels and the way on, four boxes that never move. `chosen` is the person's label, `suggested` is AI's.
 * With `decided` and nothing chosen, the person said there is nothing new. `go` is the fourth box, a Go.
 */
export function DecisionRow({ chosen, suggested, decided, onPick, go, busy }: {
  chosen: Label | null; suggested: Label | null; decided: boolean; onPick: (label: Label) => void; go: ReactNode; busy?: boolean;
}) {
  const id = useId();
  return (
    <div className="k-decide" data-decided={decided || undefined}>
      {LABELS.map((l) => (
        <button
          key={l.value} type="button" className="k-pick" aria-label={l.name} aria-pressed={chosen === l.value} data-suggested={suggested === l.value || undefined}
          aria-describedby={`${suggested === l.value ? `${id}ai ` : ""}${id}${l.value}`} aria-disabled={busy || undefined} onClick={() => { if (!busy) onPick(l.value); }}
        >
          <b>{l.name}</b><span id={id + l.value}>{l.meaning}</span>
          {suggested === l.value && <em id={`${id}ai`}>Suggested</em>}
          {chosen === l.value && <Icon name="check" />}
        </button>
      ))}
      {go}
    </div>
  );
}

/** A field with its name above it and, if something is wrong, a sentence under it. Spread what the function gets onto the field. */
export function Ask({ label, problem, children }: {
  label: ReactNode; problem?: string; children: (field: { id: string; className: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="k-ask">
      <label htmlFor={id}>{label}</label>
      {children({ id, className: "field", "aria-invalid": problem ? true : undefined, "aria-describedby": problem ? `${id}p` : undefined })}
      {problem && <p className="k-problem" id={`${id}p`}><Icon name="info" />{problem}</p>}
    </div>
  );
}

/** A native select with the shared arrow. */
export const Select = ({ className = "field", ...rest }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <div className="k-select"><select className={className} {...rest} /><Icon name="chevron-down" /></div>
);

/** Something true about the whole page, said where it matters. It stays. `action` is one link or button at the end. */
export const Notice = ({ icon = "info", action, children }: { icon?: IconName; action?: ReactNode; children: ReactNode }) => (
  <div className="k-notice"><Icon name={icon} /><span>{children}</span>{action}</div>
);

/** Nothing here yet, and what to do about it. */
export const Blank = ({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) => (
  <div className="k-blank"><h1>{title}</h1>{children && <p>{children}</p>}{action}</div>
);

/**
 * A question or a short text over the page, or a `sheet` from the bottom edge of a phone. It opens by being drawn, and calls
 * onClose after Escape, a press beside it, or anything that closes it. `actions` are the buttons.
 */
export function Dialog({ title, actions, sheet, onClose, children }: { title: string; actions?: ReactNode; sheet?: boolean; onClose: () => void; children?: ReactNode }) {
  const dialog = useModal();
  const id = useId();
  return (
    <dialog ref={dialog} className={sheet ? "k-sheet" : "k-dialog"} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === dialog.current && beside(e, dialog.current)) dialog.current.close(); }}>
      <h2 id={id}>{title}</h2>
      {children}
      {actions && <div className={sheet ? "k-sheet-list" : "k-dialog-do"}>{actions}</div>}
    </dialog>
  );
}
/** A press on the dimmed page, and not on the edge of the dialog itself. */
export const beside = (e: { clientX: number; clientY: number }, box: Element) => {
  const r = box.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
};

/** The grey frame of a whole screen: the header on top, a list if there is one, and the board. */
export const Frame = ({ head, list, className, children }: { head: ReactNode; list?: ReactNode; className?: string; children: ReactNode }) => (
  <div className={className ? `k-frame ${className}` : "k-frame"} data-list={list ? undefined : "none"}>{head}{list}{children}</div>
);

/** The list beside the board. Its rows are buttons with the class k-row, and the open one has aria-current. */
export const SideList = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) => (
  <aside className={className ? `k-list ${className}` : "k-list"} aria-label={label}>{children}</aside>
);

/** The white sheet the work happens on, and the main part of the page. It has no padding of its own: `k-plain` gives it the usual. */
export const Board = ({ className, children }: { className?: string; children: ReactNode }) => (
  <main id="main" className={className ? `k-board ${className}` : "k-board"} tabIndex={-1}>{children}</main>
);

/**
 * The part of a list or a board that scrolls, and a line under it that says how many `rows` (a selector) are still below.
 * Pressing it shows the next screenful. When `at` changes, the row with aria-current comes into view, and nothing else moves.
 */
export function Scroll({ rows = ".k-row", at, label, className, children }: { rows?: string; at?: string; label?: string; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const count = useCallback(() => {
    const el = box.current!;
    const end = el.getBoundingClientRect().bottom;
    const inside = el.scrollHeight > el.clientHeight + 2; // on a phone the window scrolls, so nothing is ever below
    setBelow(inside ? [...el.querySelectorAll(rows)].filter((r) => r.getBoundingClientRect().bottom > end + 2).length : 0);
    setScrolled(el.scrollTop > 4);
  }, [rows]);
  useLayoutEffect(count); // after every change to what is inside
  useEffect(() => {
    const resized = new ResizeObserver(count);
    resized.observe(box.current!);
    void document.fonts.ready.then(() => box.current && count());
    return () => resized.disconnect();
  }, [count]);
  useEffect(() => {
    const el = box.current!;
    const row = el.querySelector("[aria-current]")?.getBoundingClientRect();
    if (!row || el.scrollHeight <= el.clientHeight + 2) return;
    // By hand, because scrollIntoView would move the window too. A little room above and below shows there is more.
    const { top, bottom } = el.getBoundingClientRect();
    if (row.top < top + 44) el.scrollTop -= top + 44 - row.top;
    else if (row.bottom > bottom - 44) el.scrollTop += row.bottom - bottom + 44;
  }, [at]);
  return (
    <>
      <div ref={box} className={className ? `k-scroll ${className}` : "k-scroll"} role={label ? "region" : undefined} aria-label={label} data-scrolled={scrolled || undefined} onScroll={count}>{children}</div>
      {below > 0 && <button type="button" className="k-more" onClick={() => box.current!.scrollBy({ top: box.current!.clientHeight * 0.8, behavior: "smooth" })}><span>{below} more below</span><Icon name="chevron-down" /></button>}
    </>
  );
}

/* The one place a page says something in passing. Every desk page has it, through DeskPage. */
const SHOWN_FOR = 5000;
let message = { text: "", show: false, turn: 0 };
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const say = (text: string, show: boolean) => {
  clearTimeout(timer);
  message = { text, show, turn: message.turn + 1 };
  if (text) timer = setTimeout(() => say("", false), SHOWN_FOR);
  listeners.forEach((fn) => fn());
};

/** Says something once. Screen readers always hear it. With `show`, it is also on screen for five seconds. */
export const tell = (text: string, { show = false }: { show?: boolean } = {}) => say(text, show);

/** Belongs to DeskPage. It is always on the page, because a region that arrives with its words in it isn't read out. */
export function Messages() {
  const { text, show, turn } = useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => message);
  useEffect(() => () => { if (message.text) say("", false); }, []);
  // A new turn makes a new element, so the same words are shown and read out again.
  return <p className="k-tell" role="status" data-show={show || undefined}>{text && <span key={turn}>{text}</span>}</p>;
}
