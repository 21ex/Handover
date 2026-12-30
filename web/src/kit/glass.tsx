import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { LABELS, RATINGS, labelName, type Label, type Rating } from "../../../shared/types.ts";
import { Link } from "../ui.tsx";
import { useMedia } from "./focus.ts";
import { Glyph, type GlyphName } from "./glyphs.tsx";
import { Messages } from "./index.tsx";

/* The glass parts every screen is made of. Gold means go, or chosen by a person. Red is Unsafe and nothing else. */

const names = (...all: (string | false | undefined)[]) => all.filter(Boolean).join(" ");

/** From 900 px there is room for a panel beside the main part. The same width as in glass.css. */
export const useWide = () => useMedia("screen and (min-width: 900px)");

export type Tone = "night" | "unsafe" | "glow";

/**
 * A whole screen: the background, the bar on top, the page, and the dock at the bottom edge. The window scrolls.
 * `side` is a glass panel on the left, only drawn from 900 px. `title` names the browser tab. `center` puts short content in the middle.
 */
export function Screen({ tone = "night", title, top, dock, side, sideName, center, className, children }: {
  tone?: Tone; title?: string; top?: ReactNode; dock?: ReactNode; side?: ReactNode; sideName?: string; center?: boolean; className?: string; children?: ReactNode;
}) {
  const wide = useWide();
  useEffect(() => {
    if (!title) return;
    document.title = title;
    return () => { document.title = "Handover"; };
  }, [title]);
  const beside = wide && side;
  return (
    <div className={names("g-screen", className)} data-tone={tone} data-side={beside ? "" : undefined}>
      <div className="g-bg" aria-hidden />
      <a className="g-skip" href="#main">Skip to the main part</a>
      {beside && <aside className="g-side g-glass" aria-label={sideName}>{side}</aside>}
      <div className="g-column">
        {top}
        <main id="main" className="g-main" data-center={center || undefined} tabIndex={-1}>{children}</main>
        {dock}
      </div>
      <Messages />
    </div>
  );
}

export type Progress = { done: number; total: number; name: string; onOpen?: () => void };
const MOST_DASHES = 20;

/** Round glass buttons left and right. Between them a short `title` or the `progress` dashes, which are a button when they open a list. */
export function TopBar({ left, right, title, progress }: { left?: ReactNode; right?: ReactNode; title?: string; progress?: Progress }) {
  const edge = useRef<HTMLSpanElement>(null);
  const [under, setUnder] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setUnder(!e!.isIntersecting));
    seen.observe(edge.current!);
    return () => seen.disconnect();
  }, []);
  return (
    <>
      <span ref={edge} className="g-edge" aria-hidden />
      <header className="g-top" data-under={under || undefined}>
        <div>{left}</div>
        {progress ? <Dashes {...progress} /> : title ? <p className="g-top-title">{title}</p> : <span />}
        <div>{right}</div>
      </header>
    </>
  );
}

function Dashes({ done, total, name, onOpen }: Progress) {
  const count = Math.min(total, MOST_DASHES);
  const lit = done >= total ? count : Math.min(count - 1, Math.ceil((done / Math.max(1, total)) * count));
  const dashes = <span className="g-dashes" aria-hidden>{Array.from({ length: count }, (_, n) => <i key={n} data-done={n < lit || undefined} />)}</span>;
  return onOpen ? <button type="button" className="g-progress" aria-label={name} onClick={onOpen}>{dashes}</button> : <div className="g-progress" role="img" aria-label={name}>{dashes}</div>;
}

/** The bottom bar: round buttons and one main button. It stays in view while the page scrolls under it. Goes in `dock` of Screen, or `inside` a card or sheet, where it is only a row. */
export function Dock({ inside, children }: { inside?: boolean; children: ReactNode }) {
  const end = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!end.current) return;
    const seen = new IntersectionObserver(([e]) => setOver(!e!.isIntersecting), { rootMargin: "0px 0px 2px" });
    seen.observe(end.current);
    return () => seen.disconnect();
  }, []);
  if (inside) return <div className="g-dock inside"><div>{children}</div></div>;
  return <><div className="g-dock" data-over={over || undefined}><div>{children}</div></div><span ref={end} className="g-end" aria-hidden /></>;
}

