import { useEffect, useState } from "react";
import { plainError } from "../desk/format.ts";
import { RoundButton, Screen, TopBar, WaitScreen } from "../kit/index.tsx";
import { request } from "../walk/request.ts";

/* The part of eval/results.json this page shows. eval/results.md has the rest: every rule, every miss and what the test can't tell. */
interface Case { kind: "label" | "new_mark"; answer: string; alsoAccept: string[]; outcome: "right" | "unsure" | "wrong" | "failed"; rules: Record<string, string> }
interface Half { labels: { total: number; right: number; rules: { name: string; right: number }[] }; cases: Case[] }

const accepts = (c: Case, answer: string | undefined) => answer !== undefined && [c.answer, ...c.alsoAccept].includes(answer);

export default function Accuracy(_: { id: string; room?: string }) {
  const [half, setHalf] = useState<Half | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    // Only the items that were kept aside, never the practice ones.
    request<{ held_back: Half | null }>("GET", "/accuracy").then((r) => (r.held_back ? setHalf(r.held_back) : setProblem("Not tested yet")), (e) => setProblem(plainError(e)));
  }, []);
  if (!half && !problem) return <WaitScreen />;
  return (
    <Screen className="acc" title="AI accuracy · Handover" top={<TopBar left={<RoundButton name="All apartments" icon="back" to="/" />} />}>
      <h1>AI accuracy</h1>
      {half ? <Result half={half} /> : <p className="acc-main">{problem}</p>}
    </Screen>
  );
}

function Result({ half: { labels, cases } }: { half: Half }) {
  const best = labels.rules.reduce((a, b) => (b.right > a.right ? b : a));
  const tested = cases.filter((c) => c.kind === "label");
  return (
    <>
      <div className="acc-towers">
        <Tower name="AI" lights={tested.map((c) => c.outcome === "right")} right={labels.right} />
        <Tower name="Simple rule" lights={tested.map((c) => accepts(c, c.rules[best.name]))} right={best.right} />
      </div>
      <p className="acc-main">{labels.total} made-up items. Real ones may be harder.</p>
    </>
  );
}

/** One window for each item, in the order they were tested. The light is on where the answer was right. */
const Tower = ({ name, lights, right }: { name: string; lights: boolean[]; right: number }) => (
  <figure className="acc-tower">
    <div aria-hidden>{lights.map((on, n) => <i key={n} data-on={on || undefined} style={{ animationDelay: `${n * 22}ms` }} />)}</div>
    <figcaption><b>{right} <small>of {lights.length}</small></b>{name}</figcaption>
  </figure>
);
