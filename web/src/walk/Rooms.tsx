import { useEffect, useState } from "react";
import { plural, summarize, worthALook } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { Link } from "../ui.tsx";
import { extraKeys } from "./db.ts";
import { Check, Forward } from "./icons.tsx";
import { Screen } from "./parts.tsx";
import { talkKey } from "./talk.ts";
import { leaveCount, nextRoom, paths, roomsOf } from "./where.ts";

export function Rooms({ inspection }: { inspection: Inspection }) {
  const rooms = roomsOf(inspection);
  const { total, entered } = summarize(inspection.items);
  const next = nextRoom(rooms);
  const asks = leaveCount(inspection);
  const spoken = useSpokenRooms(inspection.id);
  const started = entered > 0;

  return (
    <Screen
      id={inspection.id}
      back={{ label: "Back to the move-in record", to: `/i/${inspection.id}` }}
      title={inspection.unit}
      under={inspection.building && <span>{inspection.building}</span>}
      bar={next
        ? <Link to={paths.room(inspection.id, next.name)} className="btn primary big">{started ? "Carry on" : "Start"}: {next.name}</Link>
        : <Link to={paths.leave(inspection.id)} className="btn primary big">Before you leave</Link>}
    >
      <div className="w-lead">
        <h1>{entered === total ? "Every room is done" : started ? `${total - entered} ${plural(total - entered, "item")} to go` : "Walk the apartment"}</h1>
        <p className="muted">{entered} of {total} items done. {entered === total ? "You can still open any room and change it." : "Take the rooms in any order."}</p>
        <div className="w-track" aria-hidden><i style={{ width: `${(entered / Math.max(1, total)) * 100}%` }} /></div>
      </div>
      <ul className="w-list card">
        {rooms.map((r) => {
          const done = r.done === r.items.length;
          const looks = r.items.filter(worthALook).length;
          return (
            <li key={r.name}>
              <Link to={paths.room(inspection.id, r.name)} className="w-row" data-done={done || undefined}>
                <span className="w-tick">{done && <Check />}</span>
                <span className="w-row-main"><b>{r.name}</b>{spoken.includes(r.name) ? <span className="small w-one-line">What you said isn’t saved yet</span>
                  : looks > 0 && <span className="small muted w-one-line">{looks} worth a closer look</span>}</span>
                <span className="w-row-end">{done ? "Done" : `${r.done} of ${r.items.length}`}</span>
                <Forward />
              </Link>
            </li>
          );
        })}
      </ul>
      {next && (
        <Link to={paths.leave(inspection.id)} className="w-row w-lone card">
          <span className="w-row-main"><b>Before you leave</b><span className="small muted">What’s missing, while you can still check it</span></span>
          <span className="w-row-end">{asks}</span>
          <Forward />
        </Link>
      )}
    </Screen>
  );
}

/** Rooms where someone talked, but the list was never saved. */
function useSpokenRooms(id: string) {
  const [rooms, setRooms] = useState<string[]>([]);
  useEffect(() => {
    const prefix = talkKey(id, "");
    void extraKeys(prefix).then((keys) => setRooms(keys.map((k) => k.slice(prefix.length))));
  }, [id]);
  return rooms;
}
