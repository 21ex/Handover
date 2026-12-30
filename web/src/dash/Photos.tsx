import { useMemo, useState, type DragEvent } from "react";
import { changeOf } from "../../../shared/compare.ts";
import { markOf } from "../../../shared/map.ts";
import type { Inspection, Item, When } from "../../../shared/types.ts";
import { fromTo } from "../desk/format.ts";
import { LostScreen, Problem, useAct } from "../desk/Page.tsx";
import { AddPhoto, PhotoViewer } from "../desk/Photos.tsx";
import { Dot } from "../floor/FloorMap.tsx";
import { Glyph, useDesk, WaitScreen } from "../kit/index.tsx";
import { roomsOf } from "../pages/Home.tsx";
import { actions, photoUrl, shrinkPhoto, useInspection } from "../store.ts";
import { AddPhotos } from "./AddPhotos.tsx";
import { countPhotos, filterItems, NO_FILTER, PHOTO_FILTERS, photoItems, type PhotoFilter } from "./data.ts";
import { DashPage } from "./Shell.tsx";
import { Pick, SearchBox } from "./tools.tsx";

/** Every photo of an apartment, room by room, with move-in and move-out always side by side. */
export default function Photos({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Gallery inspection={inspection} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

function Gallery({ inspection }: { inspection: Inspection }) {
  const [text, setText] = useState("");
  const [room, setRoom] = useState("");
  const [only, setOnly] = useState<PhotoFilter>(() => (inspection.items.some((i) => i.moveIn.photos.length + i.moveOut.photos.length) ? "both" : "all"));
  const [open, setOpen] = useState<{ id: string; when: When } | null>(null);
  const done = Boolean(inspection.finishedAt);
  const desk = useDesk();
  const rooms = roomsOf(inspection).map((r) => r.name);
  const found = useMemo(() => filterItems(inspection.items, { ...NO_FILTER, text, room }), [inspection, text, room]);
  const shown = photoItems(found, only).sort((a, b) => rooms.indexOf(a.room) - rooms.indexOf(b.room) || a.number - b.number);
  const looked = shown.filter((i) => i.moveIn.photos.length + i.moveOut.photos.length > 0);
  const item = open && inspection.items.find((i) => i.id === open.id);
  const at = looked.findIndex((i) => i.id === open?.id);
  const step = (by: number) => { const to = looked[at + by]; return to ? () => setOpen({ id: to.id, when: "moveOut" as When }) : undefined; };

  return (
    <DashPage title="Photos" name={`Photos · ${inspection.unit}`} inspection={inspection} line={`${countPhotos(inspection.items)} photos of ${inspection.items.length} items`}>
      {desk && !done && <AddPhotos inspection={inspection} />}
      <div className="d-tools">
        <SearchBox value={text} onChange={setText} name="Search photos" />
        <Pick name="Room" value={room} onChange={setRoom} all="All rooms" options={rooms.map((r) => ({ value: r, name: r }))} />
        <div className="d-seg" role="group" aria-label="Which photos">
          {PHOTO_FILTERS.map((f) => <button key={f.value} type="button" aria-pressed={only === f.value} onClick={() => setOnly(f.value)}>{f.name}<small>{photoItems(found, f.value).length}</small></button>)}
        </div>
      </div>
      {shown.length === 0 && <p className="d-empty big">No items like that.</p>}
      {rooms.map((r) => {
        const items = shown.filter((i) => i.room === r);
        return items.length > 0 && (
          <section key={r} className="d-room" aria-label={r}>
            <h2>{r}<small>{items.length}</small></h2>
            <ul>{items.map((i) => <Pair key={i.id} inspectionId={inspection.id} item={i} done={done} onOpen={(when) => setOpen({ id: i.id, when })} />)}</ul>
          </section>
        );
      })}
      {item && open && (
        <PhotoViewer item={item} dates={{ moveIn: inspection.moveInDate, moveOut: inspection.moveOutDate }} start={{ when: open.when }}
          onEarlier={step(-1)} onLater={step(1)} onClose={() => setOpen(null)} onRemove={done ? undefined : (_, p) => actions.removePhoto(inspection.id, item.id, p.id)} />
      )}
    </DashPage>
  );
}

const SIDES: { when: When; name: string }[] = [{ when: "moveIn", name: "Move-in" }, { when: "moveOut", name: "Move-out" }];

/** One item: its two photos together. A picture can be dropped on the side it belongs to. */
function Pair({ inspectionId, item, done, onOpen }: { inspectionId: string; item: Item; done: boolean; onOpen: (when: When) => void }) {
  const { act, busy, problem } = useAct();
  const [over, setOver] = useState<When | null>(null);
  const mark = markOf(item);
  const drop = (when: When) => done ? {} : {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(when); } },
    onDragLeave: () => setOver(null),
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      setOver(null);
      const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
      void act(async () => {
        if (!files.length) throw new Error("That isn’t a picture.");
        for (const f of files) await actions.addPhoto(inspectionId, item.id, when, await shrinkPhoto(f));
      });
    },
  };
  return (
    <li className="d-card d-pair">
      <div>
        {SIDES.map(({ when, name }) => {
          const photos = item[when].photos, first = photos[0];
          return (
            <div key={when} className="d-shot" data-over={over === when || undefined} aria-busy={busy || undefined} {...drop(when)}>
              {first ? <button type="button" aria-label={`Open the ${name.toLowerCase()} photo of ${item.name}`} onClick={() => onOpen(when)}><img src={photoUrl(first)} alt="" loading="lazy" width={first.width} height={first.height} /></button>
                : done ? null : <AddPhoto inspectionId={inspectionId} item={item} when={when} className="d-add"><Glyph name="camera" /></AddPhoto>}
              <span className="g-tag">{name}{photos.length > 1 && ` · ${photos.length}`}</span>
            </div>
          );
        })}
      </div>
      <p>{mark && <Dot mark={mark} />}<b>{item.name}</b><small>{changeOf(item) === "to_do" ? "Not checked yet" : fromTo(item)}</small></p>
      <Problem>{problem}</Problem>
    </li>
  );
}
