import { useEffect, useState } from "react";
import type { Inspection, Item, Label, Rating } from "../../../shared/types.ts";
import { Building, RoomArt, type BuildingRoom } from "../art/index.tsx";
import { usePath } from "../router.ts";
import { actions } from "../store.ts";
import { AiTag, ChoiceTiles, Dock, Glass, GoldButton, ItemHead, MenuSheet, PhotoPair, RatingBar, RatingDot, RoundButton, Screen, Sheet, SheetRow, TopBar, UnsafeTag, useWide, WaitScreen } from "./index.tsx";

/* Every part in one place, on real data. Only while developing: /parts, then /parts/<name>. */
const NAMES = ["building", "room", "rate", "decide", "unsafe", "done", "home", "many", "one", "nophotos", "onephoto", "scroll", "wait", "states", "viewer"];
const ROOMS = ["Entrance", "Living room", "Kitchen", "Bathroom", "Bedroom", "Laundry", "Balcony"];
const some = (n: number, lit: (i: number) => boolean): BuildingRoom[] => Array.from({ length: n }, (_, i) => ({ name: n > 7 ? `${[...ROOMS, "Dining room", "Office", "Storage"][i % 10]} ${1 + Math.floor(i / 10)}` : ROOMS[i]!, lit: lit(i), done: lit(i) ? 3 : i % 2, total: 3 }));

export default function PartsPage() {
  const [, name = ""] = usePath();
  const [inspection, setInspection] = useState<Inspection | null>(null);
  useEffect(() => { void actions.list().then((all) => setInspection(all.sort((a, b) => b.items.filter((i) => i.moveOut.rating).length - a.items.filter((i) => i.moveOut.rating).length)[0] ?? null)); }, []);
  if (name === "wait") return <WaitScreen />;
  if (!inspection) return null;
  if (!name) return <Screen top={<TopBar title="Parts" />}><div style={{ padding: 24 }}>{NAMES.map((n) => <SheetRow key={n} to={`/parts/${n}`}>{n}</SheetRow>)}</div></Screen>;
  return <Part name={name} inspection={inspection} />;
}

