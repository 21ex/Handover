import { useEffect, useRef, useState, type ReactNode } from "react";
import { questionFor } from "../../../shared/compare.ts";
import { LABELS, labelName, type Health, type Inspection, type Item, type Label } from "../../../shared/types.ts";
import { Problem, useAct } from "../desk/Page.tsx";
import { GoButton, Sheet } from "../kit/index.tsx";
import { actions } from "../store.ts";
import type { Say } from "./suggest.ts";
import { useAfter } from "./useReview.ts";
import { aiOffLine, alsoLine, heldBack, lowerFirst, readsLine, twoAnswers, type AiLine, type Chosen } from "./words.ts";

/** AI's own sentences get the apostrophes the rest of the page has. */
const Said = ({ children }: { children: string }) => <>{children.replace(/(\p{L})'(\p{L})/gu, "$1’$2")}</>;

/** Everything AI said about one item: why, from which words, what the second read said, and what it saw in the photos. */
export function AiSheet({ inspection, item, ai, say, line, chosen, slow, ask, onAgree, onClose }: {
  inspection: Inspection; item: Item; ai: Health["ai"] | null; say: Say; line: AiLine; chosen: Chosen | null; slow: boolean;
  ask: { run: () => void; busy: boolean; problem: string }; onAgree: (label: Label) => void; onClose: () => void;
}) {
  const [more, setMore] = useState(false);
  const s = say.state === "agree" || say.state === "unsure" ? say.s : null;
  const two = s && twoAnswers(s);
  const finished = Boolean(inspection.finishedAt);
  const canAsk = ai?.ready && !finished && questionFor(item) !== null;
  const facts = s ? [readsLine(s), heldBack(s), alsoLine(s)].filter(Boolean) : [];
  const agree = say.state === "agree" && !chosen && !finished ? say.label : null;
  return (
    <Sheet
      title={line.under ? line.under.replace(/\.$/, "") : line.text} onClose={onClose}
      actions={(agree || canAsk) && <>
        {canAsk && <GoButton quiet icon={null} first="again" busy={ask.busy} onPress={ask.run}>{ask.busy ? "Asking" : "Ask again"}</GoButton>}
        {agree && <GoButton icon="check" onPress={() => onAgree(agree)}>{`Agree: ${labelName(agree).toLowerCase()}`}</GoButton>}
      </>}
    >
      <div className="rv-ai-in">
        {two ? two.map((a, x) => <div key={x}><h3>{x ? "The other read" : "One read"}: {a.said}</h3><p className="rv-reason"><Said>{a.why || "It gave no reason."}</Said></p></div>) : s && <p className="rv-reason"><Said>{s.reason}</Said></p>}
        {say.state === "off" && <p className="rv-reason">{aiOffLine(inspection.items)}</p>}
        {say.state === "failed" && <p className="rv-reason"><Said>{say.why}</Said></p>}
        {say.state === "waiting" && <p className="rv-reason">{slow ? "It’s taking longer than it should." : "It’s comparing both notes."} You can choose without it.</p>}
        {!s && chosen?.suggested && <p className="rv-reason">What it said was for an earlier note or rating.</p>}
        <Photos inspection={inspection} item={item} ai={ai} more={more} />
        {more && s && s.evidence.length > 0 && <div><h3>Words it used</h3>{s.evidence.map((e, x) => <blockquote key={x} dir="auto">“{e.quote}” <small>{e.when === "moveIn" ? "Move-in" : "Move-out"}</small></blockquote>)}</div>}
        {more && facts.length > 0 && <div><h3>How it was checked</h3>{facts.map((f) => <p key={f}><Said>{f}</Said></p>)}</div>}
        {more && s?.checkNext && <div><h3>To be sure</h3><p><Said>{s.checkNext}</Said></p></div>}
        {!more && s && <button type="button" className="rv-text" onClick={() => setMore(true)}>More</button>}
        <Problem>{ask.problem}</Problem>
      </div>
    </Sheet>
  );
}

/** What AI saw in the two photos, and a way to look again. */
function Photos({ inspection, item, ai, more }: { inspection: Inspection; item: Item; ai: Health["ai"] | null; more: boolean }) {
  const { act, busy, problem } = useAct();
  const c = item.photoCheck;
  const ready = ai?.ready === true && !inspection.finishedAt;
  const both = item.moveIn.photos.length > 0 && item.moveOut.photos.length > 0;
  const slow = useAfter(Date.parse(item.updatedAt) + 90_000 - Date.now(), both && !c && ready, item.id);
  if (!both || (!c && !ready)) return null;
  const again = more && ready && (c || slow) && <button type="button" className="rv-text" aria-disabled={busy || undefined} onClick={() => void act(() => actions.checkPhotos(inspection.id, item.id))}>{busy ? "Comparing" : "Compare again"}</button>;
  let found: ReactNode;
  if (!c) found = <p>{slow ? "AI hasn’t compared them yet." : "AI is comparing them."}</p>;
  else if (c.status === "failed") found = <p>{c.mismatch || "AI didn’t compare them. Compare the photos yourself, or ask again."}</p>;
  else found = <>
    {c.sameView !== "yes" && <p>{c.sameView === "no" ? "They don’t show the same view." : "They only partly show the same view."}</p>}
    {c.differences.length > 0 ? <ul>{c.differences.map((d, x) => <li key={x}><Said>{d.what}</Said>{more && d.where && <small> <Said>{d.where}</Said></small>}{!d.alsoInNote && <em>Not in the note</em>}</li>)}</ul> : c.sameView !== "no" && <p>No clear difference.</p>}
    {more && c.mismatch && <p><Said>{c.mismatch}</Said></p>}
    {more && c.checkNext && <p>To be sure: <Said>{lowerFirst(c.checkNext)}</Said></p>}
  </>;
  return <div><h3>In the photos</h3>{found}{again}<Problem>{problem}</Problem></div>;
}

/** A few words about the choice, for the report. Every letter is kept as it is typed. */
export function NoteSheet({ text, onWrite, onClose }: { text: string; onWrite: (text: string) => void; onClose: () => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = box.current!; el.focus(); el.setSelectionRange(el.value.length, el.value.length); }, []);
  return (
    <Sheet title="Why, in a few words" onClose={onClose}>
      {(close) => (
        <form className="rv-note-in" onSubmit={(e) => { e.preventDefault(); close(); }}>
          <textarea
            ref={box} className="field" rows={3} maxLength={240} value={text} dir="auto" aria-label="Why, in a few words" enterKeyHint="done"
            onChange={(e) => onWrite(e.target.value.replace(/\n/g, " "))}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); close(); } }}
          />
          <GoButton submit icon={null}>Save</GoButton>
        </form>
      )}
    </Sheet>
  );
}

