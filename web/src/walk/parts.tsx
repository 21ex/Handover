import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { plural } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { RoomArt } from "../art/index.tsx";
import { Glyph, GoButton, Panel, RoundButton, Screen, TopBar, useModal } from "../kit/index.tsx";
import { STEPS } from "../steps.tsx";
import { actions, useSaveState, useSignal } from "../store.ts";
import { Link } from "../ui.tsx";
import { isLit, paths, type RoomInfo } from "./where.ts";

/** Every screen of the walk: a way back, whether it is saved, and the main button within thumb reach. `side` is the building, from 900 px. */
export function WalkScreen({ id, back, title, right, side, dock, light, floor, className, children }: {
  id: string; /** It is about a 3D floor. See Screen. */ floor?: boolean; light?: string; back?: { name: string; to: string }; title?: string; right?: ReactNode; side?: ReactNode; dock?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <Screen
      className={className ? `w-screen ${className}` : "w-screen"} title={title === STEPS.walk ? title : title && `${title} · ${STEPS.walk}`} side={side} sideName="The apartment" dock={dock} light={light} floor={floor}
      top={<><TopBar left={back && <RoundButton name={back.name} icon="back" to={back.to} />} title={title} right={right} /><SaveStatus id={id} /></>}
    >
      <Refused id={id} />
      {children}
    </Screen>
  );
}

/** True when this page can open again with no signal, null while that isn't known yet. Plain http pages never can. */
export function useReopens(): boolean | null {
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  const [can, setCan] = useState<boolean | null>(() => (!sw ? false : sw.controller ? true : null));
  useEffect(() => {
    if (!sw || can) return;
    const look = () => setCan(Boolean(sw.controller));
    // The first visit takes a few seconds to keep a copy.
    const t = setTimeout(look, 5000);
    sw.addEventListener("controllerchange", look);
    return () => { clearTimeout(t); sw.removeEventListener("controllerchange", look); };
  }, [sw, can]);
  return can;
}

function SaveStatus({ id }: { id: string }) {
  const s = useSaveState();
  const refused = s.refused.some((c) => c.inspectionId === id);
  // Writing to the phone takes a few thousandths of a second. Only mention it if it takes longer.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!s.saving) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 200);
    return () => clearTimeout(t);
  }, [s.saving]);

  // Without the app kept on the phone (plain http pages can't), a reload needs signal.
  const kept = useReopens();
  const words = slow ? "Saving"
    : !s.durable && s.waiting ? "Not sent yet. Keep this page open"
    : !s.signal ? `No signal. Your work is saved on this phone.${kept ? "" : " Keep this page open."}`
    : s.waiting ? `Saved on this phone, ${s.waiting} to send`
    : refused ? "Everything else is saved and sent"
    : "Saved and sent";
  return <p className="w-status" role="status" data-alert={!s.signal || !s.durable || refused || undefined}><span>{!s.signal && !slow && <Glyph name="offline" />}{words}</span></p>;
}

function Refused({ id }: { id: string }) {
  const all = useSaveState().refused.filter((c) => c.inspectionId === id), refused = all.length;
  if (!refused || location.search === "?view=refused") return null;
  return <Link to={paths.refused(id)} className="w-pill g-glass w-refused"><Glyph name="info" /><span>{refused} {plural(refused, all.every((c) => c.kind === "addPhoto") ? "photo" : "change")} couldn’t be saved. See why.</span><Glyph name="forward" /></Link>;
}

/** A finished report can't change until someone reopens it. */
export function Finished({ inspection }: { inspection: Inspection }) {
  const signal = useSignal();
  const [busy, setBusy] = useState(false);
  if (!inspection.finishedAt) return null;
  const reopen = () => {
    setBusy(true);
    void actions.finish(inspection.id, false).catch(() => {}).finally(() => setBusy(false));
  };
  return (
    <div className="w-finished" role="note">
      <p>This report is finished. Reopen it to change anything.</p>
      <GoButton quiet icon={null} busy={busy} disabled={!signal} onPress={reopen}>Reopen</GoButton>
    </div>
  );
}

