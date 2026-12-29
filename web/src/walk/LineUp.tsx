import { useEffect, useRef, useState } from "react";
import type { Photo } from "../../../shared/types.ts";
import { photoUrl } from "../store.ts";
import { drawOutline } from "./outline.ts";
import { Sheet } from "./parts.tsx";

/** Browsers only give the live camera to secure pages. Everywhere else the phone's own camera is used. */
export const cameraReady = () => window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia);

type Guide = "photo" | "outline";

/**
 * The live camera with the move-in photo over it, cut to the same shape, so both photos show the same view.
 * After the shot, the same slider fades between the two so the match can be checked before keeping it.
 */
export function LineUp({ before, name, onKeep, onClose, onPhoneCamera }: { before: Photo; name: string; onKeep: (photo: Blob) => void; onClose: () => void; onPhoneCamera: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const outline = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"starting" | "live" | "taken" | "blocked">("starting");
  const [strength, setStrength] = useState(45);
  const [guide, setGuide] = useState<Guide>("photo");
  const [light, setLight] = useState<boolean | null>(null); // null: this camera has no light to control
  const [turned, setTurned] = useState(() => innerWidth > innerHeight);
  const shape = before.width && before.height ? before.width / before.height : 4 / 3;
  const wide = shape > 1.05;

  useEffect(() => {
    let open = true;
    const start = async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
        if (!open) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        const track = s.getVideoTracks()[0]!;
        if ((track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setLight(false);
        track.onended = () => open && setState((now) => (now === "taken" ? now : "blocked"));
        video.current!.srcObject = s;
        await video.current!.play();
        if (open) setState("live");
      } catch {
        if (open) setState("blocked");
      }
    };
    void start();
    const turn = () => setTurned(innerWidth > innerHeight);
    addEventListener("resize", turn);
    return () => {
      open = false;
      removeEventListener("resize", turn);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (guide === "outline") void drawOutline(outline.current!, photoUrl(before));
  }, [guide, before]);

  const shoot = () => {
    const v = video.current!;
    const c = still.current!;
    // Keep only what was visible: the middle of the camera's picture, cut to the move-in photo's shape.
    const w = Math.min(v.videoWidth, v.videoHeight * shape);
    const h = w / shape;
    c.width = Math.round(w);
    c.height = Math.round(h);
    c.getContext("2d")!.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, c.width, c.height);
    navigator.vibrate?.(15);
    setState("taken");
  };
  const keep = () => still.current!.toBlob((b) => b && onKeep(b), "image/jpeg", 0.92);
  const switchLight = () => {
    const on = !light;
    void stream.current?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).then(() => setLight(on), () => setLight(null));
  };

  if (state === "blocked") return (
    <Sheet label="Line up with move-in photo" className="w-line w-blocked" onClose={onClose}>
      <h2>The live camera isn’t available</h2>
      <p>It may be turned off for this page, or in use by another app. Use your phone’s camera and match this move-in photo by eye.</p>
      <img src={photoUrl(before)} alt={`${name} at move-in`} />
      <div className="w-sheet-bar">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" onClick={onPhoneCamera}>Use the phone’s camera</button>
      </div>
    </Sheet>
  );

  const taken = state === "taken";
  return (
    <Sheet label="Line up with move-in photo" className="w-line" onClose={onClose}>
      <p className="w-line-tip" role="status">
        {state === "starting" ? "Starting the camera" : taken ? "Slide to check the match" : wide && !turned ? "The move-in photo is wide. Turn your phone sideways." : "Move until the edges meet"}
      </p>
      <div className="w-stage-room">
        <div className="w-stage" style={{ aspectRatio: String(shape), ["--shape" as string]: shape }}>
          <video ref={video} playsInline muted hidden={taken} />
          <canvas ref={still} hidden={!taken} role="img" aria-label={`${name}, the photo you just took`} />
          <img src={photoUrl(before)} alt="" hidden={guide === "outline" && !taken} style={{ opacity: strength / 100 }} />
          <canvas ref={outline} aria-hidden hidden={guide !== "outline" || taken} style={{ opacity: Math.min(1, 0.25 + strength / 100) }} />
        </div>
      </div>
      <div className="w-line-tools">
        <label className="w-slide">
          <span>{taken ? "Now" : "Camera"}</span>
          <input type="range" min={0} max={100} value={strength} onChange={(e) => setStrength(Number(e.target.value))} aria-label="How strongly the move-in photo shows" />
          <span>Move-in</span>
        </label>
        {!taken && (
          <div className="w-tabs" role="group" aria-label="What to show over the camera">
            <button type="button" aria-pressed={guide === "photo"} onClick={() => setGuide("photo")}>Faint photo</button>
            <button type="button" aria-pressed={guide === "outline"} onClick={() => setGuide("outline")}>Outline</button>
            {light !== null && <button type="button" aria-pressed={light} onClick={switchLight}>Light</button>}
          </div>
        )}
        <div className="w-sheet-bar">
          {taken ? (
            <>
              <button type="button" className="btn" onClick={() => { setStrength(45); setState("live"); }}>Take again</button>
              <button type="button" className="btn primary" onClick={keep}>Keep this photo</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
              <button type="button" className="btn primary" disabled={state !== "live"} onClick={shoot}>Take photo</button>
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}
