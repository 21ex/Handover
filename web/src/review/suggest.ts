import { isCurrent, questionFor } from "../../../shared/compare.ts";
import type { Health, Item, Label, Suggestion } from "../../../shared/types.ts";

/** What there is to say about AI's suggestion for one item. Only "agree" ever proposes a label. */
export type Say =
  | { state: "none" }
  | { state: "off" }
  | { state: "waiting" }
  | { state: "failed"; why: string }
  | { state: "unsure"; s: Suggestion }
  | { state: "agree"; s: Suggestion; label: Label };

export function sayFor(item: Item, ai: Health["ai"] | null): Say {
  if (!questionFor(item)) return { state: "none" };
  const off = ai !== null && !ai.ready;
  const s = item.suggestion;
  // Once a person has decided, nobody is asked any more, so there is nothing to wait for.
  if (!s || !isCurrent(item)) return { state: item.decision ? "none" : off ? "off" : "waiting" };
  if (s.status === "failed") return item.decision ? { state: "none" } : off ? { state: "off" } : { state: "failed", why: s.reason };
  const settled = s.status === "ok" && s.label !== null && s.secondRead?.agrees !== false && (s.kind === "label" || s.mark === "new");
  return settled ? { state: "agree", s, label: s.label! } : { state: "unsure", s };
}
