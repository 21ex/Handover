import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { plural } from "../../../shared/compare.ts";
import { RATINGS, type Rating } from "../../../shared/types.ts";
import { useSaveState } from "../store.ts";
import { Link } from "../ui.tsx";
import { Back } from "./icons.tsx";
import { paths } from "./where.ts";

/** The frame every phone screen shares: where you are, whether it is saved, and the main button within thumb reach. */
export function Screen({ id, back, title, under, right, bar, children }: {
  id: string;
  back: { label: string; to: string };
  title: string;
  under?: ReactNode;
  right?: ReactNode;
  bar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="walk">
      <header className="w-head">
        <Link to={back.to} className="w-back" aria-label={back.label}><Back /></Link>
        <div className="w-title"><strong>{title}</strong>{under}</div>
        {right}
      </header>
      <SaveStatus id={id} />
      <main className="w-main">{children}</main>
      {bar && <nav className="w-bar" aria-label="Move on">{bar}</nav>}
    </div>
  );
}

export function SaveStatus({ id }: { id: string }) {
  const s = useSaveState();
  const refused = s.refused.filter((c) => c.inspectionId === id).length;
  // Writing to the phone takes a few thousandths of a second. Only mention it if it takes longer.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!s.saving) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 200);
    return () => clearTimeout(t);
  }, [s.saving]);

  const words = slow ? "Saving"
    : !s.durable && s.waiting ? "This phone won’t keep changes. Leave this page open until it says sent."
    // Without the app kept on the phone (plain http pages can't), a reload needs signal.
    : !s.signal ? `No signal. Keep going${navigator.serviceWorker?.controller ? "" : " and leave this page open"}.${s.waiting ? ` ${s.waiting} saved on this phone.` : ""}`
    : s.waiting ? `Saved on this phone, ${s.waiting} to send`
    : refused ? "Everything else is saved and sent"
    : "Saved and sent";
  return (
    <>
      <p className="w-status" role="status">{words}</p>
      {refused > 0 && <Link to={paths.refused(id)} className="w-refused-link">{refused} {plural(refused, "change")} not accepted. See why</Link>}
    </>
  );
}

export function RatingButtons({ value, suggested = null, onPick, label, small }: { value: Rating | null; suggested?: Rating | null; onPick: (r: Rating) => void; label: string; small?: boolean }) {
  return (
    <div className={small ? "w-rates small-rates" : "w-rates"} role="group" aria-label={label}>
      {RATINGS.map((r) => (
        <button key={r.value} type="button" aria-pressed={value === r.value} data-suggested={(value === null && suggested === r.value) || undefined} className={r.value === 1 ? "w-rate bad" : "w-rate"} onClick={() => onPick(r.value)}>
          <b>{r.value}</b><span>{r.word}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * A text box that saves on every letter. While someone is typing, the box is theirs:
 * an answer from the server never changes the words or moves the cursor.
 */
export function TextBox({ id, label, value, onChange, placeholder, rows = 1, autoFocus, maxLength = 2000 }: {
  id: string; label: ReactNode; value: string; onChange: (text: string) => void; placeholder?: string; rows?: number; autoFocus?: boolean; maxLength?: number;
}) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);
  return (
    <div className="w-field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id} ref={box} className="field" rows={rows} value={text} placeholder={placeholder} autoFocus={autoFocus} maxLength={maxLength} enterKeyHint="done"
        onFocus={() => (typing.current = true)}
        onBlur={() => (typing.current = false)}
        onChange={(e) => { setText(e.target.value); onChange(e.target.value); }}
        // Notes are one line most of the time, so Enter puts the keyboard away. Shift and Enter starts a new line.
        onKeyDown={(e) => { if (rows === 1 && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }}
      />
    </div>
  );
}

/** A full-screen window. Escape and the browser's own rules for focus come with it. */
export function Sheet({ label, className = "", onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={ref} className={`w-sheet ${className}`} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }}>{children}</dialog>;
}
