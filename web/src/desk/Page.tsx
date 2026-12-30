import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Health, Inspection } from "../../../shared/types.ts";
import { RoomArt } from "../art/index.tsx";
import { GoldButton, Glyph, Screen, TopBar, WaitScreen } from "../kit/index.tsx";
import { actions, useInspection } from "../store.ts";
import { plainError } from "./format.ts";
import { Header, type DeskView } from "./Header.tsx";

/**
 * One screen for one inspection: a way back to the apartment, the "..." menu, and the page once the inspection has loaded.
 * Screens that need a dock, a side panel or progress dashes use Screen and TopBar themselves, with Lost and WaitScreen for the rest.
 */
export function DeskPage({ id, current, title, children }: { id: string; current: DeskView; title: string; children: (inspection: Inspection) => ReactNode }) {
  const { inspection, error } = useInspection(id);
  if (!inspection) return error ? <LostScreen why={error} /> : <WaitScreen>Opening the inspection</WaitScreen>;
  return (
    <Screen title={`${title} · ${inspection.unit}`} className="desk-screen" top={<Header inspection={inspection} current={current} />}>
      <div className="desk-main">
        {error && <p className="notice" role="status">{error} What you see here may be out of date.</p>}
        {children(inspection)}
      </div>
    </Screen>
  );
}

/** What stands in a Screen with `center` when an address leads nowhere: a dark room, what happened, and the way home. */
export const Lost = ({ title = "This inspection didn’t open", why }: { title?: string; why: string }) => (
  <div className="g-lost">
    <RoomArt name="Entrance" lit={false} big fade />
    <h1>{title}</h1>
    <p className="g-dim">{why}</p>
    <GoldButton to="/" icon={null}>See all apartments</GoldButton>
  </div>
);
export const LostScreen = (says: { title?: string; why: string }) => <Screen center title="Not found" top={<TopBar />}><Lost {...says} /></Screen>;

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
  return children ? <p className="k-problem" role="alert"><Glyph name="info" />{children}</p> : null;
}
