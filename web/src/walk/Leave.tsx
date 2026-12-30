import { beforeYouLeave, changeOf, plural } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { Dock, Glass, GoButton } from "../kit/index.tsx";
import { useSaveState } from "../store.ts";
import { Link } from "../ui.tsx";
import { WalkScreen } from "./parts.tsx";
import { Answer } from "./RoomViews.tsx";
import { ApartmentPanel, buildingLight, Lights, useWayOn } from "./Rooms.tsx";
import { nextRoom, paths, roomsOf } from "./where.ts";

/** What is easy to put right now and hard to put right from a desk. A list, never a gate. */
export function Leave({ inspection }: { inspection: Inspection }) {
  const { id } = inspection;
  const asks = beforeYouLeave(inspection.items);
  const { waiting, signal } = useSaveState();
  const items = new Map(inspection.items.map((i) => [i.id, i]));
  const groups = [...new Set(asks.map((a) => a.ask))].map((ask) => ({ ask, rows: asks.filter((a) => a.ask === ask).map((a) => ({ item: items.get(a.itemId)!, look: a.look })) }));
  // Not checked first, then what needs eyes on it, then the rest.
  const rank = (g: (typeof groups)[number]) => (g.rows.some((r) => changeOf(r.item) === "to_do") ? 0 : g.rows.some((r) => r.look) ? 1 : 2);
  groups.sort((a, b) => rank(a) - rank(b));
  // Lit, but nobody saw them. Said here too, with a way back to each.
  const missed = inspection.items.filter((i) => i.moveOut.status === "not_checked");
  const rooms = roomsOf(inspection);
  const on = useWayOn(inspection, nextRoom(rooms));

  return (
    <WalkScreen
      id={id} className="w-list" side={<ApartmentPanel inspection={inspection} />} back={{ name: "Back to the building", to: paths.home(id) }}
      dock={<Dock><GoButton to={on.path}>{on.label}</GoButton></Dock>} light={buildingLight(rooms)}
    >
      <div className="w-lead">
        <h1>Before you leave</h1>
        <p>{!asks.length && !missed.length ? "Nothing is missing." : "Check these while you are still in the apartment."}</p>
        {waiting > 0 && <p>{waiting} {plural(waiting, "change")} still to send. {signal ? "Keep this page open." : "They go by themselves when you have signal."}</p>}
      </div>
      {groups.map((g) => (
        <Glass key={g.ask} as="section" flat aria-label={g.ask}>
          <h2>{g.ask}</h2>
          <ul className="w-items">
            {g.rows.map(({ item: i, look }) => (
              <li key={i.id}><Link to={paths.item(id, i, "leave")} className="w-row"><span>{i.name}<small>{look ? `${i.room} · ${look}` : i.room}</small></span><Answer item={i} /></Link></li>
            ))}
          </ul>
        </Glass>
      ))}
      {missed.length > 0 && (
        <Glass as="section" flat aria-label="Couldn’t check">
          <h2>Couldn’t check</h2>
          <ul className="w-items">
            {missed.map((i) => <li key={i.id}><Link to={paths.item(id, i, "leave")} className="w-row"><span>{i.name}<small>{i.room} · {i.moveOut.notCheckedReason}</small></span><Answer item={i} /></Link></li>)}
          </ul>
        </Glass>
      )}
      {!asks.length && !missed.length && <Lights inspection={inspection} rooms={rooms} />}
    </WalkScreen>
  );
}
