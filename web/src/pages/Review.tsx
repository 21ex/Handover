import { useEffect, useMemo, useRef, useState } from "react";
import { canFinish, changeOf, hiddenMark, isDecided, isUnsafe, needsDecision, plural, summarize } from "../../../shared/compare.ts";
import { LABELS, labelName, type Health, type Inspection, type Item, type When } from "../../../shared/types.ts";
import { fromTo, list, ratingText } from "../desk/format.ts";
import { ItemCard, type CardKeys } from "../desk/ItemCard.tsx";
import { DeskPage, useHealth } from "../desk/Page.tsx";
import { PhotoViewer } from "../desk/Photos.tsx";
import { Link } from "../ui.tsx";

export default function Review({ id, room: itemId = "" }: { id: string; room?: string }) {
  const health = useHealth();
  return <DeskPage id={id} current="review" title="What changed">{(inspection) => <Changes inspection={inspection} ai={health?.ai ?? null} opened={itemId} />}</DeskPage>;
}

interface Section { key: string; title: string; about?: string; items: Item[] }

/** Unsafe, then marks the ratings miss, then every other change by room, then what can't be compared, then better. */
function sectionsOf(inspection: Inspection): { sections: Section[]; unchanged: Item[]; toDo: Item[] } {
  const placed = new Set<string>();
  const take = (test: (i: Item) => boolean) => inspection.items
    .filter((i) => !placed.has(i.id) && changeOf(i) !== "to_do" && test(i))
    .sort((a, b) => inspection.rooms.indexOf(a.room) - inspection.rooms.indexOf(b.room) || a.number - b.number)
    .map((i) => { placed.add(i.id); return i; });
  const rooms = [...new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)])];
  const sections: Section[] = [
    { key: "unsafe", title: "Unsafe", about: "Rated 1 at move-out. Deal with these first.", items: take(isUnsafe) },
    { key: "marks", title: "Same rating, but the note describes something new", about: "The ratings alone would miss these.", items: take(hiddenMark) },
    ...rooms.map((room) => ({ key: `room-${room}`, title: room, items: take((i) => i.room === room && changeOf(i) === "worse") })),
    { key: "read", title: "The rating held, but there’s a note to read", about: "Nothing has compared these notes yet. Say if any of them describe something new.", items: take(needsDecision) },
    { key: "gaps", title: "Can’t be compared", about: "A rating is missing, so these get no label.", items: take((i) => changeOf(i) === "cannot_compare") },
    { key: "better", title: "Got better", items: take((i) => changeOf(i) === "better") },
  ];
  return { sections: sections.filter((s) => s.items.length > 0), unchanged: take(() => true), toDo: inspection.items.filter((i) => changeOf(i) === "to_do") };
}

