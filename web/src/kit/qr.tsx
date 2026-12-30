import qrcode from "qrcode-generator";
import { useMemo } from "react";

/** An address as a QR code, dark on white with room around it, so any phone's camera reads it. Drawn here, never asked for online. */
export function Qr({ text, name }: { text: string; name: string }) {
  const { path, size } = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(text);
    code.make();
    const n = code.getModuleCount();
    let path = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { path, size: n + 8 };
  }, [text]);
  return <svg className="k-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={name} shapeRendering="crispEdges"><path d={path} /></svg>;
}
