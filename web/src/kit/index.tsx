import { useEffect, useSyncExternalStore } from "react";

/* The one place a page says something in passing. Every desk page has it, through DeskPage. */
const SHOWN_FOR = 5000;
let message = { text: "", show: false, turn: 0 };
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const say = (text: string, show: boolean) => {
  clearTimeout(timer);
  message = { text, show, turn: message.turn + 1 };
  if (text) timer = setTimeout(() => say("", false), SHOWN_FOR);
  listeners.forEach((fn) => fn());
};

/** Says something once. Screen readers always hear it. With `show`, it is also on screen for five seconds. */
export const tell = (text: string, { show = false }: { show?: boolean } = {}) => say(text, show);

/** Belongs to DeskPage. It is always on the page, because a region that arrives with its words in it isn't read out. */
export function Messages() {
  const { text, show, turn } = useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => message);
  useEffect(() => () => { if (message.text) say("", false); }, []);
  // A new turn makes a new element, so the same words are shown and read out again.
  return <p className="k-tell" role="status" data-show={show || undefined}>{text && <span key={turn}>{text}</span>}</p>;
}