/** A glass card. `flat` has no blur behind it: use it when it lies on the plain background or repeats, and never put glass on glass on glass. */
export function Glass({ as: Tag = "div", flat, className, children, ...rest }: { as?: "div" | "section" | "article" | "li" | "form"; flat?: boolean; className?: string; children?: ReactNode; id?: string; "aria-label"?: string; "aria-labelledby"?: string }) {
  return <Tag className={names("g-glass g-card", flat && "flat", className)} {...rest}>{children}</Tag>;
}

/** Round, glass, one icon. `name` is what it says to a screen reader. 48 px, or 60 with `big` for the dock. */
export function RoundButton({ name, icon, onPress, to, big, pressed, busy, disabled, ref }: {
  name: string; icon: GlyphName; onPress?: () => void; to?: string; big?: boolean; pressed?: boolean; busy?: boolean; disabled?: boolean; ref?: Ref<HTMLButtonElement>;
}) {
  const says = { className: names("g-round g-glass", big && "big"), "aria-label": name, title: name };
  if (to) return <Link to={to} {...says}><Glyph name={icon} /></Link>;
  return (
    <button ref={ref} type="button" {...says} aria-pressed={pressed} aria-busy={busy || undefined} aria-disabled={busy || disabled || undefined} onClick={() => { if (!busy && !disabled) onPress?.(); }}>
      {busy ? <i className="g-spin" /> : <Glyph name={icon} />}
    </button>
  );
}

/** The main action, one per screen. `quiet` is the same button in glass, for a way on that isn't the main thing yet. `icon` is the arrow at the end unless you say otherwise. */
export function GoldButton({ children, to, href, onPress, icon = "forward", first, quiet, busy, disabled, submit, about, ref }: {
  children: ReactNode; to?: string; href?: string; onPress?: () => void; icon?: GlyphName | null; first?: GlyphName; quiet?: boolean; busy?: boolean; disabled?: boolean; submit?: boolean; about?: string; ref?: Ref<HTMLButtonElement>;
}) {
  const inside = <>{busy ? <i className="g-spin" /> : first && <Glyph name={first} />}<span>{children}</span>{icon && !busy && <Glyph name={icon} />}</>;
  const says = { className: quiet ? "g-go g-glass" : "g-go gold", "aria-describedby": about };
  if (to) return <Link to={to} {...says}>{inside}</Link>;
  if (href) return <a href={href} download {...says}>{inside}</a>;
  return <button ref={ref} type={submit ? "submit" : "button"} {...says} aria-busy={busy || undefined} aria-disabled={busy || disabled || undefined} onClick={(e) => { if (busy || disabled) e.preventDefault(); else onPress?.(); }}>{inside}</button>;
}

/** Rating 1, wherever it appears. Red, an octagon and the word, so it never rests on colour. */
export const UnsafeTag = ({ children = "Unsafe" }: { children?: ReactNode }) => <span className="g-unsafe"><Glyph name="unsafe" />{children}</span>;

/** AI's word: "AI suggests damage", in plain words, with no picture. With `onPress` it opens the reason. `children` replaces the words. */
export function AiTag({ label, children, onPress }: { label?: Label | null; children?: ReactNode; onPress?: () => void }) {
  const inside = <span>{children ?? (label ? `AI suggests ${labelName(label).toLowerCase()}` : "AI isn’t sure")}</span>;
  return onPress ? <button type="button" className="g-ai" aria-haspopup="dialog" onClick={onPress}>{inside}</button> : <p className="g-ai">{inside}</p>;
}

