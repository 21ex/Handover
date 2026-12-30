import type { legendOf } from "../../../shared/map.ts";
import { Dot } from "./FloorMap.tsx";

/** What the colours on the map mean, with how many of each. */
export const Key = ({ tones }: { tones: ReturnType<typeof legendOf> }) => (tones.length === 0 ? null : (
  <ul className="f-key">{tones.map((t) => <li key={t.name}><Dot tone={t.tone} suggested={t.suggested} /><span><b>{t.count}</b> {t.name}</span></li>)}</ul>
));
