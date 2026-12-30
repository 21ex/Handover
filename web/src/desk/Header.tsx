import { useState } from "react";
import type { Inspection } from "../../../shared/types.ts";
import { MenuSheet, RoundButton, TopBar } from "../kit/index.tsx";

export type DeskView = "record" | "walk" | "review" | "report" | "fix";

/** The bar on top of a page: back to the apartment, or to all of them, and the "..." menu once there is an inspection. */
export function Header({ inspection, current }: { inspection: Inspection | null; current?: DeskView }) {
  const [open, setOpen] = useState(false);
  const home = location.pathname === "/";
  return (
    <>
      <TopBar
        left={!home && <RoundButton name={inspection ? "Back to the apartment" : "All apartments"} icon="back" to={inspection ? `/i/${inspection.id}/walk` : "/"} />}
        right={inspection && <RoundButton name="Menu" icon="more" onPress={() => setOpen(true)} />}
      />
      {open && inspection && <MenuSheet inspection={inspection} current={current === "walk" ? undefined : current} onClose={() => setOpen(false)} />}
    </>
  );
}
