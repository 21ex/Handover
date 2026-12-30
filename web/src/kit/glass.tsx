import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { LABELS, RATINGS, labelName, type Label, type Rating } from "../../../shared/types.ts";
import { Link } from "../ui.tsx";
import { useMedia } from "./focus.ts";
import { Glyph, type GlyphName } from "./glyphs.tsx";
import { Messages } from "./index.tsx";

/* The parts every screen is made of, and the one layout: a picture on top, and over its foot one pane of glass with a title, one line, what you can do, and the way on.
   Ice blue is chosen, white is the way on, coral is Unsafe. */

const names = (...all: (string | false | undefined)[]) => all.filter(Boolean).join(" ");

/** From 1024 px the whole tool stands beside a menu, as a dashboard. The same width as in dash.css. */
export const useDesk = () => useMedia("screen and (min-width: 1024px)");
/** From 900 px there is room for a panel beside the main part. The same width as in glass.css. */
export const useWide = () => useMedia("screen and (min-width: 900px)");

/** Where the pane of this screen wants the dock, so both are one piece of glass. */
const Foot = createContext<(el: HTMLElement | null) => void>(() => {});

/**
 * A whole screen: the bar on top, the page, and the dock at the bottom edge, or in the Panel when there is one. The window scrolls.
 * `side` is a glass panel on the left, only drawn from 900 px. `title` names the browser tab. `center` puts short content in the middle.
 * `light` is the picture this screen is about. Blurred, it fills the background, and the glass takes its colour.
 * `floor` is for a screen about a 3D floor or room: it keeps at least half of a phone, and on a wide screen the panel stands beside it, never over it.
 */
export function Screen({ title, top, dock, side, sideName, center, light, floor, className, children }: {
  floor?: boolean; title?: string; light?: string; top?: ReactNode; dock?: ReactNode; side?: ReactNode; sideName?: string; center?: boolean; className?: string; children?: ReactNode;
}) {
  const wide = useWide();
  useEffect(() => {
    if (!title) return;
    document.title = title;
    return () => { document.title = "Handover"; };
  }, [title]);
  const beside = wide && side;
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  return (
    <div className={names("g-screen", className)} data-side={beside ? "" : undefined} data-floor={floor ? "" : undefined}>
      <div className="g-bg" aria-hidden>{light && <img key={light} src={light} alt="" />}</div>
      <a className="g-skip" href="#main">Skip to the main part</a>
      {beside && <aside className="g-side g-glass" aria-label={sideName}>{side}</aside>}
      <div className="g-column">
        {top}
        <main id="main" className="g-main" data-center={center || undefined} tabIndex={-1}><Foot value={setFoot}>{children}</Foot></main>
        {dock && foot ? createPortal(dock, foot) : dock}
      </div>
      <Messages />
    </div>
  );
}

/** Where everything but the picture is, on every screen, always at the foot of it. `aside` is one small thing at the end of the title. */
export function Panel({ title, line, aside, className, live, children }: { title: ReactNode; line?: ReactNode; aside?: ReactNode; className?: string; live?: boolean; children?: ReactNode }) {
  const foot = useContext(Foot);
  return (
    <section className={names("g-panel", className)}>
      <header><h1 id="g-title" tabIndex={-1} aria-live={live ? "polite" : undefined}>{title}</h1>{aside}</header>
      {line && <div className="g-line">{line}</div>}
      {children}
      <div ref={foot} className="g-foot" />
    </section>
  );
}

/** One big number, and what it counts. */
export const Figure = ({ n, children }: { n: number; children: ReactNode }) => <p className="g-figure"><b>{n}</b> {children}</p>;

/** How far something is, as one thin line. The words beside it say the same. */
export const Bar = ({ done, total }: { done: number; total: number }) => <i className="g-bar" aria-hidden><i style={{ scale: `${total ? done / total : 0} 1` }} /></i>;

export type Progress = { done: number; total: number; name: string; onOpen?: () => void };

/** A button left and right. Between them a short `title`, with a thin line of `progress` under it. It is a button when it opens a list. */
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
        {progress ? <Along {...progress} title={title} /> : title ? <p className="g-top-title">{title}</p> : <span />}
        <div>{right}</div>
      </header>
    </>
  );
}

function Along({ done, total, name, title, onOpen }: Progress & { title?: string }) {
  const inside = <>{title && <span className="g-top-title" aria-hidden>{title}</span>}<Bar done={done} total={total} /></>;
  return onOpen ? <button type="button" className="g-progress" aria-label={name} onClick={onOpen}>{inside}</button> : <div className="g-progress" role="img" aria-label={name}>{inside}</div>;
}

