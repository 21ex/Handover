import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { canFinish, summarize } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { Icon, Mark, usePhone } from "../kit/index.tsx";
import { usePath } from "../router.ts";
import { Link } from "../ui.tsx";

export type DeskView = "record" | "walk" | "review" | "fix" | "report";

const STEPS: { view: DeskView; name: string; path: string }[] = [
  { view: "record", name: "1 Record", path: "" },
  { view: "walk", name: "2 Walk", path: "/walk" },
  { view: "review", name: "3 What changed", path: "/review" },
  { view: "report", name: "4 Report", path: "/report" },
  { view: "fix", name: "Fix list", path: "/fix" }, // can be opened at any time, so it has no number and never a tick
];

/** What the header says about each step, worked out from the inspection itself. */
function progressOf(inspection: Inspection) {
  const s = summarize(inspection.items);
  const done: Record<DeskView, boolean> = {
    record: s.total > 0,
    walk: s.total > 0 && s.entered === s.total,
    review: s.total > 0 && canFinish(inspection).ok,
    report: Boolean(inspection.finishedAt),
    fix: false,
  };
  return { done, left: s.toDecide - s.decided };
}

/** The links to the steps, for the header and for the menu on a phone. The one you are on has aria-current. */
function Steps({ inspection, current }: { inspection: Inspection; current?: DeskView }) {
  const { done, left } = progressOf(inspection);
  return (
    <ol>
      {STEPS.map(({ view, name, path }) => (
        <li key={view} className={view === "fix" ? "k-apart" : undefined}>
          <Link to={`/i/${inspection.id}${path}`} aria-current={view === current ? "page" : undefined}>
            <span>{name}</span>
            {done[view] ? <><Icon name="check" /><span className="sr-only">done</span></> : view === "review" && left > 0 && <span data-left>{left} left</span>}
          </Link>
        </li>
      ))}
    </ol>
  );
}

const Unit = ({ inspection: { unit, building } }: { inspection: Inspection }) => (
  <p className="k-unit k-cut" title={building ? `${unit}, ${building}` : unit}><b>{unit}</b>{building && <> {building}</>}</p>
);

/**
 * The top of every screen. On a desk: which apartment, the steps with a tick on the finished ones, and how many changes are left.
 * On a phone: one bar with the apartment and a button that lists the steps, or `bar` in its place, such as a way back to a list.
 */
export function Header({ inspection, current, bar }: { inspection: Inspection | null; current?: DeskView; bar?: ReactNode }) {
  const accuracy = usePath()[0] === "accuracy";
  const phone = usePhone();
  const skip = <a className="k-skip" href="#main">Skip to the main part</a>;
  if (phone) return (
    <header className="k-bar">
      {skip}
      {bar ?? (accuracy ? <Link to="/" className="k-back"><Icon name="back" />Inspections</Link> : (
        <>
          <Link to="/" className="k-brand" aria-label="Handover, all inspections"><Mark />{!inspection && "Handover"}</Link>
          {inspection ? <><Unit inspection={inspection} /><StepMenu inspection={inspection} current={current} /></> : <Link to="/accuracy" className="k-link k-tall">How well the AI does</Link>}
        </>
      ))}
    </header>
  );
  return (
    <header className="k-head">
      {skip}
      <div className="k-where">
        <Link to="/" className="k-brand" aria-label="Handover, all inspections"><Mark /><span>Handover</span></Link>
        {inspection && <Unit inspection={inspection} />}
      </div>
      {inspection ? <nav className="k-steps" aria-label="Steps of this inspection"><Steps inspection={inspection} current={current} /></nav> : <span />}
      <div className="k-side"><Link to="/accuracy" aria-current={accuracy ? "page" : undefined}>How well the AI does</Link></div>
    </header>
  );
}

/** The steps on a phone, behind the name of the one you are on. Escape, a press beside it or moving on with Tab closes it. */
function StepMenu({ inspection, current }: { inspection: Inspection; current?: DeskView }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    addEventListener("pointerdown", outside);
    addEventListener("focusin", outside);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("pointerdown", outside);
      removeEventListener("focusin", outside);
      removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="k-stepper" ref={box}>
      <button ref={button} type="button" className="btn small" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {STEPS.find((s) => s.view === current)?.name ?? "Steps"}<Icon name="down" />
      </button>
      {open && <nav id={id} className="k-menu" aria-label="Steps of this inspection" onClick={() => setOpen(false)}><Steps inspection={inspection} current={current} /></nav>}
    </div>
  );
}