/** What was lit the last time each place showed its lights, so a light that came on elsewhere comes on in front of the person. */
const seen = new Map<string, readonly string[]>();
/** Remembers how the building looked when the walk was opened, if it hasn't been on screen yet. */
export function noteLights(id: string, lit: readonly string[]) {
  if (!seen.has(`building/${id}`)) seen.set(`building/${id}`, lit);
}
export function useLights(place: "building" | "room", id: string, lit: readonly string[]): { shown: readonly string[]; fresh: string } {
  const key = `${place}/${id}`;
  const now = lit.join("\n");
  const [state, setState] = useState(() => ({ shown: seen.get(key) ?? lit, fresh: "" }));
  useEffect(() => {
    const before = seen.get(key) ?? lit;
    if (before.join("\n") === now) {
      seen.set(key, lit);
      return setState((s) => (s.shown.join("\n") === now ? s : { shown: lit, fresh: "" }));
    }
    // A breath first, so the eye is on the room. Nothing waits for it: every button already works.
    // It only counts as seen once it is on, so leaving before that shows it in the next place.
    const t = setTimeout(() => {
      seen.set(key, lit);
      const fresh = lit.find((r) => !before.includes(r)) ?? "";
      if (fresh) navigator.vibrate?.(12);
      setState({ shown: lit, fresh });
    }, 320);
    return () => clearTimeout(t);
  }, [key, now]);
  return state;
}

/** One room, large. Its light comes on when its last item gets an answer. */
export function RoomPicture({ id, room }: { id: string; room: RoomInfo }) {
  const { shown } = useLights("room", `${id}/${room.name}`, isLit(room) ? [room.name] : []);
  return <div className="w-hero" data-lit={shown.length > 0 || undefined}><RoomArt name={room.name} lit={shown.length > 0} big /></div>;
}

/** The room on the stage, and everything about it in the panel. `float` lies on the picture, just over the panel. */
export function RoomCard({ id, room, title, line, more, float, stage, children }: { id: string; room: RoomInfo; /** Stands on the stage in place of the picture. */ stage?: ReactNode; title: string; line?: ReactNode; more?: ReactNode; float?: ReactNode; children: ReactNode }) {
  return <><div className="g-stage">{stage ?? <RoomPicture id={id} room={room} />}{float}</div><Panel title={title} line={line} aside={more} className="w-rise">{children}</Panel></>;
}

/** A press that lands just after the item changed was meant for the one before. */
const TOO_SOON = 500;
export function useSettled(key: string): () => boolean {
  const since = useRef({ key: "", at: 0 });
  useLayoutEffect(() => {
    since.current = { key, at: performance.now() };
  }, [key]);
  return () => since.current.key === key && performance.now() - since.current.at > TOO_SOON;
}

/**
 * A text box that saves on every letter. While someone is typing, the box is theirs:
 * an answer from the server never changes the words or moves the cursor.
 */
export function TextBox({ id, label, bare, value, onChange, placeholder, rows = 1, autoFocus, disabled, maxLength = 2000 }: {
  id: string; label: string; /** Only screen readers get the label. The placeholder says it to everyone else. */ bare?: boolean;
  value: string; onChange: (text: string) => void; placeholder?: string; rows?: number; autoFocus?: boolean; disabled?: boolean; maxLength?: number;
}) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current!;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
    };
    fit();
    // Turning the phone changes how many lines the words take, and so does the font arriving a moment later.
    addEventListener("resize", fit);
    document.fonts.addEventListener("loadingdone", fit);
    return () => { removeEventListener("resize", fit); document.fonts.removeEventListener("loadingdone", fit); };
  }, [text]);
  return (
    <div className="w-field" data-bare={bare || undefined}>
      <label htmlFor={id} className={bare ? "sr-only" : undefined}>{label}</label>
      <textarea
        id={id} ref={box} rows={rows} value={text} placeholder={placeholder} autoFocus={autoFocus} disabled={disabled} maxLength={maxLength} enterKeyHint="done"
        onFocus={() => (typing.current = true)}
        onBlur={() => (typing.current = false)}
        onChange={(e) => { setText(e.target.value); onChange(e.target.value); }}
        // Notes are one line most of the time, so Enter puts the keyboard away. Shift and Enter starts a new line.
        onKeyDown={(e) => { if (rows === 1 && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }}
      />
    </div>
  );
}

/** A window over the whole phone, for the camera. Escape and the browser's own rules for focus come with it. */
export function FullScreen({ label, className = "", onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  return <dialog ref={useModal()} className={`w-full ${className}`} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }}>{children}</dialog>;
}
