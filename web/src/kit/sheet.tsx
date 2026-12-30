import { useCallback, useId, useRef, type PointerEvent, type ReactNode } from "react";
import { canFinish, fixList, summarize } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { go } from "../router.ts";
import { STEPS } from "../steps.tsx";
import { useBackCloses, useModal } from "./focus.ts";
import { Glyph, type GlyphName } from "./glyphs.tsx";

/**
 * A glass sheet from the bottom edge, and in the middle from 900 px. It opens by being drawn. Escape, Back, the close button, a press
 * beside it and a pull on its top all close it, and then it calls `onClose`. The focus stays inside, and returns to what opened it.
 * `children` can be a function that gets `close`, for a button that closes it. `actions` stays in view at the bottom.
 */
export function Sheet({ title, onClose, actions, children }: { title: string; onClose: () => void; actions?: ReactNode; children: ReactNode | ((close: () => void) => ReactNode) }) {
  const dialog = useModal();
  const id = useId();
  const close = useCallback(() => {
    const box = dialog.current;
    if (!box?.open || box.dataset.leaving !== undefined) return;
    box.dataset.leaving = "";
    const moves = box.getAnimations();
    if (!moves.length) return box.close();
    void Promise.allSettled(moves.map((m) => m.finished)).then(() => box.close());
  }, [dialog]);
  useBackCloses(close);

  const from = useRef<{ y: number; at: number } | null>(null);
  const pulled = (e: PointerEvent) => Math.max(0, e.clientY - from.current!.y);
  const grab = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if ((e.target as Element).closest("button")) return;
      from.current = { y: e.clientY, at: e.timeStamp };
      e.currentTarget.setPointerCapture(e.pointerId);
      dialog.current!.dataset.pulled = "";
    },
    onPointerMove: (e: PointerEvent) => { if (from.current) dialog.current!.style.translate = `0 ${pulled(e)}px`; },
    onPointerUp: (e: PointerEvent) => {
      if (!from.current) return;
      const far = pulled(e), fast = far / Math.max(1, e.timeStamp - from.current.at);
      from.current = null;
      delete dialog.current!.dataset.pulled;
      if (far > 110 || (far > 24 && fast > 0.6)) close();
      else dialog.current!.style.translate = "";
    },
    onPointerCancel: () => {
      from.current = null;
      delete dialog.current!.dataset.pulled;
      dialog.current!.style.translate = "";
    },
  };

  return (
    <dialog
      ref={dialog} className="g-sheet" aria-labelledby={id} onClose={onClose}
      onCancel={(e) => { if (e.target !== dialog.current) return; e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === dialog.current) close(); }}
      onKeyDown={(e) => e.stopPropagation()} // a key pressed here never decides the item behind it
    >
      <div className="g-sheet-in">
        <header {...grab}><h2 id={id}>{title}</h2><button type="button" className="g-round g-plain" aria-label="Close" onClick={close}><Glyph name="close" /><span>Close</span></button></header>
        <div className="g-sheet-body">{typeof children === "function" ? children(close) : children}</div>
        {actions && <footer>{actions}</footer>}
      </div>
    </dialog>
  );
}

/** One line in a sheet or a card that leads somewhere or does something, with a small `state` or a tick at its end. A link in a sheet takes the sheet's place in the history. */
export function SheetRow({ icon, children, state, done, current, to, onPress }: { icon?: GlyphName; children: ReactNode; state?: string; done?: boolean; current?: boolean; to?: string; onPress?: () => void }) {
  const inside = <>{icon && <Glyph name={icon} />}<span>{children}</span>{state && <small>{state}</small>}{done && <><i className="g-tick"><Glyph name="check" /></i><span className="sr-only">done</span></>}</>;
  if (!to) return <button type="button" className="g-row" onClick={onPress}>{inside}</button>;
  return (
    <a
      className="g-row" href={to} aria-current={current ? "page" : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(to, { replace: Boolean(e.currentTarget.closest("dialog")) });
      }}
    >{inside}</a>
  );
}

export type MenuPlace = "record" | "review" | "fix" | "report";

/** What is behind the "..." button: the other parts of this inspection, each with how far it is. `children` go under them. */
export function MenuSheet({ inspection, current, onClose, onEdit, children }: { inspection: Inspection; current?: MenuPlace; onClose: () => void; /** On the page that has the form. Every other page goes there. */ onEdit?: () => void; children?: ReactNode }) {
  const s = summarize(inspection.items);
  const at = `/i/${inspection.id}`;
  const ready = s.total > 0 && canFinish(inspection).ok;
  const jobs = fixList(inspection.items).length;
  const left = s.toDecide - s.decided;
  return (
    <Sheet title={inspection.unit || inspection.building || "This apartment"} onClose={onClose}>
      <nav className="g-rows" aria-label="This apartment">
        <SheetRow icon="record" to={`${at}/record`} current={current === "record"}>{STEPS.record}</SheetRow>
        <SheetRow icon="walk" to={`${at}/walk`}>{STEPS.walk}</SheetRow>
        <SheetRow icon="compare" to={`${at}/review`} current={current === "review"} done={ready} state={left > 0 ? `${left} left` : undefined}>{STEPS.review}</SheetRow>
        <SheetRow icon="map" to={`${at}/layout`}>Floor plan</SheetRow>
        <SheetRow icon="picture" to={`${at}/photos`}>Photos</SheetRow>
        <SheetRow icon="maintenance" to={`${at}/fix`} current={current === "fix"} state={jobs ? `${jobs}` : undefined}>Fix list</SheetRow>
        <SheetRow icon="file" to={`${at}/report`} current={current === "report"} done={Boolean(inspection.finishedAt)}>{STEPS.report}</SheetRow>
        {!inspection.finishedAt && (onEdit ? <SheetRow icon="pencil" onPress={onEdit}>Edit details</SheetRow> : <SheetRow icon="pencil" to={`${at}/record?edit=details`}>Edit details</SheetRow>)}
        {children}
      </nav>
    </Sheet>
  );
}
