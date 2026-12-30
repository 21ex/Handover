import { useEffect, useRef } from "react";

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
