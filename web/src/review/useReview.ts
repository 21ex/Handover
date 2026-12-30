import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { factsOf } from "../../../shared/compare.ts";
import { labelName, type Inspection, type Item, type Label, type When } from "../../../shared/types.ts";
import { fromTo, plainError } from "../desk/format.ts";
import { useAct, useHealth } from "../desk/Page.tsx";
import { tell } from "../kit/index.tsx";
import { go as goTo, reviewPath } from "../router.ts";
import { actions, photoUrl } from "../store.ts";
import { canBeNothing, goFor, keyMeans, savedWords, tooSoon, whereIs } from "./act.ts";
import { isUnsaved, keep, reasonShown } from "./kept.ts";
import { firstToOpen, groupsOf, hold, nextUndecided, orderOf, stepFrom, type Held } from "./order.ts";
import { Saves, type Want } from "./saves.ts";
import { sayFor } from "./suggest.ts";
import { clearedBecause, type Chosen } from "./words.ts";

/** What an item's row says was decided. Null while nobody has. */
export interface Choice { label: Label | null; failed: boolean }

/** True once something has been so for this long. Quick saves and answers then never flash a message. */
export function useAfter(ms: number, waiting: boolean, about = ""): boolean {
  const [over, setOver] = useState("");
  const key = `${about}|${ms}`;
  useEffect(() => {
    if (!waiting) return setOver("");
    const t = setTimeout(() => setOver(key), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [waiting, key]);
  return waiting && over === key;
}

/** Asks for a new suggestion. A person can always do this, also after deciding. */
export function useAskAgain(inspectionId: string, itemId: string) {
  const { act, busy, problem } = useAct();
  return { ask: () => act(() => actions.suggest(inspectionId, itemId)), busy, problem };
}

/**
 * Everything What changed does, with nothing about how it looks: the open item and its address, choices, Undo, reasons, keys,
 * the pause after a change, live updates and announcements. The layout needs data-rv-list around the list, data-rv-item around
 * the open item, id="rv-name" on its heading, and id="row-<item id>" or .k-row[aria-current] on rows, so focus and keys find them.
 */
export function useReview({ inspection, itemId, phone }: { inspection: Inspection; itemId: string; phone: boolean }) {
  const { id, items } = inspection;
  const ai = useHealth()?.ai ?? null;
  const finished = Boolean(inspection.finishedAt);
  const latest = useRef(inspection);
  latest.current = inspection;

  /* ---- The list, and which item is open ---- */

  const held = useRef<{ map: Held; openId: string }>({ map: new Map(), openId: "" });
  const groups = useMemo(() => {
    const map = hold(held.current.map, items, itemId, itemId !== held.current.openId);
    held.current = { map, openId: itemId };
    return groupsOf(inspection, map);
  }, [inspection, itemId]);
  const order = useMemo(() => orderOf(groups), [groups]);
  const named = items.find((i) => i.id === itemId);
  const item = named ?? (phone ? null : firstToOpen(order));
  const openId = item?.id ?? "";

  // Every open item has its own address, so a reload or a link opens the same one.
  useEffect(() => { if (openId && openId !== itemId) goTo(reviewPath(id, openId), { replace: true, keepScroll: true }); }, [openId, itemId]);

  const focusNext = useRef<"heading" | "row" | "">("");
  const moved = useRef(itemId !== ""); // someone has gone to an item, so keys may label it
  const cameFromList = useRef(false);
  const open = useCallback((to: Item, focus: "heading" | "row" = "heading") => {
    moved.current = true;
    const path = reviewPath(id, to.id);
    if (location.pathname === path) return void place(focus);
    focusNext.current = focus;
    const fromList = phone && !location.pathname.endsWith(to.id) && location.pathname === reviewPath(id);
    if (fromList) cameFromList.current = true;
    goTo(path, { replace: !fromList, keepScroll: !phone });
  }, [id, phone]);
  useLayoutEffect(() => {
    if (focusNext.current) place(focusNext.current);
    focusNext.current = "";
  }, [openId]);

  // Back on the phone's list, on the row it was left from.
  const lastOpen = useRef("");
  useLayoutEffect(() => {
    if (openId) return void (lastOpen.current = openId);
    if (!phone || !lastOpen.current) return;
    const row = document.getElementById(`row-${lastOpen.current}`);
    row?.scrollIntoView({ block: "center" });
    row?.focus({ preventScroll: true });
  }, [openId, phone]);
  const toList = () => { if (cameFromList.current) { cameFromList.current = false; history.back(); } else goTo(reviewPath(id), { replace: true }); };

  useEffect(() => { document.title = `${item ? `${item.name}, ` : ""}What changed · ${inspection.unit || "Handover"}`; return () => { document.title = "Handover"; }; }, [item?.name, inspection.unit]);

  /* ---- Labels and reasons ---- */

  const kept = useMemo(() => keep(id), [id]);
  const [typed, setTyped] = useState<Record<string, string | undefined>>(() => Object.fromEntries(items.map((i) => [i.id, kept.reason(i.id)])));
  const typedNow = useRef(typed);
  const write = useCallback((of: string, text: string | undefined) => {
    kept.write(of, text ?? null);
    typedNow.current = { ...typedNow.current, [of]: text };
    setTyped(typedNow.current);
  }, [kept]);

  const fresh = useRef(inspection);
  const ourClears = useRef(new Set<string>());
  const saves = useMemo(() => new Saves(async (of, want) => {
    if (want) {
      fresh.current = await actions.decide(id, of, want.label, want.note);
      ourClears.current.delete(of);
      kept.choseHere(of, fresh.current.items.find((i) => i.id === of)?.decision?.at ?? null);
      if (typedNow.current[of]?.trim() === want.note) write(of, undefined);
    } else {
      ourClears.current.add(of);
      fresh.current = await actions.undecide(id, of);
      kept.choseHere(of, null);
    }
  }, plainError), [id]);
  const saving = useSyncExternalStore(saves.subscribe, saves.all);

  /** The label on screen for an item: the one being saved, or the saved one. A finished report only shows what is in it. */
  const chosenFor = (i: Item): Chosen | null => {
    const now = finished ? undefined : saving.get(i.id);
    if (!now) return i.decision && { ...i.decision, mine: kept.isMine(i) };
    if (!now.want) return null;
    const say = sayFor(i, ai);
    const s = say.state === "agree" || say.state === "unsure" ? say.s : null;
    return { label: now.want.label, suggested: s?.label ?? null, at: "", mine: true, unsaved: now.state === "failed" };
  };
  const choiceOf = (i: Item): Choice | null => {
    const failed = !finished && saving.get(i.id)?.state === "failed";
    const c = chosenFor(i);
    return c ? { label: c.label, failed } : failed ? { label: null, failed } : null;
  };

  const before = useRef(new Map<string, Want[]>());
  const [done, setDone] = useState<string[]>([]);
  const [reasonFor, setReasonFor] = useState({ itemId: "", focus: 0 });
  const [cleared, setCleared] = useState<Record<string, string>>({});
  const uncleared = (of: string) => setCleared((c) => (c[of] ? { ...c, [of]: "" } : c));

  const save = async (of: Item, want: Want, words: (i: Inspection) => string) => {
    if (await saves.ask(of.id, want)) return void tell(words(fresh.current));
    tell(`${of.name} isn’t saved. ${saves.get(of.id)?.problem ?? ""}`, { show: latest.current.finishedAt !== null });
  };
  const wantNow = (i: Item): Want => saves.get(i.id)?.want ?? (i.decision && { label: i.decision.label, note: i.decision.note });

  const choose = (i: Item, label: Label | null) => {
    const had = wantNow(i);
    if (had && had.label === label && saves.get(i.id)?.state !== "failed") return;
    before.current.set(i.id, [...(before.current.get(i.id) ?? []), had]);
    setDone((d) => [...d.filter((x) => x !== i.id), i.id]);
    uncleared(i.id);
    const say = sayFor(i, ai);
    // A different label than AI's asks for a reason, with the cursor in the box. It stays optional.
    if (say.state === "agree" && say.label !== label && !phone) setReasonFor({ itemId: i.id, focus: performance.now() });
    void save(i, { label, note: reasonShown(typedNow.current[i.id], had?.note).trim() }, (now) => savedWords(i, label, now));
  };

  const undo = (i: Item) => {
    const had = wantNow(i);
    const back = before.current.get(i.id)?.pop() ?? null;
    if (had?.note && !back?.note) write(i.id, had.note); // the words stay in the box for the next choice
    if (!back) setDone((d) => d.filter((x) => x !== i.id));
    void save(i, back, (now) => savedWords(i, back ? back.label : undefined, now));
    place("heading");
  };

  /** Saves a typed reason with its label. Without a label it waits in the box. */
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const saveReason = useCallback((of: string) => {
    clearTimeout(timers.current.get(of));
    const i = latest.current.items.find((x) => x.id === of);
    const text = typedNow.current[of];
    if (!i || text === undefined || latest.current.finishedAt) return;
    const now = saves.get(of);
    const label = now ? now.want : i.decision;
    if (!label) return text.trim() ? undefined : write(of, undefined);
    if (now?.state === "failed") return; // Try again sends both
    if (!isUnsaved(text, label.note)) return write(of, undefined);
    void save(i, { label: label.label, note: text.trim() }, () => `${i.name}: reason saved.`);
  }, [saves, write]);
  const typeReason = (of: string, text: string) => {
    write(of, text);
    clearTimeout(timers.current.get(of));
    timers.current.set(of, setTimeout(() => saveReason(of), 900));
  };
  // Leaving the item or the page saves what was typed. After a reload, a reason that never got there is sent again.
  useEffect(() => () => { if (openId) saveReason(openId); }, [openId]);
  useEffect(() => { for (const i of items) if (typedNow.current[i.id] !== undefined && i.decision && kept.isMine(i)) saveReason(i.id); }, []);

  /* ---- What another screen changes ---- */

  const seen = useRef(inspection);
  const say = item ? sayFor(item, ai) : null;
  useEffect(() => {
    const old = new Map(seen.current.items.map((i) => [i.id, i]));
    seen.current = inspection;
    for (const i of items) {
      const was = old.get(i.id);
      if (!was || was === i) continue;
      if (was.decision && !i.decision && !ourClears.current.delete(i.id)) {
        const words = clearedBecause({ item: was, decision: was.decision }, i);
        if (was.decision.note && typedNow.current[i.id] === undefined) write(i.id, was.decision.note); // not lost with the label
        setCleared((c) => ({ ...c, [i.id]: words }));
        if (i.id === openId) tell(words);
      } else if (i.id === openId && factsOf(was) !== factsOf(i)) tell(`${i.name} changed on another screen: ${fromTo(i)}.`);
    }
  }, [inspection]);

  const heardOf = useRef({ id: "", state: "" });
  useEffect(() => {
    const was = heardOf.current;
    heardOf.current = { id: openId, state: say?.state ?? "" };
    if (!item || was.id !== openId || was.state !== "waiting" || item.decision) return;
    if (say?.state === "agree") tell(`AI suggests ${labelName(say.label)} for ${item.name}.`);
    else if (say?.state === "unsure") tell(`AI didn’t pick a label for ${item.name}.`);
    else if (say?.state === "failed") tell(`No suggestion for ${item.name} this time.`);
  }, [openId, say?.state]);

  /* ---- The fourth cell, and presses that come too soon ---- */

  const ask = useAskAgain(id, openId);
  const slow = useAfter(item ? Date.parse(item.updatedAt) + 45_000 - Date.now() : 0, say?.state === "waiting", openId);
  const chosen = item && chosenFor(item);
  const cell = item && say && goFor({ inspection, order, item, say, chosen: chosen !== null, failed: !finished && saving.get(openId)?.state === "failed", finished, aiReady: ai?.ready === true, slow });
  const changedAt = useRef(0);
  useLayoutEffect(() => { changedAt.current = performance.now(); }, [openId, cell?.kind, cell?.title]);
  const inTime = (press: () => void) => { if (!tooSoon(changedAt.current, performance.now())) press(); };

  const press = () => inTime(() => {
    if (!item || !cell) return;
    if (cell.kind === "agree") choose(item, cell.label);
    else if (cell.kind === "nothing") choose(item, null);
    else if (cell.kind === "ask-again") ask.ask();
    else if (cell.kind === "save-again") retry(item);
    else if (cell.kind === "next") cell.to === "item" ? open(cell.item!) : goTo(cell.to === "report" ? `/i/${id}/report` : `/i/${id}/walk`);
  });
  const retry = (i: Item) => {
    const want = saves.get(i.id)?.want;
    if (want === undefined) return;
    const text = typedNow.current[i.id];
    void save(i, want && text !== undefined ? { ...want, note: text.trim() } : want, (now) => savedWords(i, want ? want.label : undefined, now));
  };

  /* ---- Keys ---- */

  const [photo, setPhoto] = useState<When | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || photo) return;
      const where = whereIs(e.target as Element);
      const means = keyMeans(e.key, where, e.repeat);
      if (!means) return;
      if ("step" in means) {
        const to = openId ? stepFrom(order, openId, means.step) : order[0];
        e.preventDefault();
        if (to) open(to, where === "list" ? "row" : "heading");
        return;
      }
      if (!item || finished && !("go" in means)) return;
      e.preventDefault();
      if (!moved.current) {
        moved.current = true;
        return tell(`${item.name} is open. Press the key again to use it here.`, { show: true });
      }
      if ("go" in means) {
        if (cell?.kind === "wait") tell("There is no suggestion to agree with here. Press 1, 2 or 3 to choose.", { show: true });
        else if (cell?.kind === "nothing") tell("AI picked no label here. Press 1, 2, 3, or 0 for nothing new.", { show: true });
        else press();
      } else if ("nothing" in means) {
        if (cell?.kind === "nothing" || (say && canBeNothing(item))) inTime(() => choose(item, null));
        else tell("This item got worse, so it needs one of the three labels.", { show: true });
      } else if (say?.state !== "none" || item.decision) inTime(() => choose(item, means.label));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // The next item's photos are ready before someone gets there.
  const following = nextUndecided(order, openId);
  useEffect(() => { for (const p of [following?.moveIn.photos[0], following?.moveOut.photos[0]]) if (p) new Image().src = photoUrl(p); }, [following?.id]);

  return {
    ai, finished, groups, order, item, openId, open, toList, saving, choiceOf, chosen, say, slow, cell, press, retry, choose, undo, inTime,
    typed, typeReason, saveReason, reasonFor, setReasonFor, cleared, done, ask, photo, setPhoto, touched: () => { moved.current = true; },
  };
}

/** Puts the focus on the open item's name, or on its row, without moving the page. */
function place(where: "heading" | "row") {
  const at = where === "row" ? document.querySelector<HTMLElement>(".k-row[aria-current]") : document.getElementById("rv-name");
  at?.focus({ preventScroll: true });
}
