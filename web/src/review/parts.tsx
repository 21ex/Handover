import { Fragment, useEffect, useState, type ReactNode } from "react";

/** Keeps "move-in", "move-out" and "10 cm" on one line. AI's own sentences also get the apostrophes the rest of the page has. */
export function Plain({ ai, children }: { ai?: boolean; children: string }) {
  const text = ai ? children.replace(/(\p{L})'(\p{L})/gu, "$1’$2") : children;
  return <>{text.split(/(move-(?:in|out)|\d+(?:[.,]\d+)? ?(?:cm|mm|m|in|ft|%)(?![\p{L}\d]))/giu).map((part, n) => (n % 2 ? <span className="k-keep" key={n}>{part}</span> : <Fragment key={n}>{part}</Fragment>))}</>;
}

/** Facts in one line, separated by a middot. A line only breaks between two facts, unless one is long. */
export function Facts({ of }: { of: (string | false)[] }) {
  return <>{of.filter((f): f is string => Boolean(f)).map((f, n) => <Fragment key={n}>{n > 0 && "\u00a0· "}<span className={f.length < 40 ? "k-keep" : undefined}><Plain>{f}</Plain></span></Fragment>)}</>;
}

/** A text the size of the space it has, with a way to the rest when it doesn't fit. */
export function useOverflows(): [(el: HTMLElement | null) => void, boolean] {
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

export const Small = ({ children }: { children: ReactNode }) => <p className="rv-sure">{children}</p>;
