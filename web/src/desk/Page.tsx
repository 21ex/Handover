import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Health, Inspection } from "../../../shared/types.ts";
import { Icon, Messages } from "../kit/index.tsx";
import { actions, useInspection } from "../store.ts";
import { Busy, Link } from "../ui.tsx";
import { plainError } from "./format.ts";
import { Header, type DeskView } from "./Header.tsx";

/** One desk screen for one inspection: header, then the page once the inspection has loaded, and the place for messages (see tell). */
export function DeskPage({ id, current, title, children }: { id: string; current: DeskView; title: string; children: (inspection: Inspection) => ReactNode }) {
  const { inspection, error } = useInspection(id);
  useEffect(() => {
    document.title = inspection ? `${title} · ${inspection.unit}` : "Handover";
    return () => { document.title = "Handover"; };
  }, [title, inspection?.unit]);
  return (
    <>
      <Header inspection={inspection} current={current} />
      <main id="main" className="desk-main" tabIndex={-1}>
        {inspection && error && <p className="notice" role="status">{error} What you see here may be out of date.</p>}
        {inspection ? children(inspection) : error ? (
          <div className="blank">
            <h1>This inspection didn’t open</h1>
            <p className="muted">{error}</p>
            <Link to="/" className="btn">See all inspections</Link>
          </div>
        ) : <div className="blank muted"><Busy>Opening the inspection</Busy></div>}
      </main>
      <Messages />
    </>
  );
}

/** Whether AI is ready. Null until we know, so nothing says "off" too early. */
export function useHealth(): Health | null {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    let here = true;
    actions.health().then((h) => here && setHealth(h), () => {});
    return () => { here = false; };
  }, []);
  return health;
}

/**
 * Runs a save, and turns trouble into a plain sentence instead of losing it. A press while one is running does nothing and gives false.
 * Put {...pending} on the button in place of disabled={busy}: it looks and reads as unavailable, but keeps the focus.
 */
export function useAct() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const act = useCallback(async (work: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setProblem("");
    try {
      await work();
      return true;
    } catch (e) {
      setProblem(plainError(e));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { act, busy, problem, pending: { "aria-disabled": busy || undefined } };
}

export function Problem({ children }: { children: string }) {
  return children ? <p className="k-problem" role="alert"><Icon name="info" />{children}</p> : null;
}
