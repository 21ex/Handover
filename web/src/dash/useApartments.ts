import { useCallback, useEffect, useState } from "react";
import type { Inspection } from "../../../shared/types.ts";
import { plainError } from "../desk/format.ts";
import { actions } from "../store.ts";

const EVERY = 20_000;

/** All apartments, the last changed first. Asked for again every 20 seconds while the page is in view, so a phone's walk shows up here. */
export function useApartments() {
  const [all, setAll] = useState<Inspection[] | null>(null);
  const [problem, setProblem] = useState("");
  const load = useCallback(() => actions.list().then((l) => { setAll([...l].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); setProblem(""); }, (e) => setProblem(plainError(e))), []);
  useEffect(() => {
    void load();
    const again = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(again, EVERY);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [load]);
  return { all, problem, load };
}
