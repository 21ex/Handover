import { beforeYouLeave, changeOf, plural, summarize } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { useSaveState } from "../store.ts";
import { Link } from "../ui.tsx";
import { Forward } from "./icons.tsx";
import { Screen } from "./parts.tsx";
import { paths } from "./where.ts";

/** What is easy to put right now and hard to put right from a desk. A list, never a gate. */
export function Leave({ inspection }: { inspection: Inspection }) {
  const asks = beforeYouLeave(inspection.items);
  const { total, entered } = summarize(inspection.items);
  const { waiting, signal } = useSaveState();
  const items = new Map(inspection.items.map((i) => [i.id, i]));
  const groups = [...new Set(asks.map((a) => a.ask))].map((ask) => ({ ask, rows: asks.filter((a) => a.ask === ask).map((a) => ({ item: items.get(a.itemId)!, look: a.look })) }));
  // Not checked first, then what needs eyes on it, then the rest.
  const rank = (g: (typeof groups)[number]) => (g.rows.some((r) => changeOf(r.item) === "to_do") ? 0 : g.rows.some((r) => r.look) ? 1 : 2);
  groups.sort((a, b) => rank(a) - rank(b));
  const walked = entered === total;

  return (
    <Screen
      id={inspection.id}
      back={{ label: "Back to the rooms", to: paths.rooms(inspection.id) }}
      title="Before you leave"
      under={<span>{entered} of {total} items done</span>}
      bar={<Link to={paths.rooms(inspection.id)} className="btn big">Back to the rooms</Link>}
    >
      <div className="w-lead">
        <h1>{asks.length === 0 ? "Nothing is missing" : `${asks.length} ${plural(asks.length, "thing")} to look at`}</h1>
        <p className="muted">{asks.length === 0 ? "Every item is checked, and the ones that need a note or a photo have one." : "Easier to sort out now than after you lock up. Leave any you don’t need."}</p>
      </div>
      {groups.map((g) => (
        <section key={g.ask} className="w-group">
          <h2>{g.ask}</h2>
          <ul className="w-list card">
            {g.rows.map(({ item: i, look }) => (
              <li key={i.id}>
                <Link to={paths.item(inspection.id, i, "leave")} className="w-row">
                  <span className="w-row-main"><b>{i.name}</b>{look && <span>{look}</span>}<span className="small muted">{i.room}</span></span>
                  <Forward />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="w-desk card">
        <h2>{walked ? "The walk is done. Finish at a desk." : "When the walk is done, finish at a desk"}</h2>
        <p className="muted">
          {waiting > 0
            ? `${waiting} ${plural(waiting, "change")} still to send. ${signal ? "Keep this page open for a moment." : "They are saved on this phone. Open this page again when you have signal and they’ll go by themselves."}`
            : "Everything is sent. On your computer, open this inspection and choose What changed."}
        </p>
        <Link to={`/i/${inspection.id}/review`} className="btn">See what changed</Link>
      </section>
    </Screen>
  );
}
