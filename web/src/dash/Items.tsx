import { useMemo, useState } from "react";
import { changeOf } from "../../../shared/compare.ts";
import { markOf, nameOfMark, TONES, type Tone } from "../../../shared/map.ts";
import { TRADES, type Inspection, type Item } from "../../../shared/types.ts";
import { LostScreen, useHealth } from "../desk/Page.tsx";
import { Dot } from "../floor/FloorMap.tsx";
import { Glyph, RatingDot, WaitScreen } from "../kit/index.tsx";
import { roomsOf } from "../pages/Home.tsx";
import { go } from "../router.ts";
import { photoUrl, useInspection } from "../store.ts";
import { changeName, CHANGES, filterItems, NO_FILTER, sortItems, type Column, type Filter, type Sort } from "./data.ts";
import { Inspector } from "./Inspector.tsx";
import { DashPage } from "./Shell.tsx";
import { Pick, SearchBox } from "./tools.tsx";

/** Every item in one table, to search, sort and filter, with the open one beside it. */
export default function Items({ id, room: itemId = "" }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Table inspection={inspection} itemId={itemId} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

const COLUMNS: { by: Column; name: string; short?: string }[] = [
  { by: "number", name: "Item number", short: "#" }, { by: "name", name: "Item" }, { by: "room", name: "Room" },
  { by: "moveIn", name: "Move-in rating", short: "In" }, { by: "moveOut", name: "Move-out rating", short: "Out" },
  { by: "label", name: "Label" }, { by: "change", name: "Change" }, { by: "trade", name: "Trade" }, { by: "photos", name: "Photos" },
];

function Table({ inspection, itemId }: { inspection: Inspection; itemId: string }) {
  const ai = useHealth()?.ai ?? null;
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [sort, setSort] = useState<Sort>({ by: "number", down: false });
  const rooms = roomsOf(inspection).map((r) => r.name);
  const shown = useMemo(() => sortItems(filterItems(inspection.items, filter), rooms, sort), [inspection, filter, sort]);
  const item = inspection.items.find((i) => i.id === itemId);
  const set = (part: Partial<Filter>) => setFilter({ ...filter, ...part });
  const filtered = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  const open = (to = "") => go(`/i/${inspection.id}/items${to && `/${to}`}`, { replace: true, keepScroll: true });
  const used = (of: (i: Item) => string | null | undefined) => new Set(inspection.items.map(of));
  const tones = used((i) => markOf(i)?.tone), changes = used(changeOf);

  return (
    <DashPage
      title="All items" todo="Search or sort. Press an item to open it." name={`All items · ${inspection.unit}`} inspection={inspection} line={shown.length === inspection.items.length ? `${shown.length} items` : `${shown.length} of ${inspection.items.length} items`}
      actions={<a className="d-btn" href={`/api/inspections/${inspection.id}/items.csv`} download><Glyph name="download" />Download for Excel</a>}
    >
      <div className="d-tools">
        <SearchBox value={filter.text} onChange={(text) => set({ text })} name="Search items and notes" />
        <Pick name="Room" value={filter.room} onChange={(room) => set({ room })} all="All rooms" options={rooms.map((r) => ({ value: r, name: r }))} />
        <Pick name="Change" value={filter.change} onChange={(change) => set({ change: change as Filter["change"] })} all="Any change" options={CHANGES.filter((c) => changes.has(c.value))} />
        <Pick name="Label" value={filter.tone} onChange={(tone) => set({ tone: tone as Tone | "" })} all="Any label" options={TONES.filter((t) => tones.has(t.tone)).map((t) => ({ value: t.tone, name: t.name }))} />
        {filtered && <button type="button" className="d-text" onClick={() => setFilter(NO_FILTER)}>Clear</button>}
      </div>
      <div className="d-split-view" data-open={item ? "" : undefined}>
        <div className="d-card d-scroll">
          <table className="d-table">
            <thead><tr>{COLUMNS.map((c) => (
              <th key={c.by} scope="col" data-col={c.by} aria-sort={sort.by === c.by ? (sort.down ? "descending" : "ascending") : undefined}>
                <button type="button" aria-label={c.short ? c.name : undefined} title={c.name} onClick={() => setSort({ by: c.by, down: sort.by === c.by ? !sort.down : false })}>{c.short ?? c.name}<Glyph name="down" /></button>
              </th>
            ))}</tr></thead>
            <tbody>{shown.map((i) => <Line key={i.id} item={i} open={i.id === item?.id} onOpen={() => open(i.id === item?.id ? "" : i.id)} />)}</tbody>
          </table>
          {shown.length === 0 && <p className="d-empty big">No items like that.</p>}
        </div>
        {item && <Inspector key={item.id} inspection={inspection} item={item} ai={ai} onClose={() => open()} />}
      </div>
    </DashPage>
  );
}

function Line({ item, open, onOpen }: { item: Item; open: boolean; onOpen: () => void }) {
  const mark = markOf(item), change = changeOf(item);
  const photos = [item.moveIn.photos[0], item.moveOut.photos[0]].filter((p) => p !== undefined);
  return (
    <tr data-open={open || undefined} onClick={(e) => { if (!(e.target as Element).closest("button")) onOpen(); }}>
      <td data-col="number">{item.number}</td>
      <th scope="row" data-col="name"><button type="button" aria-expanded={open} onClick={onOpen}>{item.name}</button><small className="d-where">{item.room}</small><small dir="auto">{item.moveOut.note || item.moveOut.notCheckedReason}</small></th>
      <td data-col="room">{item.room}</td>
      <td data-col="moveIn"><RatingDot rating={item.moveIn.rating} /></td>
      <td data-col="moveOut">{change === "to_do" ? <span className="d-dim" aria-label="Not checked yet">–</span> : <RatingDot rating={item.moveOut.rating} />}</td>
      <td data-col="label">{mark && <span className="d-tag"><Dot mark={mark} />{nameOfMark(mark)}</span>}</td>
      <td data-col="change" data-worse={change === "worse" || undefined}>{changeName(change)}</td>
      <td data-col="trade">{TRADES.find((t) => t.value === item.trade)?.name}</td>
      <td data-col="photos">{photos.length > 0 && <span className="d-thumbs" role="img" aria-label={`${item.moveIn.photos.length + item.moveOut.photos.length} photos`}>{photos.map((p) => <img key={p.id} src={photoUrl(p)} alt="" loading="lazy" />)}</span>}</td>
    </tr>
  );
}