function Part({ name, inspection }: { name: string; inspection: Inspection }) {
  const [lit, setLit] = useState(2);
  const [open, setOpen] = useState(location.hash.slice(1));
  const [rating, setRating] = useState<Rating | null>(4);
  const [label, setLabel] = useState<Label | null>(null);
  const wide = useWide();
  const back = <RoundButton name="Back" icon="back" to="/parts" />;
  const more = <RoundButton name="More" icon="more" onPress={() => setOpen("menu")} />;
  const item = (n: number) => inspection.items.find((i) => i.number === n)!;
  const bare = (i: Item): Item => ({ ...i, moveIn: { ...i.moveIn, photos: [] }, moveOut: { ...i.moveOut, photos: [] } });
  const menu = open === "menu" && <MenuSheet inspection={inspection} current="review" onClose={() => setOpen("")} />;
  const head = (title: string, words: string, ai?: Label) => <ItemHead name={title} suggested={ai} onWhy={() => setOpen("why")}>{words}</ItemHead>;
  const why = open === "why" && <Sheet title="Why damage" onClose={() => setOpen("")} actions={<GoldButton onPress={() => setOpen("")} icon={null}>Choose damage</GoldButton>}><p>The note says a deep burn mark. A burn is one event, not years of use.</p></Sheet>;
  const tiles = <div style={{ flex: 1 }}><ChoiceTiles chosen={label} suggested="damage" onPick={setLabel} /></div>;

  if (name === "building" || name === "many") return (
    <Screen
      top={<TopBar left={back} right={more} />}
      side={name === "building" ? <h2>Beside it</h2> : undefined}
      dock={<Dock><RoundButton big name="Talk" icon="mic" /><GoldButton onPress={() => setLit(lit + 1)}>{ROOMS[lit] ?? "See what changed"}</GoldButton></Dock>}
    >
      <div style={{ padding: "6px 24px 0" }}><p className="g-dim" style={{ font: "var(--t-body)" }}>Maple Court</p><h1 data-hero>Apartment 210</h1></div>
      <div style={{ padding: "14px 13px 0" }}><Building rooms={some(name === "many" ? 12 : 7, (i) => i < lit)} current={name === "many" ? "Kitchen 1" : ROOMS[lit]} names={name === "many"} fit={wide ? "calc(100dvh - 270px)" : undefined} onOpen={() => setLit(0)} /></div>
      {menu}
    </Screen>
  );
  if (name === "room") return (
    <Screen top={<TopBar left={back} right={<RoundButton name="Talk" icon="mic" />} />}>
      <div style={{ margin: "-64px -14px 0" }}><RoomArt name="Kitchen" lit={rating !== null} big /></div>
      <div style={{ padding: "0 8px 8px", marginTop: "auto" }}>
        <div className="g-glass" style={{ borderRadius: 44, padding: "24px 16px 16px" }}>
          <h1 style={{ padding: "0 6px" }}>Kitchen</h1>
          <div style={{ padding: "0 6px" }}>{([["Countertop", 3], ["Cabinets", 2], ["Smoke alarm", 1], ["Fridge and stove", 5], ["Tap", null]] as [string, Rating | null][]).map(([n, r]) => <button key={n} type="button" className="g-row"><span>{n}</span><RatingDot rating={r} /></button>)}</div>
          <Dock inside><GoldButton onPress={() => setRating(rating ? null : 4)}>Tap</GoldButton></Dock>
        </div>
      </div>
    </Screen>
  );
  if (name === "rate") return (
    <Screen top={<TopBar left={back} title="Entrance" right={<RoundButton name="Talk" icon="mic" />} />} dock={<Dock><RoundButton big name="Photo" icon="camera" /><GoldButton quiet>Next</GoldButton></Dock>}>
      <PhotoPair item={item(2)} now="Now" />
      {head("Walls", "A few small scuffs near the hooks")}
      <div style={{ padding: "20px 16px 0" }}><RatingBar value={rating} before={5} suggested={3} onPick={setRating} /></div>
    </Screen>
  );
  if (name === "decide" || name === "onephoto" || name === "nophotos") {
    const it = name === "decide" ? item(4) : name === "onephoto" ? item(16) : bare(item(4));
    return (
      <Screen top={<TopBar left={back} right={more} progress={{ done: 4, total: 19, name: "4 of 19 decided. Open the list", onOpen: () => setOpen("why") }} />} side={wide ? <h2>List</h2> : undefined} dock={<Dock>{tiles}</Dock>}>
        <PhotoPair item={it} />
        {head(it.name, it.moveOut.note, "damage")}
        {menu}{why}
      </Screen>
    );
  }
  if (name === "unsafe") return (
    <Screen tone="unsafe" top={<TopBar left={back} right={more} />}>
      <div style={{ margin: "-74px 0 -120px" }}><PhotoPair item={bare(item(3))} unsafe /></div>
      <div style={{ padding: "0 8px 8px", marginTop: "auto" }}>
        <div className="g-glass" style={{ borderRadius: 44, padding: "24px 16px 20px" }}>
          <div style={{ padding: "0 6px 16px" }}><UnsafeTag /><h1 style={{ marginTop: 14 }}>Smoke alarm</h1><p className="g-dim" style={{ font: "var(--t-body)", marginTop: 4 }}>Alarm is gone, only the bracket is left</p></div>
          {tiles}
        </div>
      </div>
      {menu}
    </Screen>
  );
  if (name === "done") return (
    <Screen tone="glow" top={<TopBar />} dock={<Dock><RoundButton big name="Share" icon="share" /><GoldButton icon={null}>Open the report</GoldButton></Dock>}>
      <div style={{ textAlign: "center" }}><h1 data-hero>All done</h1><p className="g-dim" style={{ font: "var(--t-body)", marginTop: 4 }}>19 changes, 2 urgent</p></div>
      <div style={{ padding: "18px 34px 0" }}><Building rooms={some(7, () => true)} onOpen={() => {}} /></div>
    </Screen>
  );
  if (name === "home" || name === "one") return (
    <Screen top={<TopBar right={<RoundButton name="Load an Excel file" icon="plus" />} />}>
      <div style={{ display: "grid", gap: 14, padding: "0 16px 24px" }}>{[7, 1, 2, 4, 5].map((n) => <Glass key={n} flat><Building mini rooms={some(n, (i) => i < 3)} /><h2 style={{ font: "var(--t-item)", marginTop: 16 }}>Apartment 21{n}</h2><p className="g-dim">Next: Kitchen</p></Glass>)}</div>
    </Screen>
  );
  if (name === "viewer") return <Screen top={<TopBar left={back} />}><PhotoPair item={item(20)} dates={{ moveIn: "2024-09-01", moveOut: "2026-12-15" }} onRemove={async () => {}} /></Screen>;
  if (name === "scroll") return (
    <Screen top={<TopBar left={back} title="Photos scroll under" right={more} />} dock={<Dock><RoundButton big name="Talk" icon="mic" /><GoldButton>Next</GoldButton></Dock>}>
      {[2, 6, 20, 2, 6].map((n, i) => <div key={i} style={{ marginBottom: 20 }}><PhotoPair item={item(n)} /></div>)}
      {menu}{open === "why" && why}
    </Screen>
  );
  return (
    <Screen top={<TopBar left={back} title="States" />}>
      <div style={{ display: "grid", gap: 18, padding: "0 16px 40px" }}>
        <ChoiceTiles chosen={null} onPick={() => {}} />
        <ChoiceTiles chosen={null} suggested="damage" onPick={() => {}} />
        <ChoiceTiles chosen="wear" suggested="damage" onPick={() => {}} />
        <ChoiceTiles chosen="damage" suggested="damage" onPick={() => {}} />
        <ChoiceTiles chosen={null} suggested="damage" saving="wear" onPick={() => {}} />
        <ChoiceTiles chosen={null} disabled onPick={() => {}} />
        <RatingBar value={null} onPick={() => {}} /><RatingBar value={null} suggested={3} before={5} onPick={() => {}} /><RatingBar value={1} before={2} onPick={() => {}} /><RatingBar value={5} before={5} onPick={() => {}} /><RatingBar value={5} disabled onPick={() => {}} />
        <Dock inside><RoundButton big name="Photo" icon="camera" busy /><GoldButton busy>Saving</GoldButton></Dock>
        <Dock inside><RoundButton big name="Photo" icon="picture" disabled /><GoldButton disabled>Next</GoldButton></Dock>
        <Dock inside><GoldButton first="mic">A very long room name that needs two lines, upstairs</GoldButton></Dock>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}><UnsafeTag /><AiTag label="maintenance" /><AiTag />{([5, 4, 3, 2, 1, null] as const).map((r) => <RatingDot key={r} rating={r} />)}</div>
      </div>
    </Screen>
  );
}
