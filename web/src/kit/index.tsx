import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import type { Rating } from "../../../shared/types.ts";
import { ratingWord } from "../ui.tsx";

/* The parts every screen shares. They may gain optional props, but never lose or rename one. */

/** Rating 1, wherever it appears: an octagon and the words, so it never rests on colour. Grows with the text around it. */
export function UnsafeBadge() {
  return (
    <span className="k-unsafe">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5.3 1.5h5.4l3.8 3.8v5.4l-3.8 3.8H5.3l-3.8-3.8V5.3zM8 4.8v3.6M8 11.1v.1" /></svg>
      1 {ratingWord(1)}
    </span>
  );
}

/** A rating in words: "5 Excellent", "Not rated", or the unsafe badge. */
export function RatingText({ rating, big }: { rating: Rating | null; big?: boolean }) {
  return (
    <span className="k-rating" data-big={big || undefined} data-none={rating === null || undefined}>
      {rating === 1 ? <UnsafeBadge /> : rating === null ? ratingWord(null) : `${rating} ${ratingWord(rating)}`}
    </span>
  );
}

/** An empty ring, or a ticked disc once a person has settled it. Screen readers skip it, so say it in words too. */
export function StateMark({ done }: { done: boolean }) {
  return (
    <span className="k-state" data-done={done || undefined} aria-hidden>
      {done && <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m4 8.5 2.8 2.7L12 5.5" /></svg>}
    </span>
  );
}

/** Pick one of a few views. The chosen one says so with aria-pressed. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; name: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="k-seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.name}</button>)}
    </div>
  );
}

/** One large number over its words, read as "5 got worse". */
export function Figure({ value, name }: { value: number | string; name: ReactNode }) {
  return <p className="k-figure"><b>{value}</b> <span>{name}</span></p>;
}

/**
 * Who a word comes from. AI's word is light, a person's is dark, and where nobody has decided there is a blank line,
 * which reads out as the words inside. `struck` is AI's word after a person chose another. Takes the size of the text around it.
 */
export function Word({ by, struck, children }: { by: "ai" | "person" | "nobody"; struck?: boolean; children: string }) {
  if (by === "nobody") return <span className="k-word" data-by={by}><span className="sr-only">{children}</span></span>;
  const Tag = struck ? "s" : "span";
  return <Tag className="k-word" data-by={by}>{children}</Tag>;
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
