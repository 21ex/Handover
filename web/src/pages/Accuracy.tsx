import { useEffect, useState } from "react";
import { plainError } from "../desk/format.ts";
import { Panel, RoundButton, Screen, TopBar, WaitScreen } from "../kit/index.tsx";
import { request } from "../walk/request.ts";

/* The part of eval/results.json this page shows. eval/results.md has the rest: every rule, every miss and what the test can't tell. */
interface Case { kind: "label" | "new_mark"; answer: string; alsoAccept: string[]; outcome: "right" | "unsure" | "wrong" | "failed"; rules: Record<string, string> }
interface Scored { total: number; right: number; rules: { name: string; right: number }[] }
interface Half { labels: Scored; marks: Scored; cases: Case[] }
/** Notes too vague for one label, from eval/unclear-results.json. A warning is no label picked, or a second one named. */
interface Unclear { total: number; notPicked: number; secondLabel: number; cases: { id: string; note: string; item: string; outcome: string }[] }
interface Results { held_back: Half | null; unclear?: Unclear | null }

export default function Accuracy(_: { id: string; room?: string }) {
  const [half, setHalf] = useState<Half | null>(null);
  const [unclear, setUnclear] = useState<Unclear | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    // Only the items that were kept aside, never the practice ones.
    request<Results>("GET", "/accuracy").then((r) => { setUnclear(r.unclear ?? null); if (r.held_back) setHalf(r.held_back); else setProblem("Not tested yet"); }, (e) => setProblem(plainError(e)));
  }, []);
  if (!half && !problem) return <WaitScreen />;
  return (
    <Screen className="acc" title="AI accuracy · Handover" top={<TopBar left={<RoundButton name="All apartments" icon="back" to="/" />} title="AI accuracy" />}>
      {half ? <Result half={half} unclear={unclear} /> : <Panel title="AI accuracy" line={problem} />}
    </Screen>
  );
}

const best = ({ rules }: Scored) => Math.max(...rules.map((r) => r.right));

/** One window for each item, in the order they were tested. The light is on where the answer was right. */
function Result({ half: { labels, marks, cases }, unclear }: { half: Half; unclear: Unclear | null }) {
  const tested = cases.filter((c) => c.kind === "label");
  const missed = unclear?.cases.filter((c) => c.outcome === "no_warning") ?? [];
  return (
    <>
      <div className="g-stage acc-stage"><div className="acc-tower" aria-hidden>{tested.map((c, n) => <i key={n} data-on={c.outcome === "right" || undefined} style={{ animationDelay: `${n * 22}ms` }} />)}</div></div>
      <Panel title={`${labels.right} of ${labels.total} right`} line={`Labels on made-up notes. ${labels.right === labels.total ? "Each light is one it got right." : "The lights that are on are the ones it got right."}`}>
        <table className="acc-table">
          <thead><tr><th scope="col"><span className="sr-only">Test</span></th><th scope="col">AI</th><th scope="col">Simple rule</th></tr></thead>
          <tbody>
            <tr><th scope="row">Which label</th><td>{labels.right} of {labels.total}</td><td>{best(labels)} of {labels.total}</td></tr>
            <tr><th scope="row">New mark or old</th><td>{marks.right} of {marks.total}</td><td>{best(marks)} of {marks.total}</td></tr>
            {unclear && <tr><th scope="row">Warned about a vague note</th><td>{unclear.notPicked + unclear.secondLabel} of {unclear.total}</td><td>Not tested</td></tr>}
          </tbody>
        </table>
        {missed.length > 0 && <p className="acc-more">No warning on {missed.map((c) => `“${c.note}”`).join(", ")}. That is why a person decides every label.</p>}
        <p className="acc-more">Real notes may be harder. The AI is sent each item’s name, room, age, ratings, notes and photos, and any floor plan or spoken words you give it.</p>
      </Panel>
    </>
  );
}
