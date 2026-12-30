import { useEffect, useState } from "react";
import { plural } from "../../../shared/compare.ts";
import type { Health, Inspection } from "../../../shared/types.ts";
import { AiTag, Dock, Glass, Glyph, GoldButton, RatingBar, RoundButton } from "../kit/index.tsx";
import { actions, useSignal } from "../store.ts";
import { ratingWord } from "../ui.tsx";
import { TextBox, WalkScreen } from "./parts.tsx";
import { ApartmentPanel } from "./Rooms.tsx";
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
  const sort = () => void sortWords(id, room.name);
  const off = ai !== null && !ai.ready;
  const some = talk.words.trim().length > 0;
  const firstLeft = room.items.find((i) => !isDone(i)) ?? room.items[0]!;
  const { listening } = speech;

  const stop = async () => {
    await speech.stop(() => hasWords(id, room.name));
    if (!off) sort();
  };

  return (
    <WalkScreen
      id={id} className="w-talk" title={room.name} side={<ApartmentPanel inspection={inspection} current={room.name} />} back={{ name: "Back to the room", to: paths.room(id, room.name) }}
      dock={
        <Dock>
          {talk.waiting ? <GoldButton quiet icon="pencil" onPress={() => set({ waiting: false })}>Change the words</GoldButton>
            : listening ? <GoldButton icon="check" onPress={() => void stop()}>{off ? "Stop" : "Make the list"}</GoldButton>
            : off ? <GoldButton to={paths.item(id, firstLeft)}>Go item by item</GoldButton>
            : some ? <>{speech.supported && <RoundButton big name="Say more" icon="mic" onPress={() => speech.start(talk.words)} />}<GoldButton onPress={sort}>Make the list</GoldButton></>
            : speech.supported ? <GoldButton first="mic" icon={null} onPress={() => speech.start(talk.words)}>Start talking</GoldButton>
            : <GoldButton disabled>Make the list</GoldButton>}
        </Dock>
      }
    >
      <div className="w-lead w-middle">
        <span className="w-orb" data-on={listening || talk.waiting || undefined} aria-hidden><Glyph name="mic" /></span>
        <h1>{off ? "AI is off" : listening ? "Listening" : talk.waiting ? (signal ? "Making the list" : "No signal") : "Say what you see"}</h1>
        <p className="g-dim" role="status">{off ? "Talking needs it. Going item by item works the same."
          : talk.waiting ? (signal ? "Matching your words to items" : "Your words are saved. The list comes when signal does.")
          : "Each item and its rating, in any order."}</p>
      </div>
      {(speech.problem || talk.problem) && <p className="w-problem" role="alert">{talk.problem || speech.problem}</p>}
      {talk.waiting ? <p className="w-said">{talk.words}</p> : (!off || some) && (
        <TextBox id="words" bare rows={3} label="Your words" value={talk.words} maxLength={10_000} onChange={(words) => set({ words, problem: "" })}
          placeholder={speech.supported ? `${firstLeft.name}, a few marks, 4` : "Tap here, then use the microphone on your keyboard"} />
      )}
    </WalkScreen>
  );
}

function Proposed({ inspection, room, talk, rows }: { inspection: Inspection; room: RoomInfo; talk: Talk; rows: Row[] }) {
  const { id } = inspection;
  const back = paths.room(id, room.name);
  const set = (next: Partial<Talk>) => changeTalk(id, room.name, next);
  const change = (itemId: string, part: Partial<Row>) => set({ rows: rows.map((r) => (r.itemId === itemId ? { ...r, ...part } : r)) });
  const used = rows.filter((r) => r.use);
  const unrated = used.filter((r) => !r.rating).length;
  const names = new Map(room.items.map((i) => [i.id, i.name]));
  const quiet = room.items.filter((i) => !rows.some((r) => r.itemId === i.id));

  const save = () => {
    saveRows(id, room.name, rows);
    return moveOn(back, { replace: true });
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
    <WalkScreen
      id={id} className="w-list" title={room.name} side={<ApartmentPanel inspection={inspection} current={room.name} />} back={{ name: "Back to the room", to: back }}
      right={<RoundButton name="Throw this list away" icon="trash" onPress={() => { clearTalk(id, room.name); void moveOn(back, { replace: true }); }} />}
      dock={<Dock><RoundButton big name="Change words" icon="pencil" onPress={() => set({ rows: null, waiting: false })} /><GoldButton icon="check" disabled={!used.length} onPress={() => void save()}>Save {used.length} {plural(used.length, "item")}</GoldButton></Dock>}
    >
      <div className="w-lead">
        <h1>{rows.length ? "Is this right?" : "No items matched"}</h1>
        {unrated > 0 && <p className="g-dim">{unrated} still {unrated === 1 ? "needs" : "need"} your rating</p>}
      </div>
      {rows.map((r) => {
        const item = room.items.find((i) => i.id === r.itemId);
        if (!item) return null;
        const replaces = item.moveOut.rating !== null && r.rating !== null && r.rating !== item.moveOut.rating;
        return (
          <Glass key={r.itemId} as="section" flat aria-label={item.name} className="w-draft">
            <label className="w-use"><b>{item.name}</b><input type="checkbox" checked={r.use} onChange={(e) => change(r.itemId, { use: e.target.checked })} /></label>
            {r.use && <>
              {r.quote && <p className="g-dim">“{r.quote}”</p>}
              {r.suggested && !r.rating && <AiTag>AI suggests {r.suggested} {ratingWord(r.suggested)}</AiTag>}
              <RatingBar value={r.rating} suggested={r.suggested} before={item.moveIn.rating} onPick={(rating) => change(r.itemId, { rating })} name={`Rating for ${item.name}`} />
              {replaces && <p className="g-dim">Replaces {item.moveOut.rating} {ratingWord(item.moveOut.rating)}</p>}
              <TextBox id={`note-${r.itemId}`} bare label="Note" placeholder="Add a note" value={r.note} onChange={(note) => change(r.itemId, { note })} />
            </>}
          </Glass>
        );
      })}
      {talk.leftover.length > 0 && (
        <Glass as="section" flat aria-label="Didn’t match an item">
          <h2>Didn’t match an item</h2>
          {talk.leftover.map((text) => (
            <div key={text} className="w-left">
              <p>“{text}”</p>
              <select className="w-select" value="" aria-label={`Put “${text}” in a note`} onChange={(e) => place(text, e.target.value)}>
                <option value="" disabled>Add to</option>
                {room.items.map((i) => <option key={i.id} value={i.id}>{names.get(i.id)}</option>)}
              </select>
            </div>
          ))}
        </Glass>
      )}
      {quiet.length > 0 && <section className="w-quiet"><h2>You didn’t mention</h2><p className="g-dim">{quiet.map((i) => i.name).join(", ")}</p></section>}
    </WalkScreen>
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
