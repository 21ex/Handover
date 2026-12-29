import { useState } from "react";
import type { Inspection } from "../../../shared/types.ts";
import { throwAway, tryAgain, useSaveState } from "../store.ts";
import { ratingWord } from "../ui.tsx";
import type { Change } from "./outbox.ts";
import { Screen } from "./parts.tsx";
import { paths } from "./where.ts";

/** Changes the server said no to. Kept here with the reason until the person decides. */
export function Refusals({ inspection }: { inspection: Inspection }) {
  const refused = useSaveState().refused.filter((c) => c.inspectionId === inspection.id);
  return (
    <Screen id={inspection.id} back={{ label: "Back to the rooms", to: paths.rooms(inspection.id) }} title="Not accepted">
      <div className="w-lead">
        <h1>{refused.length ? "These are only on this phone" : "All sorted out"}</h1>
        <p className="muted">{refused.length ? "The rest of your work isn’t affected." : "Nothing is waiting on you here."}</p>
      </div>
      {refused.map((c) => <Refusal key={c.key} change={c} inspection={inspection} />)}
    </Screen>
  );
}

export function Refusal({ change, inspection }: { change: Change; inspection: Inspection }) {
  const [sure, setSure] = useState(false);
  const item = inspection.items.find((i) => i.id === change.itemId);
  return (
    <section className="w-refusal card" role="group" aria-label="Change not accepted">
      <h3>{change.kind === "addItem" ? change.entry.name : (item?.name ?? "An item that is no longer here")}</h3>
      <p>{describe(change)}</p>
      <p className="muted">{change.problem}</p>
      <div className="w-pair">
        {sure
          ? <><button type="button" className="btn" onClick={() => void throwAway(change.key)}>Yes, discard it</button><button type="button" className="btn" onClick={() => setSure(false)}>Keep it</button></>
          : <><button type="button" className="btn" onClick={() => tryAgain(change.key)}>Try again</button><button type="button" className="btn" onClick={() => setSure(true)}>Discard</button></>}
      </div>
    </section>
  );
}

function describe(c: Change): string {
  if (c.kind === "addItem") return "New item";
  if (c.kind === "addPhoto") return "A photo";
  if (c.kind === "removePhoto") return "Removing a photo";
  const { rating, note, notCheckedReason } = c.edit;
  return [rating && `${rating} ${ratingWord(rating)}`, notCheckedReason && `Couldn’t check: ${notCheckedReason}`, note && `“${note}”`].filter(Boolean).join(" · ") || "A cleared entry";
}
