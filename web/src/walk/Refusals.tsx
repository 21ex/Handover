import { useState } from "react";
import type { Inspection } from "../../../shared/types.ts";
import { Glass, GoButton } from "../kit/index.tsx";
import { go } from "../router.ts";
import { enter, throwAway, tryAgain, useSaveState } from "../store.ts";
import { ratingWord } from "../ui.tsx";
import type { Change } from "./outbox.ts";
import { WalkScreen } from "./parts.tsx";
import { ApartmentPanel } from "./Rooms.tsx";
import { paths } from "./where.ts";

/** Changes the server said no to. Kept here with the reason until the person decides. */
export function Refusals({ inspection }: { inspection: Inspection }) {
  const refused = useSaveState().refused.filter((c) => c.inspectionId === inspection.id);
  return (
    <WalkScreen id={inspection.id} className="w-list" side={<ApartmentPanel inspection={inspection} />} back={{ name: "Back to the building", to: paths.home(inspection.id) }} title="Couldn’t be saved">
      <div className="w-lead">
        <h1>{refused.length ? "Only on this phone" : "All sorted out"}</h1>
        {refused.length > 0 && <p className="g-dim">Everything else is safe.</p>}
      </div>
      {refused.map((c) => <Refusal key={c.key} change={c} inspection={inspection} />)}
    </WalkScreen>
  );
}

function Refusal({ change, inspection }: { change: Change; inspection: Inspection }) {
  const [sure, setSure] = useState(false);
  const item = inspection.items.find((i) => i.id === change.itemId);
  // Somebody answered first. Sending the same thing again would be refused again, so the choice is between the two answers.
  const edit = change.kind === "moveOut" && "ifEnteredAt" in change.edit && change.edit.ifEnteredAt !== undefined ? change.edit : null;
  // A file that was never a picture won't become one, so there is nothing to try again.
  const unreadable = change.kind === "addPhoto" && change.raw && item;
  const useMine = () => {
    const { rating, note, status, notCheckedReason, via } = edit!;
    enter.moveOut(change.inspectionId, change.itemId, { rating, status, notCheckedReason, via, ...(note !== undefined && { note }) });
  };
  return (
    <Glass as="section" flat className="w-refusal" aria-label="Couldn’t be saved">
      <h2>{change.kind === "addItem" ? change.entry.name : (item?.name ?? "An item that is no longer here")}</h2>
      {item && <p className="g-dim">{item.room}</p>}
      <p>{change.problem}</p>
      <p className="g-dim">{edit ? "You entered: " : ""}{describe(change)}</p>
      <div className="w-two">
        {sure ? <><GoButton quiet icon={null} onPress={() => setSure(false)}>Keep it</GoButton><GoButton quiet icon={null} onPress={() => void throwAway(change.key)}>Yes, discard it</GoButton></>
          : edit ? <><GoButton quiet icon={null} onPress={useMine}>Use mine</GoButton><GoButton quiet icon={null} onPress={() => (edit.note ? setSure(true) : void throwAway(change.key))}>Leave it</GoButton></>
          : unreadable ? <><GoButton quiet icon={null} onPress={() => void throwAway(change.key)}>Remove it</GoButton><GoButton quiet icon={null} onPress={() => { void throwAway(change.key); go(paths.item(inspection.id, item)); }}>Add another</GoButton></>
          : <><GoButton quiet icon={null} onPress={() => setSure(true)}>Discard</GoButton><GoButton quiet icon={null} onPress={() => tryAgain(change.key)}>Try again</GoButton></>}
      </div>
    </Glass>
  );
}

function describe(c: Change): string {
  if (c.kind === "addItem") return "New item";
  if (c.kind === "addPhoto") return "A photo";
  if (c.kind === "removePhoto") return "Removing a photo";
  if (c.kind === "moveIn") return [c.edit.name, c.edit.rating && `Move-in: ${c.edit.rating} ${ratingWord(c.edit.rating)}`, c.edit.note && `“${c.edit.note}”`].filter(Boolean).join(" · ") || "A cleared move-in entry";
  const { rating, note, notCheckedReason } = c.edit;
  return [rating && `${rating} ${ratingWord(rating)}`, notCheckedReason && `Couldn’t check: ${notCheckedReason}`, note && `“${note}”`].filter(Boolean).join(" · ") || "A cleared entry";
}
