import type { AnchorHTMLAttributes, ReactNode } from "react";
import { LABELS, RATINGS, type Label, type Rating } from "../../shared/types.ts";
import { go } from "./router.ts";

export function Link({ to, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      href={to}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(to);
      }}
      {...rest}
    />
  );
}

export const ratingWord = (r: Rating | null) => RATINGS.find((x) => x.value === r)?.word ?? "Not rated";

export function RatingBadge({ rating }: { rating: Rating | null }) {
  if (rating === null) return <span className="tag outline">Not rated</span>;
  return <span className={rating === 1 ? "tag unsafe" : "tag"}>{rating} {ratingWord(rating)}</span>;
}

export function LabelBadge({ label }: { label: Label }) {
  return <span className="tag">{LABELS.find((l) => l.value === label)!.name}</span>;
}

export function Busy({ children }: { children: ReactNode }) {
  return <span role="status" style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><span className="spinner" aria-hidden />{children}</span>;
}

/** Shows a note with the AI's quoted words marked. */
export function Quoted({ text, quotes }: { text: string; quotes: string[] }) {
  const hit = quotes.map((q) => ({ q, at: text.toLowerCase().indexOf(q.toLowerCase()) })).filter((x) => x.q && x.at >= 0).sort((a, b) => a.at - b.at)[0];
  if (!hit) return <>{text}</>;
  return <>{text.slice(0, hit.at)}<mark>{text.slice(hit.at, hit.at + hit.q.length)}</mark>{text.slice(hit.at + hit.q.length)}</>;
}
