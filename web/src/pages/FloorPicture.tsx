import { useState } from "react";
import { FloorMap } from "../floor/FloorMap.tsx";
import { drawnOf } from "../floor/layout.ts";
import { useInspection } from "../store.ts";
import { roomsOf } from "./Home.tsx";

/** Only the 3D floor, with every light on. The server takes a picture of this page for the report. */
export default function FloorPicture({ id }: { id: string; room?: string }) {
  const { inspection } = useInspection(id);
  const [shown, setShown] = useState("");
  return (
    <div className="lay-picture" data-shown={shown || undefined}>
      {inspection && <FloorMap still names="never" rooms={roomsOf(inspection).map((r) => ({ name: r.name, lit: true }))} drawn={drawnOf(inspection)} onShown={(how) => (how === "flat" ? setTimeout(() => setShown((s) => s || how), 6000) : setTimeout(() => setShown(how), 400))} />}
    </div>
  );
}
