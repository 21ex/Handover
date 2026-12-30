/* Every icon, drawn on 16 by 16 with one line weight. They take the colour of the words beside them and are never read out. */
const PATHS = {
  check: <path d="m3.5 8.5 3 3 6-7" />,
  next: <path d="M3 8h10M9 4l4 4-4 4" />,
  /** The one on a fold: it turns over when the fold is open. */
  down: <path className="k-turn" style={{ transformOrigin: "center" }} d="m4 6 4 4 4-4" />,
  "chevron-up": <path d="m4 10 4-4 4 4" />,
  "chevron-down": <path d="m4 6 4 4 4-4" />,
  back: <path d="M10 3.5 5.5 8l4.5 4.5" />,
  forward: <path d="M6 3.5 10.5 8 6 12.5" />,
  unsafe: <><path d="M5.5 1.75h5l3.75 3.75v5l-3.75 3.75h-5L1.75 10.5v-5z" /><path d="M8 4.75V8.5M8 11.1v.1" /></>,
  large: <path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" />,
  flip: <path d="M2.5 6.25h10L9.75 3.5M13.5 9.75h-10l2.75 2.75" />,
  close: <path d="m4 4 8 8M12 4l-8 8" />,
  search: <><circle cx="7" cy="7" r="4.25" /><path d="m10.25 10.25 3.25 3.25" /></>,
  camera: <><path d="M2 5.25h2.5l1.25-1.75h4.5l1.25 1.75H14v7.25H2z" /><circle cx="8" cy="8.75" r="2.25" /></>,
  plus: <path d="M8 3v10M3 8h10" />,
  again: <path d="M13 8a5 5 0 1 1-1.6-3.65M13 2.5v2.75h-2.75" />,
  note: <path d="m3 13 .6-2.6 6.9-6.9 2 2-6.9 6.9zM9 5l2 2" />,
  lock: <path d="M3.5 7.25h9v6.25h-9zM5.5 7.25V5a2.5 2.5 0 0 1 5 0v2.25" />,
  info: <><circle cx="8" cy="8" r="6" /><path d="M8 7.5v3.25M8 5.1v.1" /></>,
  file: <path d="M3.5 1.75H9l3.5 3.5v9h-9zM9 1.75v3.5h3.5" />,
  half: <path d="M5 8h6" />,
  download: <path d="M8 2.5v8M4.5 7.25 8 10.75l3.5-3.5M3 13.5h10" />,
  more: <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" strokeWidth="2.5" />,
};
export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => <svg className="k-i" viewBox="0 0 16 16" aria-hidden>{PATHS[name]}</svg>;

/** An H: a thin stem for then, a solid one for now. Takes the ink of the theme. */
export const Mark = () => <svg viewBox="0 0 16 16" aria-hidden><path d="M2 2h2v5h5V2h5v12H9V9H4v5H2z" /></svg>;
