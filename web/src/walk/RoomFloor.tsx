import { useMemo } from "react";
import { needsDecision } from "../../../shared/compare.ts";
import { marksOf } from "../../../shared/map.ts";
import type { Inspection } from "../../../shared/types.ts";
import { Glyph } from "../kit/index.tsx";
import { FloorMap } from "../floor/FloorMap.tsx";
import { drawnOf } from "../floor/layout.ts";
import { go, reviewPath } from "../router.ts";
import { photoUrl } from "../store.ts";
import { Link } from "../ui.tsx";
import { forBuilding, paths, roomsOf, type RoomInfo } from "./where.ts";

/** Inside one room: the same floor as on the building's screen, seen from close by. */
export function RoomFloor({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const { id } = inspection;
  const marks = useMemo(() => marksOf(room.items), [room.items]);
  return <div className="w-in"><FloorMap still hands turns names="never" rooms={forBuilding(roomsOf(inspection))} drawn={drawnOf(inspection)} only={room.name} marks={marks} onMark={(m) => go(needsDecision(m.item) ? reviewPath(id, m.item.id) : paths.item(id, m.item))} /></div>;
}

/** Every photo of this room, and the way to add more. */
export function RoomShots({ inspection, room }: { inspection: Inspection; room: RoomInfo }) {
  const shots = room.items.flatMap((item) => [...item.moveIn.photos.map((photo) => ({ item, photo, when: "In" })), ...item.moveOut.photos.map((photo) => ({ item, photo, when: "Out" }))]);
  return (
    <div className="w-shots" role="group" aria-label={`Photos of the ${room.name}`}>
      {shots.map(({ item, photo, when }) => <Link key={photo.id} to={paths.item(inspection.id, item)} className="w-shot" aria-label={`${item.name}, move-${when.toLowerCase()} photo`}><img src={photoUrl(photo)} alt="" loading="lazy" /><b>{when}</b></Link>)}
      {!inspection.finishedAt && <Link to={`/i/${inspection.id}/photos`} className="w-shot"><Glyph name="camera" /><span>Add photos</span></Link>}
    </div>
  );
}
