import { useRef, useState } from "react";
import { summarize } from "../../../shared/compare.ts";
import type { Inspection, When } from "../../../shared/types.ts";
import { lightOf, lightOfAll } from "../art/index.tsx";
import { LostScreen } from "../desk/Page.tsx";
import { PhotoViewer } from "../desk/Photos.tsx";
import { MenuSheet, RoundButton, Screen, SheetRow, TopBar, useWide, WaitScreen } from "../kit/index.tsx";
import { STEPS } from "../steps.tsx";
import { photoUrl, useInspection } from "../store.ts";
import { paths } from "../walk/where.ts";
import { End, roomsOf } from "./End.tsx";
import { ItemView, lineOf } from "./Item.tsx";
import { reasonShown } from "./kept.ts";
import { List, ListSheet, listTitle } from "./List.tsx";
import { AiSheet, LabelsSheet, NotesSheet, NoteSheet } from "./Sheets.tsx";
import { useReview } from "./useReview.ts";
import { progressOf } from "./words.ts";

/** What changed: one item at a time, each with its own address, and the last screen once every change has a decision. */
export function ReviewPage({ id, itemId }: { id: string; itemId: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Changes key={id} inspection={inspection} itemId={itemId} stale={error} />;
  if (!error) return <WaitScreen />;
  return <LostScreen why={error} />;
}

type Open = "list" | "ai" | "note" | "notes" | "menu" | "labels" | null;

/** Closes the open sheet the way its own close button does. */
const closeSheet = () => void document.querySelector("dialog.g-sheet")?.dispatchEvent(new Event("cancel", { cancelable: true }));

/** Runs something once an open sheet has taken its own step off the history, so that Back still leaves the page. */
function afterSheet(run: () => void) {
  let done = false;
  const now = () => { if (done) return; done = true; clearTimeout(t); removeEventListener("popstate", now); setTimeout(run); };
  const t = setTimeout(now, 200);
  addEventListener("popstate", now);
}

function Changes({ inspection, itemId, stale }: { inspection: Inspection; itemId: string; stale: string }) {
  const wide = useWide();
  const { items, id } = inspection;
  const r = useReview({ inspection, itemId, wide });
  const { ai, finished, groups, item, openId, saving, choiceOf, chosen, say, slow, way } = r;

  /* ---- Sheets: one at a time ---- */
  const [sheet, setSheet] = useState<Open>(null);
  const then = useRef<(() => void) | null>(null);
  const closed = () => {
    setSheet(null);
    const run = then.current;
    then.current = null;
    if (run) afterSheet(run);
  };

  const failedId = finished ? undefined : [...saving].find(([x, s]) => x !== openId && s.state === "failed")?.[0];
  const failed = items.find((i) => i.id === failedId);
  const now = item && !finished ? saving.get(item.id) : undefined;
  const text = item ? reasonShown(r.typed[item.id], now?.want?.note ?? item.decision?.note) : "";
  const progress = progressOf(items);
  const list = { inspection, groups, openId, choiceOf };
  const line = item && say ? lineOf({ say, chosen, slow }, finished) : null;

  const shot = item && (item.moveOut.photos[0] ?? item.moveIn.photos[0]);
  const top = (
    <TopBar
      left={<RoundButton name="Back to the apartment" icon="back" to={`/i/${id}/walk`} />}
      right={<RoundButton name="Menu" icon="more" onPress={() => setSheet("menu")} />}
      title={STEPS.review}
      progress={summarize(items).toDecide > 0 && item ? { done: progress.done, total: progress.total, name: wide ? progress.text : `${progress.text}. All changes`, onOpen: wide ? undefined : () => setSheet("list") } : undefined}
    />
  );
  return (
    <Screen
      className="rv-screen" floor={!item} top={top} light={shot ? photoUrl(shot) : item ? lightOf(item.room, true) : lightOfAll(roomsOf(inspection))} sideName="Changes"
      side={<div className="rv-side"><h2>{listTitle(inspection)}</h2><List {...list} onOpen={(i) => r.open(i)} /></div>}
    >
      {stale && <p className="rv-alert" role="status">{stale} This may be out of date.</p>}
      {failed && <p className="rv-alert" role="alert"><span><b>{failed.name}</b> ({failed.room}) isn’t saved.</span><button type="button" className="rv-text" onClick={() => r.retry(failed)}>Try again</button></p>}
      {item && say && way ? (
        <div className="rv-touch" onPointerDown={r.touched}>
          <ItemView
            inspection={inspection} item={item} say={say} slow={slow} chosen={chosen} way={way} wide={wide}
            save={now ? { state: now.state, problem: now.problem } : null} cleared={r.cleared[item.id] ?? ""}
            onGo={r.press} onPick={(label) => { r.touched(); r.inTime(() => r.choose(item, label)); }} onUndo={() => r.undo(item)}
            note={{ text, focus: r.reasonFor.itemId === item.id ? r.reasonFor.focus : 0, write: (t) => r.typeReason(item.id, t), done: () => r.saveReason(item.id), open: () => setSheet("note") }}
            onPhoto={r.setPhoto} onAi={() => setSheet("ai")} onNotes={() => setSheet("notes")}
          />
        </div>
      ) : <End inspection={inspection} />}

      {sheet === "list" && <ListSheet {...list} onClose={closed} onOpen={(i) => { then.current = () => r.open(i); }} />}
      {sheet === "ai" && item && say && line && (
        <AiSheet
          inspection={inspection} item={item} ai={ai} say={say} line={line} chosen={chosen} slow={slow} onClose={closed}
          ask={{ run: () => void r.ask.ask(), busy: r.ask.busy, problem: r.ask.problem }} onAgree={(label) => { r.touched(); r.choose(item, label); closeSheet(); }}
        />
      )}
      {sheet === "note" && item && <NoteSheet text={text} onWrite={(t) => r.typeReason(item.id, t)} onClose={() => { r.saveReason(item.id); closed(); }} />}
      {sheet === "notes" && item && <NotesSheet item={item} onClose={closed} />}
      {sheet === "labels" && <LabelsSheet keys={wide} onClose={closed} />}
      {sheet === "menu" && <Menu inspection={inspection} walk={item ? paths.item(id, item) : ""} wide={wide} onLabels={() => { then.current = () => setSheet("labels"); }} onClose={closed} />}
      {item && r.photo && <PhotoViewer item={item} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: r.photo as When }} onClose={() => r.setPhoto(null)} />}
    </Screen>
  );
}

/** The other parts of the apartment, and what the labels mean. */
function Menu({ inspection, walk, wide, onLabels, onClose }: { inspection: Inspection; walk: string; wide: boolean; onLabels: () => void; onClose: () => void }) {
  return (
    <MenuSheet inspection={inspection} current="review" onClose={onClose}>
      {walk && !inspection.finishedAt && <SheetRow icon="pencil" to={walk}>Change this rating</SheetRow>}
      <SheetRow icon="info" onPress={() => { onLabels(); closeSheet(); }}>{wide ? "Labels and keys" : "What the labels mean"}</SheetRow>
    </MenuSheet>
  );
}
