import { useEffect, useState, type ReactNode } from "react";
import { fixList, summarize } from "../../../shared/compare.ts";
import type { Health, Inspection } from "../../../shared/types.ts";
import { useHealth } from "../desk/Page.tsx";
import { Glyph, Messages, MenuSheet, RoundButton, Sheet, TopBar, useDesk, type GlyphName } from "../kit/index.tsx";
import { nameOf, PhoneAddress, phoneAddress } from "../pages/Home.tsx";
import { STEPS } from "../steps.tsx";
import { useLoaded } from "../store.ts";
import { Link } from "../ui.tsx";
import { countPhotos } from "./data.ts";

/** On a computer every page stands beside this menu. On a phone and on paper there is only the page. */
export function Shell({ id, view, children }: { id: string; view: string; children: ReactNode }) {
  const desk = useDesk();
  const health = useHealth();
  const inspection = useLoaded(id);
  const [phone, setPhone] = useState(false);
  // The page keeps its place in the tree either way, so turning a tablet never throws away what is on it.
  return (
    <div className={desk ? "d-app" : "d-none"} data-view={view}>
      {desk && <nav className="d-nav" aria-label="Handover">
        <Link to="/" className="d-brand" aria-label="Handover, all apartments"><Mark /><b>Handover</b></Link>
        <Row to="/" icon="home" on={view === "home" || view === "new"}>Apartments</Row>
        <Row to="/insights" icon="score" on={view === "insights"}>Insights</Row>
        {inspection && <ApartmentRows inspection={inspection} view={view} />}
        <div className="d-nav-end">
          <button type="button" className="d-row" title="Open on a phone" aria-haspopup="dialog" onClick={() => setPhone(true)}><Glyph name="phone" /><span>Open on a phone</span></button>
          <AiRow health={health} on={view === "accuracy"} />
        </div>
      </nav>}
      <div className="d-page">{children}</div>
      {desk && phone && (
        <Sheet title="Open on a phone" onClose={() => setPhone(false)}>
          <PhoneAddress address={phoneAddress(health) && `${phoneAddress(health)}${inspection ? `/i/${inspection.id}/walk` : ""}`} />
        </Sheet>
      )}
    </div>
  );
}

const Mark = () => <svg viewBox="0 0 24 24" aria-hidden><path d="M3 11 12 4l9 7v9H3z" /><circle cx="12" cy="14" r="2.6" /></svg>;

function Row({ to, icon, on, n, children }: { to: string; icon: GlyphName; on: boolean; n?: number; children: string }) {
  return <Link to={to} className="d-row" title={children} aria-current={on ? "page" : undefined}><Glyph name={icon} /><span>{children}</span>{n ? <small>{n}</small> : null}</Link>;
}

function ApartmentRows({ inspection, view }: { inspection: Inspection; view: string }) {
  const s = summarize(inspection.items);
  const at = `/i/${inspection.id}`;
  return (
    <div className="d-group" role="group" aria-label={nameOf(inspection)}>
      <p title={nameOf(inspection)}>{nameOf(inspection)}</p>
      <Row to={at} icon="map" on={view === "" || view === "map"}>Overview</Row>
      <Row to={`${at}/record`} icon="record" on={view === "record" || view === "movein"}>{STEPS.record}</Row>
      <Row to={`${at}/walk`} icon="walk" on={view === "walk"} n={s.total - s.entered}>{STEPS.walk}</Row>
      <Row to={`${at}/review`} icon="compare" on={view === "review"} n={s.toDecide - s.decided}>{STEPS.review}</Row>
      <Row to={`${at}/report`} icon="file" on={view === "report"}>{STEPS.report}</Row>
      <Row to={`${at}/photos`} icon="picture" on={view === "photos"} n={countPhotos(inspection.items)}>Photos</Row>
      <Row to={`${at}/items`} icon="table" on={view === "items"} n={s.total}>All items</Row>
      <Row to={`${at}/fix`} icon="maintenance" on={view === "fix" || view === "orders"} n={fixList(inspection.items).length}>Fix list</Row>
    </div>
  );
}

const AiRow = ({ health, on }: { health: Health | null; on: boolean }) => (
  <Link to="/accuracy" className="d-row" title={health?.ai.ready === false ? `AI is off. ${health.ai.why}` : "AI accuracy"} aria-current={on ? "page" : undefined}>
    <Glyph name="info" /><span>AI accuracy</span>{health && <small className="d-ai" data-on={health.ai.ready || undefined}>{health.ai.ready ? "On" : "Off"}</small>}
  </Link>
);

/** A dashboard page: its title, what can be done, and the page. On a phone it gets the way back that the menu gives on a computer. */
export function DashPage({ title, name, todo, line, actions, inspection, className, children }: { title: string; name?: string; /** What to do here, in 12 words at most. */ todo?: string; line?: ReactNode; actions?: ReactNode; inspection?: Inspection; className?: string; children: ReactNode }) {
  const desk = useDesk();
  const [menu, setMenu] = useState(false);
  useEffect(() => { document.title = name ?? title; return () => { document.title = "Handover"; }; }, [name, title]);
  return (
    <div className={`g-screen d-screen${className ? ` ${className}` : ""}`}>
      <div className="g-bg" aria-hidden />
      <a className="g-skip" href="#main">Skip to the main part</a>
      {!desk && <TopBar left={<RoundButton name={inspection ? "Back to the apartment" : "All apartments"} icon="back" to={inspection ? `/i/${inspection.id}/walk` : "/"} />} right={inspection && <RoundButton name="Menu" icon="more" onPress={() => setMenu(true)} />} />}
      <main id="main" className="d-main" tabIndex={-1}>
        <header className="d-head"><div><h1 tabIndex={-1}>{title}</h1>{todo && <p className="d-todo">{todo}</p>}{line && <p>{line}</p>}</div>{actions && <div className="d-actions">{actions}</div>}</header>
        {children}
      </main>
      {menu && inspection && <MenuSheet inspection={inspection} onClose={() => setMenu(false)} />}
      <Messages />
    </div>
  );
}
