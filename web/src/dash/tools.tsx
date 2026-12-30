import { Glyph } from "../kit/index.tsx";

/* The small controls above a table or a gallery. */
export const SearchBox = ({ value, onChange, name }: { value: string; onChange: (text: string) => void; name: string }) => (
  <label className="d-search"><Glyph name="search" /><span className="sr-only">{name}</span><input type="search" value={value} placeholder="Search" onChange={(e) => onChange(e.target.value)} /></label>
);
export const Pick = ({ name, value, onChange, all, options }: { name: string; value: string; onChange: (value: string) => void; all: string; options: { value: string; name: string }[] }) => (
  <label className="d-select" data-on={value !== "" || undefined}><span className="sr-only">{name}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}><option value="">{all}</option>{options.map((o) => <option key={o.value} value={o.value}>{o.name}</option>)}</select>
  </label>
);
