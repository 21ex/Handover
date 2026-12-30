import { canFinish, summarize } from "../../shared/compare.ts";
import { canEditMoveIn, ratedAtMoveIn } from "../../shared/byhand.ts";
import type { Inspection, Item } from "../../shared/types.ts";
import { Glyph } from "./kit/glyphs.tsx";
import { Link } from "./ui.tsx";

/* The four steps of an apartment. Every menu, button and title takes its name from here, so one thing is never called two things. */

export type StepKey = "record" | "walk" | "review" | "report";
export const STEPS: Record<StepKey, string> = { record: "Move-in record", walk: "Walk the apartment", review: "Decide what changed", report: "Report" };

/** The same in one word each, for the row of four on a phone. */
const SHORT: Record<StepKey, string> = { record: "Move-in", walk: "Walk", review: "Decide", report: "Report" };

/** "13 of 26 checked", and at the end "25 checked, 1 couldn’t be checked". What nobody could check is never counted as checked. */
export function checkedWords(items: Item[]): string {
  const missed = items.filter((i) => i.moveOut.status === "not_checked").length;
  const rated = items.filter((i) => i.moveOut.status === "rated").length;
  const but = missed ? `, ${missed} couldn’t be checked` : "";
  return rated + missed < items.length ? `${rated} of ${items.length} checked${but}` : `${rated} checked${but}`;
}

export interface Step { key: StepKey; name: string; to: string; how: string; done: boolean; current: boolean }

/** How far each step is, and the one to do now. */
export function stepsOf(inspection: Inspection): Step[] {
  const s = summarize(inspection.items);
  const walked = s.total > 0 && s.entered === s.total, finished = Boolean(inspection.finishedAt), ready = canFinish(inspection).ok;
  // A record typed in here is only done once its items are rated. After the first move-out entry nobody is sent back to it.
  const rated = ratedAtMoveIn(inspection), typing = canEditMoveIn(inspection) && rated < s.total;
  const now: StepKey = typing && s.entered === 0 ? "record" : finished || ready ? "report" : walked ? "review" : "walk";
  const step = (key: StepKey, how: string, done: boolean): Step => ({ key, name: STEPS[key], to: `/i/${inspection.id}/${key}`, how, done, current: key === now });
  return [
    step("record", typing ? `${rated} of ${s.total} rated` : `${s.total} ${s.total === 1 ? "item" : "items"}`, s.total > 0 && !typing),
    step("walk", checkedWords(inspection.items), walked),
    step("review", s.toDecide ? `${s.decided} of ${s.toDecide} decided` : walked ? "Nothing to decide" : "Nothing yet", walked && s.decided === s.toDecide),
    step("report", finished ? "Finished" : ready ? "Ready to finish" : "Not ready yet", finished),
  ];
}
export const nextStep = (inspection: Inspection): Step => stepsOf(inspection).find((s) => s.current)!;

/** The four steps at the top of an apartment. Each opens its page, and the one to do now stands out. */
export const Steps = ({ inspection, short }: { inspection: Inspection; /** One row on a phone, so the floor under it has the room. */ short?: boolean }) => (
  <nav className="g-steps" data-short={short || undefined} aria-label="The four steps">
    <ol>
      {stepsOf(inspection).map((s, n) => (
        <li key={s.key}>
          <Link to={s.to} className="g-step" data-done={s.done || undefined} aria-current={s.current ? "step" : undefined}>
            <i aria-hidden>{s.done ? <Glyph name="check" /> : n + 1}</i>
            <span><b><span className="sr-only">Step </span>{n + 1}. {s.name}</b><small>{s.how}{s.done && <span className="sr-only">, done</span>}</small></span>
            {short && <em aria-hidden>{SHORT[s.key]}</em>}
          </Link>
        </li>
      ))}
    </ol>
  </nav>
);
