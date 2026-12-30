import { useEffect, useRef, useState } from "react";
import { plural } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { lightOfAll } from "../art/index.tsx";
import { day } from "../desk/format.ts";
import { LostScreen } from "../desk/Page.tsx";
import { Dock, Glyph, GoButton, MenuSheet, Panel, RoundButton, Screen, TopBar, UnsafeTag, useDesk, WaitScreen } from "../kit/index.tsx";
import { FloorMap } from "../floor/FloorMap.tsx";
import { drawnOf } from "../floor/layout.ts";
import { photoUrl, useInspection } from "../store.ts";
import { TradeIcon } from "./FixList.tsx";
import { tradeName } from "./fixText.ts";
import { nameOf, roomsOf } from "./Home.tsx";
import { workOrders, type WorkOrder } from "./workOrders.ts";

/** A mock-up: how the fix list could arrive in the software a property manager already uses. It connects to nothing and sends nothing. */
export default function Orders({ id }: { id: string; room?: string }) {
  const { inspection, error } = useInspection(id);
  if (inspection) return <Preview inspection={inspection} />;
  return error ? <LostScreen why={error} /> : <WaitScreen />;
}

function Preview({ inspection }: { inspection: Inspection }) {
  const [off, setOff] = useState<string[]>([]);
  const [shown, setShown] = useState(false);
  const [menu, setMenu] = useState(false);
  const desk = useDesk();
  const said = useRef<HTMLDivElement>(null);
  useEffect(() => { if (shown) { said.current?.focus({ preventScroll: true }); scrollTo(0, 0); } }, [shown]);
  const orders = workOrders(inspection);
  const picked = orders.filter((o) => !off.includes(o.itemId));
  const fix = `/i/${inspection.id}/fix`;
  const turn = (id: string) => setOff(off.includes(id) ? off.filter((x) => x !== id) : [...off, id]);
  const screen = { className: "fix wo", title: `Work orders, mock-up · ${nameOf(inspection)}`, light: lightOfAll(roomsOf(inspection)), top: <TopBar left={<RoundButton name="Back to the fix list" icon="back" to={fix} />} title={nameOf(inspection)} right={<RoundButton name="Menu" icon="more" onPress={() => setMenu(true)} />} /> };
  const sheet = menu && <MenuSheet inspection={inspection} current="fix" onClose={() => setMenu(false)} />;
  const tag = <p className="wo-tag"><Glyph name="info" />Mock-up, not connected</p>;

  if (!orders.length) return <Screen {...screen} dock={<Dock><GoButton to={fix}>Fix list</GoButton></Dock>}>{tag}<div className="g-stage fix-dark"><FloorMap mini rooms={roomsOf(inspection)} drawn={drawnOf(inspection)} /></div><Panel title="No work orders yet" line="Jobs show up here once they are on the fix list." />{sheet}</Screen>;

  const noTrade = picked.filter((o) => !o.trade).length;
  const list = (name: string, jobs: WorkOrder[]) => jobs.length > 0 && (
    <ul className="g-group" aria-label={name}>
      {jobs.map((o) => {
        const photo = inspection.items.find((i) => i.id === o.itemId)?.moveOut.photos[0];
        const on = !off.includes(o.itemId);
        return (
          <li key={o.itemId} className={o.urgent ? "fix-job wo-job unsafe" : "fix-job wo-job"} data-off={!on || undefined}>
            {!shown && <button type="button" className="add-tick wo-tick" role="checkbox" aria-checked={on} aria-label={`${o.name}, ${o.room}`} onClick={() => turn(o.itemId)}><i aria-hidden>{on && <Glyph name="check" />}</i></button>}
            <div className="fix-what">
              <h2>{o.name}</h2>
              <p className="fix-where">{o.room}</p>
              {o.urgent ? <UnsafeTag>{o.problem}</UnsafeTag> : <p>{o.problem}</p>}
            </div>
            {photo && <div className="fix-photo"><img src={photoUrl(photo)} alt="" loading="lazy" /></div>}
            <div className="fix-trade wo-trade">
              {o.trade ? <TradeIcon trade={o.trade} /> : <Glyph name="maintenance" />}
              <span>{o.trade ? tradeName(o.trade) : "No trade yet"}<small data-urgent={o.urgent || undefined}>{o.urgent ? "Urgent" : "Standard"}{o.photos > 0 && ` · ${o.photos} ${plural(o.photos, "photo")}`}</small></span>
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <Screen {...screen} dock={<Dock>{shown
      ? <><GoButton quiet icon={null} onPress={() => setShown(false)}>Change jobs</GoButton><GoButton to={fix}>Fix list</GoButton></>
      : <>{desk && <GoButton quiet icon={null} to={fix}>Back to fix list</GoButton>}<GoButton disabled={!picked.length} onPress={() => setShown(true)}>{picked.length ? `Send ${picked.length} (mock-up)` : "Tick a job first"}</GoButton></>}</Dock>}
    >
      {tag}
      <header className="g-head">
        <h1>Work orders</h1>
        <p>How these jobs could arrive in your property software.</p>
        <p>{orders[0]!.unit} · Move-out inspection{inspection.moveOutDate && `, ${day(inspection.moveOutDate)}`}{noTrade > 0 && ` · ${noTrade} without a trade`}</p>
      </header>
      {shown && <div ref={said} className="wo-said g-glass flat" role="status" tabIndex={-1}><b>Nothing was sent</b><span>This is a mock-up. With a real connection, {picked.length} {plural(picked.length, "work order")} would go across here.</span></div>}
      {list("Urgent", (shown ? picked : orders).filter((o) => o.urgent))}
      {list("Standard", (shown ? picked : orders).filter((o) => !o.urgent))}
      {sheet}
    </Screen>
  );
}
