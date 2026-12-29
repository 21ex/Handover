import type { Inspection } from "../../../shared/types.ts";
import { Link } from "../ui.tsx";
import "./desk.css";

export type DeskView = "record" | "walk" | "review" | "fix" | "report";

const VIEWS: { view: DeskView; name: string; path: string }[] = [
  { view: "record", name: "Record", path: "" },
  { view: "walk", name: "Walk", path: "/walk" },
  { view: "review", name: "What changed", path: "/review" },
  { view: "fix", name: "Fix list", path: "/fix" },
  { view: "report", name: "Report", path: "/report" },
];

/** The bar at the top of every desk screen: which apartment, and the five steps in order. Not printed. */
export function Header({ inspection, current }: { inspection: Inspection | null; current?: DeskView }) {
  return (
    <header className="desk-head" data-inside={inspection ? "" : undefined}>
      <a className="skip" href="#main">Skip to the main part</a>
      <div className="desk-head-where">
        <Link to="/" className="desk-home" aria-label="Handover, all inspections">Handover</Link>
        {inspection && (
          <span className="desk-unit">
            <b>{inspection.unit}</b>
            {inspection.building && <span> · {inspection.building}</span>}
          </span>
        )}
      </div>
      {inspection && (
        <nav className="seg" aria-label="Steps of this inspection">
          {VIEWS.map((v) => (
            <Link key={v.view} to={`/i/${inspection.id}${v.path}`} aria-current={v.view === current ? "page" : undefined}>{v.name}</Link>
          ))}
        </nav>
      )}
      <div className="desk-head-side">
        <Link to="/accuracy" className="desk-side-link">How well the AI does</Link>
      </div>
    </header>
  );
}
