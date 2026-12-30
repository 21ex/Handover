import { useEffect, useId, useRef, useSyncExternalStore } from "react";

const nothingHasFocus = () => !document.activeElement || document.activeElement === document.body;

/** Puts the focus on the page's heading, so a keyboard or screen reader starts at the top of what is new. Never scrolls. */
export function focusHeading(): boolean {
  const heading = document.querySelector<HTMLElement>("h1");
  if (!heading) return false;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  return true;
}

/**
 * After a change of page the link that was pressed is gone, and the focus with it. This gives it to the new heading,
 * waiting for the heading if the page is still loading. Not on the first load, and never if something else has taken it,
 * such as the item the address names.
 */
export function useHeadingFocus(page: string) {
  const last = useRef(page);
  useEffect(() => {
    if (last.current === page) return;
    last.current = page;
    let frame = 0;
    // A frame later, so an item that the page opens by itself comes first.
    const look = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { if (!nothingHasFocus() || focusHeading()) stop(); });
    };
    const arriving = new MutationObserver(look);
    const stop = () => {
      arriving.disconnect();
      cancelAnimationFrame(frame);
      removeEventListener("keydown", stop);
      removeEventListener("pointerdown", stop);
    };
    arriving.observe(document.getElementById("root")!, { childList: true, subtree: true });
    // Someone who has already moved on keeps their place.
    addEventListener("keydown", stop);
    addEventListener("pointerdown", stop);
    look();
    return stop;
  }, [page]);
}

/**
 * Opens a <dialog> over the page as soon as it is drawn. The browser keeps the focus inside and closes it on Escape.
 * When it goes away the focus returns to what opened it, or to the heading if that is gone, also when React removes it before the browser has closed it.
 */
export function useModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const box = dialog.current!;
    if (!box.open) {
      opener.current = document.activeElement;
      box.showModal();
    }
    return () => {
      requestAnimationFrame(() => {
        if (box.isConnected || !nothingHasFocus()) return;
        const back = opener.current;
        if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
        else focusHeading(); // what opened it is gone, such as a photo that was just removed
      });
    };
  }, []);
  return dialog;
}

/**
 * The Back button closes what is open instead of leaving the page. Opening adds a step to the history, and closing any other way
 * takes it off again. Moving to another page while it is open leaves that page alone.
 */
export function useBackCloses(close: () => void) {
  const id = useId();
  const latest = useRef(close);
  latest.current = close;
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    clearTimeout(leaving.current); // only drawn twice, as React does while developing
    const here = () => history.state?.over === id;
    if (!here()) history.pushState({ over: id }, "");
    const back = () => { if (!here()) latest.current(); };
    addEventListener("popstate", back);
    return () => {
      removeEventListener("popstate", back);
      leaving.current = setTimeout(() => { if (here()) history.back(); });
    };
  }, [id]);
}

/** Whether a width rule holds right now, for the few places where the page itself differs and not only its layout. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore((fn) => {
    const list = matchMedia(query);
    list.addEventListener("change", fn);
    return () => list.removeEventListener("change", fn);
  }, () => matchMedia(query).matches);
}

/** A phone shows the list or the item, never both, and folds the steps into one button. The same width as in parts.css. */
export const usePhone = () => useMedia("screen and (max-width: 720px)");