/** The bottom bar: round buttons and one main button. It stays in view while the page scrolls under it. Goes in `dock` of Screen, or `inside` a card or sheet, where it is only a row. */
export const Dock = ({ inside, children }: { inside?: boolean; children: ReactNode }) => <div className={inside ? "g-dock inside" : "g-dock"}><div>{children}</div></div>;

/** A glass card. `flat` has no blur behind it: use it when it lies on the plain background or repeats, and never put glass on glass on glass. */
export function Glass({ as: Tag = "div", flat, className, children, ...rest }: { as?: "div" | "section" | "article" | "li" | "form"; flat?: boolean; className?: string; children?: ReactNode; id?: string; "aria-label"?: string; "aria-labelledby"?: string }) {
  return <Tag className={names("g-glass g-card", flat && "flat", className)} {...rest}>{children}</Tag>;
}

/** The word under an icon, so nobody has to know what a picture means. */
const WORDS: Partial<Record<GlyphName, string>> = { back: "Back", more: "Menu", camera: "Photo", picture: "Photo", print: "Print", copy: "Copy", filter: "Filter", close: "Close", plus: "Add", info: "Menu", mic: "Talk", pencil: "Note", undo: "Undo", again: "Again", share: "Share", sound: "Listen", stop: "Stop", trash: "Delete" };

/** One icon with its word under it. `on` puts a dot on it: something is set behind it. `name` is what it says to a screen reader, and `word` what everyone sees. */
export function RoundButton({ name, icon, word = WORDS[icon], onPress, to, big, on, pressed, busy, disabled, ref }: {
  name: string; icon: GlyphName; word?: string; onPress?: () => void; to?: string; big?: boolean; on?: boolean; pressed?: boolean; busy?: boolean; disabled?: boolean; ref?: Ref<HTMLButtonElement>;
}) {
  const says = { className: names("g-round g-glass", big && "big"), "aria-label": !word || name.toLowerCase().includes(word.toLowerCase()) ? name : `${word}. ${name}`, title: name, "data-on": on || undefined, "data-back": icon === "back" || undefined };
  const inside = <>{busy ? <i className="g-spin" /> : <Glyph name={icon} />}{word && <span>{word}</span>}</>;
  if (to) return <Link to={to} {...says}>{inside}</Link>;
  return (
    <button ref={ref} type="button" {...says} aria-pressed={pressed} aria-busy={busy || undefined} aria-disabled={busy || disabled || undefined} onClick={() => { if (!busy && !disabled) onPress?.(); }}>
      {inside}
    </button>
  );
}

/** The main action, one per screen. `quiet` is the same button in glass, for a way on that isn't the main thing yet. `icon` is the arrow at the end unless you say otherwise. */
export function GoButton({ children, to, href, onPress, icon = "forward", first, quiet, busy, disabled, submit, about, ref }: {
  children: ReactNode; to?: string; href?: string; onPress?: () => void; icon?: GlyphName | null; first?: GlyphName; quiet?: boolean; busy?: boolean; disabled?: boolean; submit?: boolean; about?: string; ref?: Ref<HTMLButtonElement>;
}) {
  const inside = <>{busy ? <i className="g-spin" /> : first && <Glyph name={first} />}<span>{children}</span>{icon && !busy && <Glyph name={icon} />}</>;
  const says = { className: quiet ? "g-go g-glass" : "g-go main", "aria-describedby": about };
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

/** The rating at the end of a row: a plain number, or an empty ring when there is none. Rating 1 is coral. */
export const RatingDot = ({ rating }: { rating: Rating | null }) => (
  <span className="g-dot" data-rating={rating ?? "none"}><span aria-hidden>{rating}</span><span className="sr-only">{rating === null ? "Not rated" : `${rating} ${RATINGS.find((r) => r.value === rating)!.word}`}</span></span>
);

/**
 * 5 to 1 in one track, each with its word. The chosen one is filled. `before` is the move-in rating, marked with a small line under it.
 * `suggested` is AI's, in an outline, until a person picks.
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
            <b>{r.value}</b><small>{r.word}</small>
          </button>
        );
      })}
      <span id={`${id}b`} hidden>The rating at move-in</span><span id={`${id}a`} hidden>AI suggests this</span>
    </div>
  );
}

/**
 * The three labels. `chosen` is the person's, filled. `suggested` is AI's: an outline with "AI suggests" in its edge, which stays there when a person picks another.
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
