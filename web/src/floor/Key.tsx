import type { Tone } from "../../../shared/map.ts";
import { Dot } from "./FloorMap.tsx";

/** What the colours on the map mean, with how many of each. */
export const Key = ({ tones }: { tones: { tone: Tone; name: string; count: number }[] }) => (tones.length === 0 ? null : (
  <ul className="f-key">{tones.map((t) => <li key={t.tone}><Dot tone={t.tone} /><span><b>{t.count}</b> {t.name}</span></li>)}</ul>
));