function Changes({ inspection, ai, opened }: { inspection: Inspection; ai: Health["ai"] | null; opened: string }) {
  const s = summarize(inspection.items);
  const { sections, unchanged, toDo } = useMemo(() => sectionsOf(inspection), [inspection]);
  const order = sections.flatMap((x) => x.items);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ itemId: string; when: When } | null>(null);
  const [said, setSaid] = useState("");
  const keys = useRef(new Map<string, CardKeys>()).current;
  const left = s.toDecide - s.decided;
  const walking = s.entered < s.total;

  const goTo = (id: string, jump = false) => {
    if (!order.some((i) => i.id === id)) return;
    setCurrentId(id);
    const card = document.getElementById(`item-${id}`);
    card?.scrollIntoView({ block: "start", behavior: jump || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    card?.focus({ preventScroll: true });
  };
  const nextOpen = () => {
    const from = order.findIndex((i) => i.id === currentId);
    const rest = [...order.slice(from + 1), ...order.slice(0, from + 1)];
    const next = rest.find((i) => needsDecision(i) && !isDecided(i));
    if (next) goTo(next.id);
  };

  // The address can name an item, as the links on the Report page do. An unknown one opens the page as usual.
  useEffect(() => { if (opened) goTo(opened, true); }, [opened]);

  // Keep the current item in view in the side list, without moving the page.
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = rail.current;
    const row = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !row) return;
    const above = row.offsetTop - box.offsetTop - 40;
    const below = row.offsetTop - box.offsetTop + row.offsetHeight + 40 - box.clientHeight;
    if (above < box.scrollTop) box.scrollTop = above;
    else if (below > box.scrollTop) box.scrollTop = below;
  }, [currentId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || photo) return;
      const on = e.target as HTMLElement;
      if (on.closest("input, textarea, select, dialog")) return;
      const inCard = on.closest(".item");
      const arrow = inCard && (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0);
      const step = e.key === "j" ? 1 : e.key === "k" ? -1 : arrow || 0;
      if (step) {
        const now = order.findIndex((i) => i.id === currentId);
        const to = order[now < 0 ? 0 : Math.min(order.length - 1, Math.max(0, now + step))];
        if (to) { e.preventDefault(); goTo(to.id); }
        return;
      }
      if (!currentId || e.repeat) return;
      const card = keys.get(currentId);
      const label = LABELS[Number(e.key) - 1];
      if (label && /^[1-3]$/.test(e.key)) card?.choose(label.value);
      else if (e.key === "0") card?.choose(null);
      else if (e.key === "Enter" && !on.closest("button, a, summary")) {
        e.preventDefault();
        if (card && !card.agree()) setSaid("There’s no single suggestion to agree with here. Press 1, 2 or 3 to choose.");
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (s.entered === 0) return (
    <div className="blank">
      <h1>Nothing walked yet</h1>
      <p className="muted">Once someone starts the walk, each change shows up here as it’s entered. You can leave this page open.</p>
      <Link to={`/i/${inspection.id}/walk`} className="btn primary">Start the walk</Link>
    </div>
  );

  // Kept together with non-breaking spaces, so a number never ends a line without its words.
  const others = [s.better && `${s.better} got better`, s.same && `${s.same} same rating`, s.cannotCompare && `${s.cannotCompare} can’t be compared`].filter((x): x is string => Boolean(x)).map((x) => x.replaceAll(" ", "\u00a0"));
  const marks = inspection.items.filter(hiddenMark);
  const reading = inspection.items.filter((i) => needsDecision(i) && changeOf(i) !== "worse" && !hiddenMark(i) && !isDecided(i)).length;
  const viewed = photo && inspection.items.find((i) => i.id === photo.itemId);

  return (
    <>
      <div className="lead">
        <div>
          <h1 className="counts">
            {walking ? `${s.entered} of ${s.total} items walked so far.` : `${s.total} ${plural(s.total, "item")}.`}{" "}
            {s.worse}&nbsp;got&nbsp;worse{others.length > 0 ? "," : "."} {others.length > 0 && <span>{others.join(", ")}.</span>}
          </h1>
          <p className="lead-line">
            {marks.length > 0
              ? marks.length === 1
                ? <>The ratings miss one more. {marks[0]!.name} kept its rating, but the note may describe something new.</>
                : <>The ratings miss {marks.length} more. {marks.length <= 3 ? list(marks.map((m) => m.name)) : "They"} kept their ratings, but the notes may describe something new.</>
              : reading > 0 ? `${reading} more kept ${reading === 1 ? "its" : "their"} rating but ${reading === 1 ? "has a note" : "have notes"} to read.`
              : "No note describes a new mark that the ratings missed."}
          </p>
          {ai && !ai.ready && <p className="lead-line">No suggested labels for now. {ai.why} Everything else works.</p>}
        </div>
        <p className="need" aria-live="polite">{left === 0 ? "Nothing needs you" : <><b>{left}</b> {left === 1 ? "needs you" : "need you"}</>}</p>
      </div>

      <div className="review">
        <aside className="rail" aria-label="Progress and list of changes">
          <Progress inspection={inspection} decided={s.decided} total={s.toDecide} onNext={nextOpen} />
          <nav ref={rail} className="rail-list" aria-label="Changes">
            {sections.map((sec) => (
              <div key={sec.key}>
                <p className="rail-head">{sec.title}</p>
                {sec.items.map((i) => (
                  <button key={i.id} type="button" aria-current={i.id === currentId || undefined} onClick={() => goTo(i.id)}>
                    <b>{i.name}</b>
                    <span>{needsDecision(i) && (i.decision ? <>{i.decision.label ? labelName(i.decision.label) : "Nothing new"} · </> : <><strong>To decide</strong> · </>)}{fromTo(i)}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <div className="stream">
          <p className="keys small muted"><kbd>J</kbd> <kbd>K</kbd> next and previous <span>·</span> <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> choose a label <span>·</span> <kbd>0</kbd> nothing new {ai?.ready !== false && <><span>·</span> <kbd>Enter</kbd> agree</>}</p>
          {sections.map((sec) => (
            <section key={sec.key} aria-labelledby={`sec-${sec.key}`}>
              <div className="sec-head">
                <h2 id={`sec-${sec.key}`}>{sec.title}</h2>
                {sec.about && <p className="muted">{sec.about}</p>}
              </div>
              {sec.items.map((i) => (
                <ItemCard key={i.id} inspection={inspection} item={i} ai={ai} keys={keys} current={i.id === currentId} onCurrent={() => setCurrentId(i.id)} onPhoto={(when) => setPhoto({ itemId: i.id, when })}
                  onDecided={(text) => setSaid(`${text} ${Math.max(0, left - (i.decision ? 0 : 1))} left to decide.`)} />
              ))}
            </section>
          ))}

          {unchanged.length > 0 && (
            <details className="same">
              <summary><h2>{unchanged.length} {plural(unchanged.length, "item")} unchanged</h2><span className="muted">Same rating, and nothing new in the notes</span></summary>
              <ul>
                {unchanged.map((i) => (
                  <li key={i.id}>
                    <div><b>{i.name}</b><span className="muted">{i.room}</span></div>
                    <span>{ratingText(i.moveOut.rating)}</span>
                    <div className="muted">
                      {i.moveOut.note || "No note"}
                      {i.suggestion?.mark === "already_there" && <span>AI compared the notes: {i.suggestion.reason}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {toDo.length > 0 && (
            <div className="todo">
              <div><h2>{toDo.length} {plural(toDo.length, "item")} not walked yet</h2><p className="muted">{[...new Set(toDo.map((i) => i.room))].join(", ")}. They appear here as they’re entered.</p></div>
              <Link to={`/i/${inspection.id}/walk`} className="btn">Open the walk</Link>
            </div>
          )}
          <NextStep inspection={inspection} />
        </div>
      </div>

      <p className="toast" role="status" data-on={said.startsWith("There’s no") || undefined} key={said}>{said}</p>
      {photo && viewed && <PhotoViewer item={viewed} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: photo.when }} onClose={() => setPhoto(null)} />}
    </>
  );
}

function Progress({ inspection, decided, total, onNext }: { inspection: Inspection; decided: number; total: number; onNext: () => void }) {
  const done = canFinish(inspection).ok;
  return (
    <div className="progress">
      <p><b>{decided} of {total}</b> decided</p>
      <div className="bar" role="progressbar" aria-label="Changes decided" aria-valuemin={0} aria-valuemax={total} aria-valuenow={decided}><span style={{ transform: `scaleX(${total ? decided / total : 0})` }} /></div>
      {done ? <Link to={`/i/${inspection.id}/report`} className="btn primary">Go to the report</Link>
        : decided < total ? <button type="button" className="btn" onClick={onNext}>Next to decide</button>
        : <Link to={`/i/${inspection.id}/walk`} className="btn">Finish the walk</Link>}
    </div>
  );
}

function NextStep({ inspection }: { inspection: Inspection }) {
  const { ok } = canFinish(inspection);
  if (!ok) return null;
  return (
    <div className="next">
      <div><h2>Every change has a decision</h2><p>Next, read the report through and save it.</p></div>
      <div>
        <Link to={`/i/${inspection.id}/report`} className="btn primary">Go to the report</Link>
        <Link to={`/i/${inspection.id}/fix`} className="btn">See the fix list</Link>
      </div>
    </div>
  );
}
