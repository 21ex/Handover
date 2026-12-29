import { useEffect, useRef, useState } from "react";

/** The part of the browser's speech recognition this uses. TypeScript has no types for it. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
/** Browsers only allow the microphone on secure pages. On plain http the keyboard's own microphone still works. */
const Recognizer = (): (new () => Recognition) | undefined => (!window.isSecureContext ? undefined : (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone isn’t allowed on this page. Type instead, or use the microphone on your keyboard.",
  "audio-capture": "No microphone was found. Type instead.",
  network: "Listening needs signal on this phone. Type instead, or use the microphone on your keyboard.",
};
const OTHER = "Listening doesn’t work in this browser. Type instead, or use the microphone on your keyboard.";
const join = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join(" ");

/** Turns speech into words as they are said. Browsers stop listening after a pause, so this starts again until told to stop. */
export function useSpeech(onWords: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState("");
  const now = useRef<{ rec: Recognition; wanted: boolean; done: () => void } | null>(null);
  const heard = useRef(onWords);
  heard.current = onWords;

  const start = (already: string) => {
    const Rec = Recognizer();
    if (!Rec || now.current) return;
    setProblem("");
    const rec = new Rec();
    const run = { rec, wanted: true, done: () => {} };
    now.current = run;
    let before = already;
    let session = "";
    rec.lang = navigator.language || "en-CA";
    rec.interimResults = true;
    // Android repeats earlier words in this mode. There it listens one phrase at a time instead.
    rec.continuous = !/android/i.test(navigator.userAgent);
    rec.onresult = (e) => {
      session = Array.from(e.results, (r) => r[0]!.transcript.trim()).join(" ");
      heard.current(join(before, session));
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      run.wanted = false;
      setProblem(PROBLEMS[e.error === "service-not-allowed" ? "not-allowed" : e.error] ?? OTHER);
    };
    rec.onend = () => {
      before = join(before, session);
      session = "";
      if (run.wanted) {
        try {
          return rec.start();
        } catch {
          setProblem(OTHER);
        }
      }
      now.current = null;
      setListening(false);
      run.done();
    };
    try {
      rec.start();
      setListening(true);
    } catch {
      now.current = null;
      setProblem(OTHER);
    }
  };

  /** Comes back when the last words are in. */
  const stop = async (hadWords: () => boolean) => {
    const run = now.current;
    if (!run) return;
    await new Promise<void>((ok) => {
      run.wanted = false;
      run.done = ok;
      run.rec.stop();
      setTimeout(ok, 2500);
    });
    if (!hadWords()) setProblem("Nothing was heard. Try again a little closer, or type instead.");
  };

  useEffect(() => () => {
    const run = now.current;
    if (!run) return;
    run.wanted = false;
    run.rec.abort();
  }, []);

  return { supported: Boolean(Recognizer()), listening, problem, start, stop };
}