/** The name of the open item, AI's word at its side (or under it when the name is long), and what was written as `children`. `onWhy` makes AI's word a button. */
export function ItemHead({ name, suggested, ai, onWhy, children }: { name: string; suggested?: Label | null; ai?: ReactNode; onWhy?: () => void; children?: ReactNode }) {
  return (
    <div className="g-head">
      <div><h1>{name}</h1>{(suggested || ai) && <AiTag label={suggested} onPress={onWhy}>{ai}</AiTag>}</div>
      {children && <div className="g-note">{children}</div>}
    </div>
  );
}

/** The small round number at the end of a row: a filled one is rated, an empty ring is not. Rating 1 is red. */
export const RatingDot = ({ rating }: { rating: Rating | null }) => (
  <span className="g-dot" data-rating={rating ?? "none"}><span aria-hidden>{rating}</span><span className="sr-only">{rating === null ? "Not rated" : `${rating} ${RATINGS.find((r) => r.value === rating)!.word}`}</span></span>
);

/**
 * 5 to 1 in one glass bar. The chosen one is gold with its word. `before` is the move-in rating, marked with a small line under it.
 * `suggested` is AI's, in a gold outline, until a person picks.
 */
export function RatingBar({ value, onPick, before = null, suggested = null, name = "Rating", disabled }: {
  value: Rating | null; onPick: (rating: Rating) => void; before?: Rating | null; suggested?: Rating | null; name?: string; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="g-rates g-glass" role="group" aria-label={name}>
      {RATINGS.map((r) => {
        const ai = value === null && suggested === r.value;
        return (
          <button
            key={r.value} type="button" aria-label={`${r.value} ${r.word}`} aria-pressed={value === r.value} data-ai={ai || undefined} data-before={before === r.value || undefined}
            aria-describedby={names(before === r.value && `${id}b`, ai && `${id}a`) || undefined} aria-disabled={disabled || undefined} onClick={() => { if (!disabled) onPick(r.value); }}
          >
            <b>{r.value}</b>{(value === r.value || ai) && <small>{r.word}</small>}
          </button>
        );
      })}
      <span id={`${id}b`} hidden>The rating at move-in</span><span id={`${id}a`} hidden>AI suggests this</span>
    </div>
  );
}

/**
 * The three labels. `chosen` is the person's, filled gold. `suggested` is AI's: an outline with "AI suggests" in its edge, which stays there when a person picks another.
 * `saving` shows on the tile that was pressed, and none of them move.
 */
export function ChoiceTiles({ chosen, suggested = null, decided = chosen !== null, saving = null, disabled, onPick }: {
  chosen: Label | null; suggested?: Label | null; decided?: boolean; saving?: Label | null; disabled?: boolean; onPick: (label: Label) => void;
}) {
  const id = useId();
  const still = disabled || saving !== null;
  return (
    <div className="g-tiles" role="group" aria-label="Label">
      {LABELS.map((l) => {
        const ai = suggested === l.value;
        return (
          <button
            key={l.value} type="button" className="g-tile g-glass" aria-label={l.name} aria-pressed={chosen === l.value} data-ai={(ai && !decided) || undefined} data-said={ai || undefined}
            aria-busy={saving === l.value || undefined} aria-disabled={still || undefined} aria-describedby={`${ai ? `${id}ai ` : ""}${id}${l.value}`} onClick={() => { if (!still) onPick(l.value); }}
          >
            {ai && chosen !== l.value && <i className="g-says" aria-hidden>AI suggests</i>}
            {saving === l.value && <i className="g-spin" />}
            <span>{l.name}</span>
            <span id={id + l.value} hidden>{l.meaning}</span>
          </button>
        );
      })}
      <span id={`${id}ai`} hidden>AI suggests this</span>
    </div>
  );
}

/** While something opens. It says nothing for the first moment, so a fast answer never flashes words. */
export const WaitScreen = ({ children = "Opening" }: { children?: string }) => (
  <Screen center top={<TopBar left={<RoundButton name="All apartments" icon="back" to="/" />} />}><p className="g-wait" role="status"><i className="g-spin" />{children}</p></Screen>
);
