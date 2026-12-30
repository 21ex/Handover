import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Health, Inspection } from "../../../shared/types.ts";
import { Blank, Board, Frame, Icon, Messages, usePhone } from "../kit/index.tsx";
import { actions, useInspection } from "../store.ts";
import { Busy, Link } from "../ui.tsx";
import { plainError } from "./format.ts";
import { Header, type DeskView } from "./Header.tsx";

/**
 * One screen for one inspection: the header, then the page once the inspection has loaded, and the place for messages (see tell).
 *
 * With `board` or `list` it is the frame: the header, `list` beside the board if there is one, and the page on the board. The frame
 * fills the window, so what is long scrolls inside it (see Scroll). `board` is the class name of the board. On a phone the window
 * scrolls, and `phone` says which of the two shows: the list or the board. `bar` replaces what the phone's header holds.
 * Without them it is the older page: one long board, and the window scrolls.
 */
export function DeskPage({ id, current, title, children, list, board, phone = "board", bar }: {
  id: string; current: DeskView; title: string; children: (inspection: Inspection) => ReactNode;
  list?: (inspection: Inspection) => ReactNode; board?: string; phone?: "list" | "board"; bar?: ReactNode;
}) {
  const { inspection, error } = useInspection(id);
  const small = usePhone();
  useEffect(() => {
    document.title = inspection ? `${title} · ${inspection.unit}` : "Handover";
    return () => { document.title = "Handover"; };
  }, [title, inspection?.unit]);

  const head = <Header inspection={inspection} current={current} bar={inspection && bar} />;
  const stale = inspection && error && `${error} What you see here may be out of date.`;
  const page = inspection ? children(inspection) : error ? <Lost why={error} /> : <p className="k-wait"><Busy>Opening the inspection</Busy></p>;

  if (board === undefined && !list) return (
    <>
      {head}
      <main id="main" className="desk-main" tabIndex={-1}>
        {stale && <p className="notice" role="status">{stale}</p>}
        {page}
      </main>
      <Messages />
    </>
  );
  // While it loads or when it can't be opened there is nothing to list, but the board stays where it will be.
  const beside = list && (inspection ? list(inspection) : <div />);
  return (
    <>
      <Frame head={head} list={small ? undefined : beside}>
        {small && list && inspection && phone === "list" ? <main id="main" className="k-alone" tabIndex={-1}>{beside}</main> : <Board className={inspection ? board : "k-plain"}>{page}</Board>}
        {stale && <p className="k-stale" role="status"><Icon name="info" />{stale}</p>}
      </Frame>
      <Messages />
    </>
  );
}

/** An address that leads nowhere: what happened, and the way home. */
export const Lost = ({ title = "This inspection didn’t open", why }: { title?: string; why: string }) => (
  <Blank title={title} action={<Link to="/" className="btn">See all inspections</Link>}>{why}</Blank>
);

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
