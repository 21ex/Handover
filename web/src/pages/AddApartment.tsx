import { useEffect, useState, type FormEvent } from "react";
import { COMMON_ROOMS, commonItems, roomNames, type RoomPlan } from "../../../shared/byhand.ts";
import { plural } from "../../../shared/compare.ts";
import { DetailsFields, Field, wrongIn } from "../desk/Details.tsx";
import { Problem, useAct } from "../desk/Page.tsx";
import { Dock, Glyph, GoButton, RoundButton, Screen, TopBar } from "../kit/index.tsx";
import { FloorMap } from "../floor/FloorMap.tsx";
import { boxesOf, rowsOfFloor } from "../floor/layout.ts";
import { go } from "../router.ts";
import { actions, type Details } from "../store.ts";
import { newId } from "../walk/local.ts";
import { useWhere } from "../walk/where.ts";
import { moveInPath } from "./MoveIn.tsx";

/* An apartment without an Excel file, in three short steps: the details, the rooms, and what to check in each. Nothing is rated here. */

interface Picked { name: string; count: number; /** Typed in, not one of the common ones. */ own?: boolean }
interface Draft { details: Details; picked: Picked[]; /** By room name, so going back and forth never loses what was typed. */ items: Record<string, string[]> }
const EMPTY: Draft = {
  details: { unit: "", building: "", moveInDate: "", moveOutDate: "" },
  picked: COMMON_ROOMS.map((r) => ({ name: r.name, count: 0 })),
  items: {},
};
const MOST_ROOMS = 9;

/* Kept on this device until it is saved, so a closed page or a dead battery doesn't lose it. */
const KEY = "handover-new-apartment";
const kept = (): Draft => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return EMPTY; } };
const keep = (d: Draft | null) => { try { if (d) localStorage.setItem(KEY, JSON.stringify(d)); else localStorage.removeItem(KEY); } catch { /* private browsing */ } };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const roomsPicked = (picked: Picked[]) => picked.flatMap((r) => (r.count ? roomNames(r.name, r.count) : []));

export default function AddApartment(_: { id: string; room?: string }) {
  const [draft, setDraft] = useState(kept);
  const [asked, setAsked] = useState(false);
  const [change, setChange] = useState(newId);
  const { act, busy, problem } = useAct();
  const { view } = useWhere();
  const step = view === "rooms" ? 2 : view === "items" ? 3 : 1;
  const set = (part: Partial<Draft>) => { const next = { ...draft, ...part }; setDraft(next); keep(next); setChange(newId()); };
  useEffect(() => { setAsked(false); scrollTo(0, 0); }, [step]);

  const wrong = wrongIn(draft.details, true);
  const names = roomsPicked(draft.picked);
  const plan: RoomPlan[] = names.map((name) => ({ name, items: draft.items[name] ?? commonItems(name) }));
  const empty = plan.filter((r) => !r.items.some((i) => i.trim()));
  // A step opened from an old link, before the ones it rests on are filled in, goes back to them.
  const missing = step > 1 && Object.keys(wrong).length ? "/new" : step > 2 && !names.length ? "/new?view=rooms" : "";
  useEffect(() => { if (missing) go(missing, { replace: true }); }, [missing]);

  const next = (e: FormEvent) => {
    e.preventDefault();
    setAsked(true);
    if (step === 1) { if (!Object.keys(wrong).length) go("/new?view=rooms"); }
    else if (step === 2) { if (names.length) go("/new?view=items"); }
    else if (!empty.length && !busy) void act(async () => {
      const rooms = plan.map((r) => ({ name: r.name, items: r.items.map((i) => i.trim()).filter(Boolean) }));
      const made = await actions.create({ ...draft.details, rooms }, change);
      keep(null);
      go(moveInPath(made.id, made.items[0]!.id), { replace: true });
    });
  };
  const back = step === 1 ? { name: "All apartments", to: "/" } : { name: "Back a step", to: step === 2 ? "/new" : "/new?view=rooms" };
  const total = plan.reduce((n, r) => n + r.items.filter((i) => i.trim()).length, 0);

  return (
    <form onSubmit={next} noValidate>
      <Screen
        className="rec add" title="Add an apartment"
        top={<TopBar left={<RoundButton name={back.name} icon="back" to={back.to} />} title="Add an apartment" />}
        dock={<Dock><GoButton submit busy={busy}>{step === 1 ? "Next: rooms" : step === 2 ? "Next: what to check" : "Save and start rating"}</GoButton></Dock>}
      >
        <header className="g-head">
          <p>Step {step} of 3</p>
          <h1 tabIndex={-1}>{step === 1 ? "Which apartment?" : step === 2 ? "Which rooms?" : "What to check"}</h1>
          <p>{step === 1 ? "Fill in the boxes. You can change them later." : step === 2 ? "Tick each room it has." : "Change a name, remove what isn’t there, or add more."}</p>
          {step === 3 && <p>{total} {plural(total, "item")} in {plan.length} {plural(plan.length, "room")}. Nothing is rated yet.</p>}
        </header>
        {step === 1 && <section className="g-group add-form"><DetailsFields value={draft.details} wrong={asked ? wrong : {}} onChange={(part) => set({ details: { ...draft.details, ...part } })} /></section>}
        {step === 2 && names.length > 0 && <div className="add-floor" aria-hidden><FloorMap still glides names="never" rooms={names.map((name) => ({ name, lit: true }))} drawn={boxesOf(rowsOfFloor(names))} /></div>}
        {step === 2 && <Rooms picked={draft.picked} onChange={(picked) => set({ picked })} />}
        {step === 3 && plan.map((r) => <Items key={r.name} room={r} wrong={asked && empty.includes(r)} onChange={(items) => set({ items: { ...draft.items, [r.name]: items } })} />)}
        {asked && step === 2 && !names.length && <Problem>Tick at least one room.</Problem>}
        <Problem>{problem}</Problem>
      </Screen>
    </form>
  );
}