/** Both notes in full, for the ones that don't fit. */
export const NotesSheet = ({ item, onClose }: { item: Item; onClose: () => void }) => (
  <Sheet title={item.name} onClose={onClose}>
    <div className="rv-ai-in">
      <div><h3>Move-out</h3><p className="rv-reason rv-full" dir="auto">{item.moveOut.note.trim() || item.moveOut.notCheckedReason.trim() || "No note"}</p></div>
      <div><h3>Move-in</h3><p className="rv-reason rv-full" dir="auto">{item.moveIn.note.trim() || "No note"}</p></div>
    </div>
  </Sheet>
);

const KEYS: [string[], string][] = [[["J", "K"], "Next and previous item"], [["1", "2", "3"], "Normal wear, damage, maintenance"], [["0"], "Nothing new here"], [["Enter"], "Agree with AI, then go on"]];

/** What the three labels mean, and on a desk the keys that choose them. */
export const LabelsSheet = ({ keys, onClose }: { keys: boolean; onClose: () => void }) => (
  <Sheet title={keys ? "Labels and keys" : "What the labels mean"} onClose={onClose}>
    <dl className="rv-mean">{LABELS.map((l) => <div key={l.value}><dt>{l.name}</dt><dd>{l.meaning}</dd></div>)}</dl>
    {keys && <dl className="rv-keys">{KEYS.map(([k, what]) => <div key={what}><dt>{k.map((x) => <kbd key={x}>{x}</kbd>)}</dt><dd>{what}</dd></div>)}</dl>}
  </Sheet>
);
