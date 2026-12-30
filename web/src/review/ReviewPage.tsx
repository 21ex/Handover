import type { ReactNode } from "react";
import { summarize } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { day, fromTo } from "../desk/format.ts";
import { Header } from "../desk/Header.tsx";
import { Lost } from "../desk/Page.tsx";
import { PhotoViewer } from "../desk/Photos.tsx";
import { Board, Frame, Go, Icon, Messages, usePhone } from "../kit/index.tsx";
import { go as goTo } from "../router.ts";
import { useInspection } from "../store.ts";
import { Busy } from "../ui.tsx";
import { goFor } from "./act.ts";
import { ItemView } from "./Item.tsx";
import { isUnsaved, reasonShown } from "./kept.ts";
import { ListPage, ListPane } from "./List.tsx";
import { nextUndecided, stepFrom } from "./order.ts";
import { Plain } from "./parts.tsx";
import { useReview } from "./useReview.ts";
import { progressOf, wholeBoard } from "./words.ts";

/** What changed: the list, and one open item with its own address. A phone shows one or the other. */
export function ReviewPage({ id, itemId }: { id: string; itemId: string }) {
  const { inspection, error } = useInspection(id);
  const phone = usePhone();
  if (inspection) return <Changes key={id} inspection={inspection} itemId={itemId} stale={error} phone={phone} />;
  return <Outside phone={phone} inspection={null} className="k-plain">{error ? <Lost why={error} /> : <p className="k-wait"><Busy>Opening the inspection</Busy></p>}</Outside>;
}

/** The frame around the page. It is DeskPage's, but here the list and the board share what is open, chosen and typed. */
function Outside({ phone, inspection, list, alone, bar, stale, className, children }: { phone: boolean; inspection: Inspection | null; list?: ReactNode; alone?: boolean; bar?: ReactNode; stale?: string; className: string; children: ReactNode }) {
  const old = stale && <p className="k-stale" role="status"><Icon name="info" />{stale} What you see here may be out of date.</p>;
  return (
    <>
      <Frame head={<Header inspection={inspection} current="review" bar={bar} />} list={phone ? undefined : list}>
        {alone ? <main id="main" className={`k-alone ${className}`} tabIndex={-1}>{old}{children}</main> : <Board className={className}>{phone && old}{children}</Board>}
        {!phone && old}
      </Frame>
      <Messages />
    </>
  );
}