function Rooms({ picked, onChange }: { picked: Picked[]; onChange: (picked: Picked[]) => void }) {
  const [own, setOwn] = useState("");
  const name = own.trim().replace(/\s+/g, " ");
  const taken = Boolean(name) && [...picked.map((r) => r.name), ...roomsPicked(picked)].some((r) => same(r, name));
  const put = (r: Picked, count: number) => onChange(r.own && !count ? picked.filter((x) => x !== r) : picked.map((x) => (x === r ? { ...x, count } : x)));
  const add = () => { if (name && !taken) { onChange([...picked, { name, count: 1, own: true }]); setOwn(""); } };
  return (
    <section className="g-group add-rooms">
      <ul>
        {picked.map((r) => (
          <li key={r.name}>
            <button type="button" className="add-tick" role="checkbox" aria-checked={r.count > 0} onClick={() => put(r, r.count ? 0 : 1)}><i aria-hidden>{r.count > 0 && <Glyph name="check" />}</i><span>{r.name}</span></button>
            {r.count > 0 && (
              <div className="add-count" role="group" aria-label={`How many: ${r.name}`}>
                <button type="button" aria-label={`One fewer ${r.name}`} aria-disabled={r.count === 1 || undefined} onClick={() => r.count > 1 && put(r, r.count - 1)}>−</button>
                <b role="status">{r.count}</b>
                <button type="button" aria-label={`One more ${r.name}`} aria-disabled={r.count === MOST_ROOMS || undefined} onClick={() => r.count < MOST_ROOMS && put(r, r.count + 1)}>+</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="add-own">
        <Field label="Another room" maxLength={60} autoComplete="off" value={own} wrong={taken ? `${name} is already in the list.` : ""} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" className="g-go g-glass flat" aria-disabled={!name || taken || undefined} onClick={add}><Glyph name="plus" /><span>Add another room</span></button>
      </div>
    </section>
  );
}

function Items({ room, wrong, onChange }: { room: RoomPlan; wrong: boolean; onChange: (items: string[]) => void }) {
  const [fresh, setFresh] = useState(false);
  return (
    <section className="g-group add-items" aria-label={room.name}>
      <h2>{room.name}</h2>
      <ul>
        {room.items.map((item, n) => (
          <li key={n}>
            <input aria-label={`${room.name}, item ${n + 1}`} placeholder="What to check" maxLength={120} autoComplete="off" autoFocus={fresh && n === room.items.length - 1} value={item}
              onChange={(e) => onChange(room.items.map((x, k) => (k === n ? e.target.value : x)))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
            <button type="button" className="add-remove" aria-label={`Remove ${item || "this item"} from ${room.name}`} onClick={() => { setFresh(false); onChange(room.items.filter((_, k) => k !== n)); }}><Glyph name="trash" />Remove</button>
          </li>
        ))}
      </ul>
      {wrong && <Problem>{`${room.name} has nothing to check. Add an item, or go back and untick the room.`}</Problem>}
      <button type="button" className="g-go g-glass flat" aria-label={`Add an item to ${room.name}`} onClick={() => { setFresh(true); onChange([...room.items, ""]); }}><Glyph name="plus" /><span>Add item</span></button>
    </section>
  );
}
