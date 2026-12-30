import { useEffect, useRef, useState } from "react";
import type { Photo } from "../../../shared/types.ts";
import { GoButton, RoundButton } from "../kit/index.tsx";
import { photoUrl } from "../store.ts";
import { drawOutline } from "./outline.ts";
import { FullScreen } from "./parts.tsx";

/** Browsers only give the live camera to secure pages. Everywhere else the phone's own camera is used. */
export const cameraReady = () => window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia);

type Guide = "photo" | "outline";

/**
 * The live camera with the move-in photo over it, cut to the same shape, so both photos show the same view.
 * After the shot, the same slider fades between the two so the match can be checked before keeping it.
 */
export function LineUp({ before, name, onKeep, onClose, onPhoneCamera, onChoose }: { before: Photo; name: string; onKeep: (photo: Blob) => void; onClose: () => void; onPhoneCamera: () => void; onChoose: () => void }) {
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

  const tools = "Line up with move-in photo";
  if (state === "blocked") return (
    <FullScreen label={tools} className="w-blocked" onClose={onClose}>
      <h2>Match this photo</h2>
      <p>The camera is blocked or in use here. You can still add a photo.</p>
      <img src={photoUrl(before)} alt={`${name} at move-in`} />
      <div className="w-line-do">
        <RoundButton big name="Cancel" icon="close" onPress={onClose} />
        <div>
          <GoButton first="picture" icon={null} onPress={onChoose}>Choose from phone</GoButton>
          <GoButton quiet first="camera" icon={null} onPress={onPhoneCamera}>Phone’s camera</GoButton>
        </div>
      </div>
    </FullScreen>
  );

  const taken = state === "taken";
  return (
    <FullScreen label={tools} className="w-line" onClose={onClose}>
      <header className="w-line-top">
        <RoundButton name="Cancel" icon="close" onPress={onClose} />
        <p role="status">{state === "starting" ? "Starting the camera" : taken ? "Do they match?" : wide && !turned ? "Turn your phone sideways" : "Line up the edges"}</p>
        {light !== null && !taken ? <RoundButton name="Light" icon="damage" pressed={light} onPress={switchLight} /> : <span />}
      </header>
      <div className="w-stage-room">
        <div className="w-stage" style={{ aspectRatio: String(shape), ["--shape" as string]: shape }}>
          <video ref={video} playsInline muted hidden={taken} />
          <canvas ref={still} hidden={!taken} role="img" aria-label={`${name}, the photo you just took`} />
          <img src={photoUrl(before)} alt="" hidden={guide === "outline" && !taken} style={{ opacity: strength / 100 }} />
          <canvas ref={outline} aria-hidden hidden={guide !== "outline" || taken} style={{ opacity: Math.min(1, 0.25 + strength / 100) }} />
        </div>
      </div>
      <div className="w-line-tools">
        <label className="w-slide-bar">
          <span>Now</span>
          <input type="range" min={0} max={100} value={strength} onChange={(e) => setStrength(Number(e.target.value))} aria-label="How strongly the move-in photo shows" />
          <span>Move-in</span>
        </label>
        <div className="w-line-do">
          {taken ? <>
            <RoundButton big name="Take again" icon="again" onPress={() => { setStrength(45); setState("live"); }} />
            <GoButton icon="check" onPress={keep}>Keep this photo</GoButton>
          </> : <>
            <button type="button" className="w-guide" aria-pressed={guide === "outline"} onClick={() => setGuide(guide === "outline" ? "photo" : "outline")}>Outline</button>
            <button type="button" className="w-shutter" aria-label="Take photo" disabled={state !== "live"} onClick={shoot} />
            <span />
          </>}
        </div>
      </div>
    </FullScreen>
  );
}
