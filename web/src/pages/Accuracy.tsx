import { useEffect, useState } from "react";
import { plainError } from "../desk/format.ts";
import { Panel, RoundButton, Screen, TopBar, WaitScreen } from "../kit/index.tsx";
import { request } from "../walk/request.ts";

/* The part of eval/results.json this page shows. eval/results.md has the rest: every rule, every miss and what the test can't tell. */
interface Case { kind: "label" | "new_mark"; answer: string; alsoAccept: string[]; outcome: "right" | "unsure" | "wrong" | "failed"; rules: Record<string, string> }
interface Half { labels: { total: number; right: number; rules: { name: string; right: number }[] }; cases: Case[] }

export default function Accuracy(_: { id: string; room?: string }) {
  const [half, setHalf] = useState<Half | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    // Only the items that were kept aside, never the practice ones.
    request<{ held_back: Half | null }>("GET", "/accuracy").then((r) => (r.held_back ? setHalf(r.held_back) : setProblem("Not tested yet")), (e) => setProblem(plainError(e)));
  }, []);
  if (!half && !problem) return <WaitScreen />;
  return (
    <Screen className="acc" title="AI accuracy · Handover" top={<TopBar left={<RoundButton name="All apartments" icon="back" to="/" />} title="AI accuracy" />}>
      {half ? <Result half={half} /> : <Panel title="AI accuracy" line={problem} />}
    </Screen>
  );
}

/** One window for each item, in the order they were tested. The light is on where the answer was right. */
function Result({ half: { labels, cases } }: { half: Half }) {
  const best = labels.rules.reduce((a, b) => (b.right > a.right ? b : a));
  const tested = cases.filter((c) => c.kind === "label");
  return (
    <>
      <div className="g-stage acc-stage"><div className="acc-tower" aria-hidden>{tested.map((c, n) => <i key={n} data-on={c.outcome === "right" || undefined} style={{ animationDelay: `${n * 22}ms` }} />)}</div></div>
      <Panel title={`${labels.right} of ${labels.total} right`} line={`We tested it on ${labels.total} made-up notes. ${labels.right === labels.total ? "Each square is one note it labelled correctly." : "Each square is one note. The bright ones it labelled correctly."}`}>
        <p className="acc-more">Real notes may be harder. A simple rule without AI got {best.right} of {labels.total} right.</p>
        <p className="acc-more">The AI is sent each item’s name, room, age, ratings, notes and photos, and any floor plan or spoken words you give it. A person decides every label.</p>
      </Panel>
    </>
  );
}
