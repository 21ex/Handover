import { useEffect, useSyncExternalStore } from "react";
import { RoundButton } from "./glass.tsx";

/* Reading aloud, with the voice the phone or computer already has. Nothing is sent anywhere. One thing is read at a time. */
const can = typeof speechSynthesis !== "undefined";
let speaking = "";
const listeners = new Set<() => void>();
const now = (id: string) => { speaking = id; listeners.forEach((fn) => fn()); };

export function stopReading() {
  if (!can || !speaking) return;
  now("");
  speechSynthesis.cancel();
}
function read(id: string, text: string) {
  speechSynthesis.cancel();
  now(id);
  // Some browsers go quiet in the middle of a long text, so each sentence is its own.
  const parts = text.match(/[^.!?\n]+[.!?]*/g)?.map((t) => t.trim()).filter(Boolean) ?? [];
  parts.forEach((t, n) => {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "en-US";
    if (n === parts.length - 1) u.onend = () => { if (speaking === id) now(""); };
    u.onerror = () => { if (speaking === id) now(""); };
    speechSynthesis.speak(u);
  });
}

/** A round button that reads `text` aloud, and stops when it is pressed again or the page changes. Not drawn where there is no voice. */
export function ReadAloud({ id, text, name = "Read aloud" }: { id: string; text: string; name?: string }) {
  const on = useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => speaking === id);
  useEffect(() => () => { if (speaking === id) stopReading(); }, [id]);
  if (!can || !text.trim()) return null;
  return <RoundButton name={on ? "Stop reading" : name} word={on ? "Stop" : "Listen"} icon={on ? "stop" : "sound"} pressed={on} onPress={() => (on ? stopReading() : read(id, text))} />;
}
