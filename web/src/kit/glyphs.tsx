/* The icons of the glass parts, drawn on 24 by 24 with one line weight. They take the colour of the words beside them and are never read out. */
const dot = { fill: "currentColor", stroke: "none" } as const;
const PATHS = {
  back: <path d="m15 5-7 7 7 7" />,
  forward: <path d="m9 6 6 6-6 6" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  more: <g {...dot}><circle cx="5.5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="18.5" cy="12" r="1.8" /></g>,
  camera: <><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2L9 5h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5z" /><circle cx="12" cy="12.3" r="3.4" /></>,
  picture: <><rect x="4" y="5" width="16" height="14" rx="2.5" /><path d="m4.5 16.5 4.5-4.5 3.5 3.5 2.5-2.5 4.5 4.5" /><circle cx="15.3" cy="9" r=".6" /></>,
  mic: <><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" /></>,
  check: <path d="M5 12.5 9.5 17 19 7.5" />,
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  plus: <path d="M12 5v14M5 12h14" />,
  wear: <><path d="M12 4a8 8 0 1 0 8 8" /><path d="M12 7.5V12l3 2" /><path d="M15.5 4.7h.1M18.7 7.5h.1" strokeWidth="2.6" /></>,
  damage: <path d="M4.500 4.500h15v15h-15zM13.500 4.500l-3 4.500 3.500 2.500-3 4 1.500 4" />,
  maintenance: <path d="M14.7 6.3a4.3 4.3 0 0 1 5.1-1.6l-2.9 2.9.5 2.1 2.1.5 2.3-2.3a4.3 4.3 0 0 1-6.1 4.7l-7 7a2 2 0 0 1-2.9-2.9l7-7a4.3 4.3 0 0 1 1.9-3.4z" transform="translate(-1.2 .3)" />,
  score: <path d="M5 19v-6M12 19V5M19 19v-9" />,
  unsafe: <path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3zM12 7.5V13M12 16.3v.1" />,
  share: <path d="M12 15V4M8 7.5l4-4 4 4M6 11.5H5v9h14v-9h-1" />,
  download: <path d="M12 4v11M8 11.5l4 4 4-4M5 19.5h14" />,
  print: <path d="M7 9V4h10v5M7 17H4.5V9h15v8H17M7 14h10v6H7z" />,
  list: <path d="M9 7h11M9 12h11M9 17h11M4.5 7h.1M4.5 12h.1M4.5 17h.1" />,
  pencil: <path d="m4.5 19.5.9-4L16 5l3 3L8.5 18.6zM13.8 7.2l3 3" />,
  again: <path d="M19 12a7 7 0 1 1-2.2-5.1M19 4v3.5h-3.5" />,
  undo: <path d="M8.5 5 4.5 9l4 4M5 9h9a5 5 0 0 1 0 10h-3" />,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  trash: <path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v5.5M13.5 10.5v5.5" />,
  search: <><circle cx="10.8" cy="10.8" r="6" /><path d="m15.3 15.3 4.7 4.7" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11.2V16M12 8v.1" /></>,
  file: <path d="M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5" />,
  record: <path d="M6 3.5h12v17H6zM9.5 8h5M9.5 12h5M9.5 16h2.5" />,
  compare: <><rect x="3.5" y="5" width="7.5" height="14" rx="2" /><rect x="13" y="5" width="7.5" height="14" rx="2" /></>,
  lock: <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  offline: <path d="M4 4l16 16M8.5 15.5a5 5 0 0 1 6-.8M5.3 12a9.5 9.5 0 0 1 4-2.3M13 9.2a9.5 9.5 0 0 1 5.7 2.8M12 19v.1" />,
};
export type GlyphName = keyof typeof PATHS;

export const Glyph = ({ name }: { name: GlyphName }) => <svg className="g-i" viewBox="0 0 24 24" aria-hidden>{PATHS[name]}</svg>;