function Changes({ inspection, itemId, stale, phone }: { inspection: Inspection; itemId: string; stale: string; phone: boolean }) {
  const { items, id } = inspection;
  const { ai, finished, groups, order, item, openId, open, toList, saving, choiceOf, chosen, say, slow, cell, press, retry, choose, undo, inTime, typed, typeReason, saveReason, reasonFor, setReasonFor, cleared, done, ask, photo, setPhoto, touched } = useReview({ inspection, itemId, phone });

  /* ---- The screen ---- */

  const others = done.filter((x) => x !== openId);
  const failedId = [...saving].find(([x, s]) => x !== openId && s.state === "failed")?.[0];
  const otherItem = items.find((i) => i.id === (failedId ?? others.findLast((x) => items.some((i) => i.id === x && i.decision))));
  const now = item && !finished ? saving.get(item.id) : undefined;
  const text = item ? reasonShown(typed[item.id], now?.want?.note ?? item.decision?.note) : "";

  const view = item && say && cell && (
    <ItemView
      key={item.id} inspection={inspection} item={item} ai={ai} say={say} slow={slow} chosen={chosen} save={now ? { state: now.state, problem: now.problem } : null} go={cell} onGo={press} phone={phone}
      onPick={(label) => { touched(); inTime(() => choose(item, label)); }} onUndo={() => undo(item)}
      other={otherItem ? { item: otherItem, label: choiceOf(otherItem)?.label ?? null, failed: Boolean(failedId), onUndo: () => (failedId ? retry(otherItem) : undo(otherItem)) } : null}
      reason={{ text, unsaved: isUnsaved(typed[item.id], item.decision?.note), open: typed[item.id] !== undefined || reasonFor.itemId === item.id, focus: reasonFor.itemId === item.id ? reasonFor.focus : 0 }}
      onReason={{ write: (t) => typeReason(item.id, t), done: () => { saveReason(item.id); setReasonFor((r) => (r.itemId === item.id ? { itemId: "", focus: 0 } : r)); }, open: () => setReasonFor({ itemId: item.id, focus: performance.now() }) }}
      cleared={cleared[item.id] ?? ""} ask={{ run: () => void ask.ask(), busy: ask.busy, problem: ask.problem }} onPhoto={setPhoto}
    />
  );
  const viewer = item && photo && <PhotoViewer item={item} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: photo }} onClose={() => setPhoto(null)} />;

  if (phone && item) {
    const p = progressOf(items);
    return (
      <>
        <Outside phone inspection={inspection} stale={stale} className="rv-mi" bar={<><button type="button" className="k-back" onClick={toList}><Icon name="back" />All changes</button><p className="k-2">{p.text}</p></>}>
          <div onPointerDown={touched}>{view}</div>
        </Outside>
        {viewer}
      </>
    );
  }
  const whole = !item && (summarize(items).toDecide === 0 || !phone) && <WholeBoard inspection={inspection} phone={phone} />;
  if (phone) {
    const next = nextUndecided(order, "");
    const cellNext = next && goFor({ inspection, order, item: next, say: { state: "none" }, chosen: true, failed: false, finished: false, aiReady: false, slow: false });
    return (
      <Outside phone alone inspection={inspection} stale={stale} className="rv-m">
        <ListPage inspection={inspection} groups={groups} openId="" ai={ai} choiceOf={choiceOf} onOpen={open} />
        {whole}
        {next && cellNext && !finished ? <div className="k-foot rv-m-foot"><Go kind="next" name={`Next: ${next.name}`} about={<Plain>{`${next.room}, ${fromTo(next)}`}</Plain>} icon="next" onPress={() => open(next)} /></div>
          : !whole && <div className="k-foot rv-m-foot"><Go kind="next" name="Go to the report" icon="next" onPress={() => goTo(`/i/${id}/report`)} /></div>}
      </Outside>
    );
  }
  return (
    <>
      <Outside phone={false} inspection={inspection} stale={stale} className="rv-main" list={<ListPane inspection={inspection} groups={groups} openId={openId} ai={ai} choiceOf={choiceOf} onOpen={open} onStep={(by) => { const to = stepFrom(order, openId, by); if (to) open(to); }} />}>
        <div className="rv-board" onPointerDown={touched}>{view ?? whole}</div>
      </Outside>
      {viewer}
    </>
  );
}

/** The whole board when no item needs a person. */
function WholeBoard({ inspection, phone }: { inspection: Inspection; phone: boolean }) {
  const w = wholeBoard(inspection);
  const s = summarize(inspection.items);
  const start = s.entered === 0;
  const rooms = new Set(inspection.items.map((i) => i.room)).size;
  const rated = inspection.items.filter((i) => i.moveIn.rating !== null).length;
  const pictured = inspection.items.filter((i) => i.moveIn.photos.length).length;
  const first = inspection.rooms.find((r) => inspection.items.some((i) => i.room === r)) ?? "";
  const way = w.go === "report" ? { name: "Go to the report", about: s.toDecide ? `${s.decided} of ${s.toDecide} decided` : "Every item is entered", to: `/i/${inspection.id}/report` }
    : { name: start ? "Start the walk" : "Open the walk", about: start && first ? `${first} is first` : "To add or change a rating", to: `/i/${inspection.id}/walk` };
  const go = <Go kind="next" name={way.name} about={way.about} icon="next" to={way.to} />;
  const Title = phone ? "h2" : "h1";
  return (
    <section className="rv-whole" aria-label={w.title}>
      <Title id="rv-name" tabIndex={-1}>{w.title}</Title>
      {start && <p className="k-2">{s.total} {s.total === 1 ? "item" : "items"} in {rooms} {rooms === 1 ? "room" : "rooms"}</p>}
      {start && !phone && (
        <div className="rv-ev">
          <div className="rv-pair">
            <div className="k-shot" data-words="big"><p>{rated} of {s.total} {s.total === 1 ? "item has" : "items have"} a rating</p>{pictured > 0 && <span className="k-shot-foot">{pictured} {pictured === 1 ? "has" : "have"} a photo</span>}</div>
            <div className="k-shot" data-words="big"><p>Nobody has looked yet</p></div>
          </div>
          <div className="rv-caps">
            <div><p><span className="k-rating">Move-in</span><small>{day(inspection.moveInDate)}</small></p></div>
            <div><p><span className="k-rating">Move-out</span><small>{day(inspection.moveOutDate)}</small></p></div>
          </div>
        </div>
      )}
      <div className="rv-whole-lines">{w.lines.map((l, n) => <p key={n}><Plain>{l}</Plain></p>)}</div>
      <div className="rv-whole-go">{go}</div>
    </section>
  );
}
