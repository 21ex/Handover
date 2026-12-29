import { useEffect, useState } from "react";
import { plural } from "../../../shared/compare.ts";
import type { Health, Inspection } from "../../../shared/types.ts";
import { actions, useSignal } from "../store.ts";
import { Busy, Link, ratingWord } from "../ui.tsx";
import { Mic } from "./icons.tsx";
import { RatingButtons, Screen, TextBox } from "./parts.tsx";
import { useSpeech } from "./speech.ts";
import { changeTalk, clearTalk, hasWords, joinNotes, saveRows, sortWords, useTalk, type Row, type Talk } from "./talk.ts";
import { isDone, moveOn, paths, type RoomInfo } from "./where.ts";

/** Say or type the whole room in any order, then check the list made from it. Nothing is saved until the person says so. */
export function TalkScreen({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const talk = useTalk(inspection.id, room.name);
  if (talk.rows) return <Proposed inspection={inspection} room={room} talk={talk} rows={talk.rows} />;
  return <Listen inspection={inspection} room={room} talk={talk} />;
}

function Listen({ inspection, room, talk }: { inspection: Inspection; room: RoomInfo; talk: Talk }) {
  const { id } = inspection;
  const signal = useSignal();
  const ai = useAi(signal);
  const set = (part: Partial<Talk>) => changeTalk(id, room.name, part);
  const speech = useSpeech((words) => set({ words }));
  const list = paths.room(id, room.name, "list");
  const sort = () => void sortWords(id, room.name);
  const off = ai !== null && !ai.ready;
  const some = talk.words.trim().length > 0;
  const firstLeft = room.items.find((i) => !isDone(i)) ?? room.items[0]!;

  const stop = async () => {
    await speech.stop(() => hasWords(id, room.name));
    if (!off) sort();
  };
  const talkButton = <button type="button" className={`btn ${some ? "w-prev" : "primary w-next"}`} onClick={() => speech.start(talk.words)}><Mic />{some ? "Say more" : "Start talking"}</button>;

  return (
    <Screen id={id} back={{ label: "Back to the room", to: list }} title={room.name} under={<span>Talk through the room</span>}
      bar={talk.waiting ? <button type="button" className="btn big" onClick={() => set({ waiting: false })}>Change the words</button>
        : speech.listening ? <button type="button" className="btn primary big" onClick={() => void stop()}>{off ? "Stop" : "Stop and make the list"}</button>
        : off ? <Link to={paths.item(id, firstLeft)} className="btn primary big">Go item by item</Link>
        : <>{speech.supported && talkButton}{(some || !speech.supported) && <button type="button" className="btn primary w-next" disabled={!some} onClick={sort}>Make the list</button>}</>}>
      <div className="w-lead">
        <h1>{off ? "AI is off, so this can’t be used" : speech.listening ? "Listening" : speech.supported ? "Say what you see, in any order" : "Say or type what you see, in any order"}</h1>
        <p className="muted">{off ? "It sorts what you say into items, and that needs AI. Go item by item instead. Everything else works the same."
          : "Name each item, how it looks and a rating from 5, excellent, to 1, unsafe. You check the list before anything is saved."}</p>
      </div>
      {(speech.problem || talk.problem) && <p className="w-ask" role="alert">{talk.problem || speech.problem}</p>}
      {talk.waiting ? (
        <div className="w-wait card">
          {signal ? <Busy>Sorting your words into items</Busy> : <p>No signal. Your words are saved on this phone and will be sorted when signal returns. You can carry on with the walk.</p>}
          <p className="muted">{talk.words}</p>
        </div>
      ) : (!off || some) && (
        <TextBox id="words" rows={5} label={speech.listening ? "What you’re saying" : speech.supported ? "Your words" : "To speak, tap here and use the microphone on your keyboard"} value={talk.words} maxLength={10_000}
          onChange={(words) => set({ words, problem: "" })}
          placeholder={speech.supported ? "Words show up here. You can also type or paste." : "You can also type or paste."} />
      )}
      {!off && <p className="small muted">In this room: {room.items.map((i) => i.name).join(" · ")}</p>}
    </Screen>
  );
}

function Proposed({ inspection, room, talk, rows }: { inspection: Inspection; room: RoomInfo; talk: Talk; rows: Row[] }) {
  const { id } = inspection;
  const list = paths.room(id, room.name, "list");
  const set = (next: Partial<Talk>) => changeTalk(id, room.name, next);
  const change = (itemId: string, part: Partial<Row>) => set({ rows: rows.map((r) => (r.itemId === itemId ? { ...r, ...part } : r)) });
  const used = rows.filter((r) => r.use);
  const unrated = used.filter((r) => !r.rating).length;
  const names = new Map(room.items.map((i) => [i.id, i.name]));
  const quiet = room.items.filter((i) => !rows.some((r) => r.itemId === i.id));

  const save = () => {
    saveRows(id, room.name, rows);
    return moveOn(list, { replace: true });
  };
  /** Words that matched nothing can still be put in an item's note by hand. */
  const place = (text: string, itemId: string) => {
    const has = rows.find((r) => r.itemId === itemId);
    const note = joinNotes(has?.note ?? room.items.find((i) => i.id === itemId)?.moveOut.note ?? "", text);
    set({
      leftover: talk.leftover.filter((l) => l !== text),
      rows: has ? rows.map((r) => (r === has ? { ...r, note, use: true } : r)) : [...rows, { itemId, use: true, rating: null, suggested: null, note, quote: text }],
    });
  };

  return (
    <Screen id={id} back={{ label: "Back to the room", to: list }} title={room.name} under={<span>Check the list</span>}
      bar={<>
        <button type="button" className="btn w-prev" onClick={() => set({ rows: null, waiting: false })}>Change words</button>
        <button type="button" className="btn primary w-next" disabled={!used.length} onClick={() => void save()}>Save {used.length} {plural(used.length, "item")}</button>
      </>}>
      <div className="w-lead">
        <h1>{rows.length ? "Is this right?" : "No items matched"}</h1>
        <p className="muted">
          {!rows.length ? "Your words are below. Put them with an item, or change them and try again."
            : unrated ? `${unrated} ${plural(unrated, "item")} without a rating from you. Tap one, or save just the note and rate it later.`
            : "Change anything, or untick what you don’t want. Then save."}
        </p>
      </div>
      {rows.map((r) => {
        const item = room.items.find((i) => i.id === r.itemId);
        if (!item) return null;
        return (
          <section key={r.itemId} className="w-draft card" data-off={!r.use || undefined} aria-label={item.name}>
            <label className="w-use"><input type="checkbox" checked={r.use} onChange={(e) => change(r.itemId, { use: e.target.checked })} /><b>{item.name}</b></label>
            {r.use && <>
              {r.quote && <p className="small muted">You said: “{r.quote}”</p>}
              <p className="w-from">
                {r.rating ? <>{r.rating} {ratingWord(r.rating)}</> : r.suggested ? <><b>Suggested, check it.</b> Tap {r.suggested} {ratingWord(r.suggested)} to accept, or pick another.</> : "You didn’t give a rating. Tap one."}
                {item.moveOut.rating !== null && r.rating !== null && r.rating !== item.moveOut.rating && ` Replaces ${item.moveOut.rating} ${ratingWord(item.moveOut.rating)}.`}
              </p>
              <RatingButtons small value={r.rating} suggested={r.suggested} onPick={(rating) => change(r.itemId, { rating })} label={`Rating for ${item.name}`} />
              <TextBox id={`note-${r.itemId}`} label="Note" value={r.note} onChange={(note) => change(r.itemId, { note })} />
            </>}
          </section>
        );
      })}
      {talk.leftover.length > 0 && (
        <section className="w-group">
          <h2>Didn’t match an item</h2>
          {talk.leftover.map((text) => (
            <div key={text} className="w-left card">
              <p>“{text}”</p>
              <select className="field" value="" aria-label={`Put “${text}” in a note`} onChange={(e) => place(text, e.target.value)}>
                <option value="" disabled>Put it in the note for</option>
                {room.items.map((i) => <option key={i.id} value={i.id}>{names.get(i.id)}</option>)}
              </select>
            </div>
          ))}
        </section>
      )}
      {quiet.length > 0 && <section className="w-group"><h2>You didn’t mention</h2><p className="muted">{quiet.map((i) => i.name).join(" · ")}</p></section>}
      <button type="button" className="btn quiet w-clear" onClick={() => { clearTalk(id, room.name); void moveOn(list, { replace: true }); }}>Throw this list away</button>
    </Screen>
  );
}

/** Whether AI is on. Null until known, for example with no signal. */
function useAi(signal: boolean): Health["ai"] | null {
  const [ai, setAi] = useState<Health["ai"] | null>(null);
  useEffect(() => {
    if (signal) void actions.health().then((h) => setAi(h.ai), () => {});
  }, [signal]);
  return ai;
}
