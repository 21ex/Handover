import { useEffect, useRef, useState } from "react";
import { changeOf, needsDecision, nextStepForGap, whyNotComparable } from "../../../shared/compare.ts";
import { markOf } from "../../../shared/map.ts";
import { TRADES, type Health, type Inspection, type Item, type Label, type Side, type Trade, type When } from "../../../shared/types.ts";
import { ageText, ratingText } from "../desk/format.ts";
import { Problem, useAct } from "../desk/Page.tsx";
import { AddPhoto } from "../desk/Photos.tsx";
import { AiTag, ChoiceTiles, Glyph, PhotoPair, RatingDot, UnsafeTag } from "../kit/index.tsx";
import { canBeNothing } from "../review/act.ts";
import { sayFor } from "../review/suggest.ts";
import { actions } from "../store.ts";
import { Link } from "../ui.tsx";
import { paths } from "../walk/where.ts";
import { changeName } from "./data.ts";

/** Everything about one item, beside the map or the table: both photos, what was written, what AI said, and the label a person gives it. */
export function Inspector({ inspection, item, ai, onClose }: { inspection: Inspection; item: Item; ai: Health["ai"] | null; onClose?: () => void }) {
  const { id } = inspection;
  const done = Boolean(inspection.finishedAt);
  const { act, busy, problem } = useAct();
  const [saving, setSaving] = useState<Label | null>(null);
  const say = sayFor(item, ai);
  const change = changeOf(item);
  const deciding = needsDecision(item);
  const suggested = say.state === "agree" ? say.label : item.decision?.suggested ?? null;
  const decide = (label: Label | null) => {
    setSaving(label);
    void act(() => actions.decide(id, item.id, label, item.decision?.note ?? "")).then(() => setSaving(null));
  };
  const add = (when: When) => <AddPhoto inspectionId={id} item={item} when={when} className="d-add"><Glyph name="camera" /><span>Add photo</span></AddPhoto>;

  return (
    <article className="d-card d-item" aria-label={item.name}>
      <header>
        <div><h2>{item.name}</h2><p>{item.room} · item {item.number}{item.ageAtMoveIn && ` · ${ageText(item.ageAtMoveIn)}`}</p></div>
        {onClose && <button type="button" className="d-icon" aria-label={`Close ${item.name}`} title="Close" onClick={onClose}><Glyph name="close" />Close</button>}
      </header>
      <div className="d-item-pics">
        <PhotoPair
          key={item.id} item={item} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }}
          missing={done ? undefined : { ...(item.moveIn.photos.length ? {} : { moveIn: add("moveIn") }), ...(item.moveOut.photos.length ? {} : { moveOut: add("moveOut") }) }}
          onRemove={done ? undefined : (_, p) => actions.removePhoto(id, item.id, p.id)}
        />
      </div>
      <dl className="d-was">
        <Then name="Move-in" side={item.moveIn} />
        <Then name="Move-out" side={item.moveOut} why={item.moveOut.notCheckedReason || (change === "to_do" ? "Not checked yet" : "")} />
      </dl>
      {change === "cannot_compare" && <p className="d-gap"><b>Can’t be compared.</b> {whyNotComparable(item)} {nextStepForGap(item)}</p>}
      {!deciding && change !== "cannot_compare" && change !== "to_do" && <p className="d-gap"><b>{changeName(change)}.</b> No label needed.</p>}

      {deciding && (
        <section className="d-decide" aria-label="Label">
          {say.state === "agree" || say.state === "unsure" ? (
            <div className="d-said">
              <AiTag label={say.state === "agree" ? say.label : null} />
              <p>{say.s.reason}</p>
              {(say.s.evidence.length > 0 || say.s.checkNext) && (
                <details><summary>What it went by</summary>
                  {say.s.evidence.map((e, n) => <p key={n}><small>{e.when === "moveIn" ? "Move-in note" : "Move-out note"}</small> “{e.quote}”</p>)}
                  {say.s.checkNext && <p><small>To be sure</small> {say.s.checkNext}</p>}
                </details>
              )}
            </div>
          ) : say.state === "waiting" ? <p className="d-dim" role="status">AI is reading the notes</p> : say.state === "failed" && !done ? <button type="button" className="d-text" onClick={() => void act(() => actions.suggest(id, item.id))}>Ask AI again</button> : null}
          <ChoiceTiles chosen={item.decision?.label ?? null} decided={item.decision !== null} suggested={suggested} saving={busy ? saving : null} disabled={done || busy} onPick={decide} />
          {!done && canBeNothing(item) && <button type="button" className="d-text" aria-pressed={item.decision !== null && item.decision.label === null} disabled={busy} onClick={() => decide(null)}>Nothing new</button>}
          {item.decision && <Reason key={item.id} id={id} item={item} done={done} />}
          {item.decision && !done && <button type="button" className="d-text" disabled={busy} onClick={() => void act(() => actions.undecide(id, item.id))}><Glyph name="undo" />Clear the label</button>}
        </section>
      )}
      <Problem>{problem}</Problem>
      <footer>
        {item.moveOut.rating !== null && (item.moveOut.rating <= 2 || item.decision?.label === "maintenance") && (
          <label className="d-select"><span className="sr-only">Who does the work</span>
            <select value={item.trade ?? ""} disabled={done} onChange={(e) => void act(() => actions.setTrade(id, item.id, e.target.value as Trade))}>
              {item.trade === null && <option value="">Pick a trade</option>}
              {TRADES.map((t) => <option key={t.value} value={t.value}>{t.name}</option>)}
            </select>
          </label>
        )}
        {!done && <Link className="d-btn" to={paths.item(id, item)}><Glyph name="pencil" />{change === "to_do" ? "Rate it" : "Change the rating"}</Link>}
        {!done && item.spot && markOf(item) && <button type="button" className="d-btn" disabled={busy} onClick={() => void act(() => actions.setSpot(id, item.id, null))}><Glyph name="undo" />Put the mark back</button>}
      </footer>
    </article>
  );
}

const Then = ({ name, side, why }: { name: string; side: Side; why?: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>{side.rating === 1 ? <UnsafeTag>1 Unsafe</UnsafeTag> : <span className="d-rate"><RatingDot rating={side.rating} /><b aria-hidden>{side.rating === null ? "Not rated" : ratingText(side.rating).slice(2)}</b></span>}
      {(side.note || why) && <p dir="auto">{side.note || why}</p>}</dd>
  </div>
);

/** Why this label. Saved when the box is left. */
function Reason({ id, item, done }: { id: string; item: Item; done: boolean }) {
  const saved = item.decision!.note;
  const [text, setText] = useState(saved);
  const { act, problem } = useAct();
  const seen = useRef(saved);
  useEffect(() => { if (seen.current !== saved) { seen.current = saved; setText(saved); } }, [saved]);
  if (done) return saved ? <p className="d-gap"><b>Reason.</b> {saved}</p> : null;
  return (
    <>
      <label className="d-reason"><span className="sr-only">Reason</span>
        <textarea rows={2} placeholder="Add a reason" maxLength={240} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text.trim() !== saved) void act(() => actions.decide(id, item.id, item.decision!.label, text.trim())); }} />
      </label>
      <Problem>{problem}</Problem>
    </>
  );
}
