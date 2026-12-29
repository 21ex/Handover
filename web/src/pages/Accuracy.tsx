import { useEffect, useState } from "react";
import { plural } from "../../../shared/compare.ts";
import { labelName, type Label } from "../../../shared/types.ts";
import { day, list, plainError } from "../desk/format.ts";
import { Header } from "../desk/Header.tsx";
import { useHealth } from "../desk/Page.tsx";
import { Busy, ratingWord } from "../ui.tsx";
import { request } from "../walk/request.ts";

/* The shape of eval/results.json, written by eval/run.ts. */
interface CaseResult {
  id: string; kind: "label" | "new_mark"; item: string; answer: string; alsoAccept: string[];
  outcome: "right" | "unsure" | "wrong" | "failed"; shown: string | null; reason: string; failedChecks: string[];
}
interface Half {
  ranAt: string; model: string; prompts: string;
  labels: { total: number; right: number; unsure: number; wrong: number; failed: number; rules: { name: string; how: string; right: number }[] };
  marks: {
    total: number; right: number; newTotal: number; newFound: number; newSentToPerson: number; oldTotal: number; oldCalledNew: number; oldSentToPerson: number;
    unclearTotal: number; unclearRight: number; rules: { name: string; how: string; right: number; newFound: number; oldCalledNew: number }[];
  };
  safety: { wrongFirstReads: number; caught: number; shownWrong: number; rightButHeldBack: number };
  repeat: { times: number; sameEveryTime: number; total: number } | null;
  cases: CaseResult[];
}
type Which = "held_back" | "practice" | "sample";
type Results = Record<Which, Half | null>;
interface Notes { moveIn: { rating: number | null; note: string }; moveOut: { rating: number | null; note: string } }

const SETS: { which: Which; name: string; about: string }[] = [
  { which: "held_back", name: "Main test", about: "These items were kept aside and never used to improve the tool, so this is the result to go by." },
  { which: "practice", name: "Practice items", about: "The tool’s instructions could be changed while looking at these items, so expect a better result here than in real use." },
  { which: "sample", name: "Sample apartment", about: "This is the apartment that comes with the tool, so it’s a quick check and not a fair test. The tool’s instructions were improved after a miss here, and the simple rules were written by someone who had read it." },
];

export default function Accuracy(_: { id: string; room?: string }) {
  const [results, setResults] = useState<Results | null>(null);
  const [problem, setProblem] = useState("");
  const [notes, setNotes] = useState<Map<string, Notes>>(new Map());
  const [chosen, setChosen] = useState<Which | null>(null);
  useEffect(() => {
    document.title = "How well the AI does · Handover";
    request<Results>("GET", "/accuracy").then(setResults, (e) => setProblem(plainError(e)));
    // The notes live in the test set itself, so they're fetched only on this page.
    import("../../../eval/cases.json").then((m) => setNotes(new Map(m.default.cases.map((c) => [c.id, c.item as Notes]))), () => {});
    return () => { document.title = "Handover"; };
  }, []);

  const ran = results ? SETS.filter((s) => results[s.which]) : [];
  const set = ran.find((s) => s.which === chosen) ?? ran[0];
  const half = set && results![set.which];
  return (
    <>
      <Header inspection={null} />
      <main id="main" className="desk-main accuracy" tabIndex={-1}>
        <h1>How well the AI does</h1>
        {half ? (
          <>
            {!results!.held_back && <p className="notice"><b>The main test hasn’t been run yet.</b> What’s here so far is {list(ran.map((s) => s.name.toLowerCase()))}.</p>}
            {ran.length > 1 && (
              <div className="seg" role="group" aria-label="Which items">
                {ran.map((s) => <button key={s.which} type="button" aria-pressed={s === set} onClick={() => setChosen(s.which)}>{s.name}</button>)}
              </div>
            )}
            <Result half={half} about={set.about} which={set.which} notes={notes} elsewhere={missesElsewhere(results!, set.which)} stale={ran.some((s) => results![s.which]!.ranAt > half.ranAt && results![s.which]!.prompts !== half.prompts)} />
          </>
        ) : problem || results ? <p className="lead-line">{problem || "The test hasn’t been run yet, so there’s nothing to show. Until it has, treat every suggestion as untested and read the notes yourself."}</p>
          : <p className="muted lead-line"><Busy>Loading the results</Busy></p>}
      </main>
    </>
  );
}

/** Where else it got labels wrong, so a perfect score is never shown on its own. */
function missesElsewhere(results: Results, shown: Which): string {
  const others = SETS.filter((s) => s.which !== shown && results[s.which]?.labels.wrong);
  if (others.length === 0) return "";
  return `it got ${list(others.map((s) => `${results[s.which]!.labels.wrong} of ${results[s.which]!.labels.total} wrong in the ${s.name.toLowerCase()}`))}`;
}

function Result({ half, about, which, notes, elsewhere, stale }: { half: Half; about: string; which: Which; notes: Map<string, Notes>; elsewhere: string; stale: boolean }) {
  const { labels: l, marks: m, safety: s } = half;
  const health = useHealth();
  const misses = half.cases.filter((c) => c.outcome !== "right").sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome));
  const second = half.cases.filter((c) => c.outcome === "right" && c.shown !== c.answer);
  const best = l.rules.reduce((a, b) => (b.right > a.right ? b : a));
  const gap = l.right - best.right;
  const otherModel = health?.ai.ready && health.ai.model && health.ai.model !== half.model;

  return (
    <>
      <section>
        <p className="acc-main">
          {l.right === l.total ? <>On {l.total} items that got worse, the suggested label was right for <b>all {l.total}</b>.</> : (
            <>On {l.total} items that got worse, the suggested label was right for <b>{l.right}</b>. {list([
              l.wrong && `${l.wrong} ${l.wrong === 1 ? "was" : "were"} wrong`,
              l.unsure && `${l.unsure} ${l.unsure === 1 ? "was" : "were"} left to a person because it wasn’t sure`,
              l.failed && `${l.failed} got no answer`,
            ].filter((x): x is string => Boolean(x)))}.</>
          )}
        </p>
        {l.right === l.total && <p>That doesn’t mean it never misses. This is a small, made-up set{elsewhere && `, and ${elsewhere}`}.</p>}
        <p className="muted">
          {gap > 0 ? `The best simple rule with no AI in it got ${best.right} right, ${gap} fewer.`
            : gap === 0 ? `The best simple rule with no AI in it got ${best.right} right, the same number. On these items the AI’s labels were no better than a rule.`
            : `The best simple rule with no AI in it got ${best.right} right, ${-gap} more. On these items a rule did better than the AI.`}
        </p>
      </section>

      <section aria-labelledby="what">
        <h2 id="what">What was tested</h2>
        <p>{l.total + m.total} items: {l.total} that got worse and {m.total} with the same rating. Each has two ratings, two notes and a right answer written down before the test. {about}</p>
        <p>{which === "sample"
          ? "The apartment and its notes are made up. The right answers were decided while building the tool."
          : "The items, notes and right answers are made up. The same AI model wrote them in a separate session, without being shown the tool’s instructions, rules or code. For a few items a second answer also counts as right, because a fair manager could defend either."}</p>
        <p className="small muted">Run on {day(half.ranAt)} with {half.model}.{stale && " The tool’s instructions have changed since."}{otherModel && ` This computer now uses ${health.ai.model}, which these results don’t cover.`}</p>
      </section>

      <section aria-labelledby="labels">
        <h2 id="labels">Choosing a label</h2>
        <div className="table card">
          <table>
            <caption className="sr-only">Labels for {l.total} items that got worse</caption>
            <thead><tr><th scope="col">Of {l.total} items that got worse</th><th scope="col">Right</th><th scope="col">{l.failed > 0 ? "Not sure or no answer" : "Not sure"}</th><th scope="col">Wrong</th></tr></thead>
            <tbody>
              <tr className="us"><th scope="row">This tool<span>Two reads by AI, then checks in code</span></th><td>{l.right}</td><td>{l.unsure + l.failed}</td><td>{l.wrong}</td></tr>
              {l.rules.map((r) => <tr key={r.name}><th scope="row">{r.name}<span>{r.how}</span></th><td>{r.right}</td><td>0</td><td>{l.total - r.right}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className="small muted">The rows under the first are simple rules with no AI in them. They always give an answer, so they are never “not sure”.</p>
      </section>

      {m.total > 0 && (
        <section aria-labelledby="marks">
          <h2 id="marks">Spotting a new mark when the rating stayed the same</h2>
          <div className="table card">
            <table>
              <caption className="sr-only">New marks in {m.total} items whose rating didn’t fall</caption>
              <thead><tr><th scope="col">Of {m.total} items with the same rating and a note</th><th scope="col">Right</th><th scope="col">New marks found</th><th scope="col">Old marks called new</th></tr></thead>
              <tbody>
                <tr className="us"><th scope="row">This tool<span>{m.newSentToPerson + m.oldSentToPerson > 0 ? `It also passed ${m.newSentToPerson + m.oldSentToPerson} to a person because it couldn’t tell` : "Two reads by AI, then checks in code"}</span></th><td>{m.right}</td><td>{m.newFound} of {m.newTotal}</td><td>{m.oldCalledNew} of {m.oldTotal}</td></tr>
                {m.rules.map((r) => <tr key={r.name}><th scope="row">{r.name}<span>{r.how}</span></th><td>{r.right}</td><td>{r.newFound} of {m.newTotal}</td><td>{r.oldCalledNew} of {m.oldTotal}</td></tr>)}
              </tbody>
            </table>
          </div>
          {m.unclearTotal > 0 && <p className="small muted">The notes can’t settle {m.unclearTotal} of these. The tool said so for {m.unclearRight}.</p>}
        </section>
      )}

      <section aria-labelledby="warn">
        <h2 id="warn">When it’s wrong, do you get a warning?</h2>
        {s.wrongFirstReads === 0 ? <p>The first read wasn’t wrong on any of these items, so this test doesn’t show how well the warnings work.</p> : (
          <dl className="acc-facts">
            <div><dt>Wrong first reads</dt><dd>{s.wrongFirstReads}</dd></div>
            <div><dt>Caught, so you saw “Not sure” and nothing was picked</dt><dd>{s.caught}</dd></div>
            <div><dt>Shown like any other suggestion, with no warning</dt><dd>{s.shownWrong}</dd></div>
          </dl>
        )}
        {s.shownWrong > 0 && <p>So a suggestion with no warning can still be wrong. Read the note before you agree.</p>}
        {s.rightButHeldBack > 0 && <p>The checks also held back {s.rightButHeldBack} {plural(s.rightButHeldBack, "answer")} that {s.rightButHeldBack === 1 ? "was" : "were"} right.</p>}
        {half.repeat && <p>Asked {half.repeat.times} times each, {half.repeat.sameEveryTime} of {half.repeat.total} items got the same answer every time.</p>}
      </section>

      <section aria-labelledby="misses">
        <h2 id="misses">Every item it didn’t get right <span className="muted">{misses.length}</span></h2>
        {misses.length === 0 ? <p>None in this set.</p> : <ul className="misses card">{misses.map((c) => <Miss key={c.id} c={c} notes={notes.get(c.id)} />)}</ul>}
        {second.length > 0 && (
          <>
            <p>{second.length === 1 ? "One counts" : `${second.length} count`} as right only because a second answer is accepted:</p>
            <ul className="misses card">{second.map((c) => <Miss key={c.id} c={c} notes={notes.get(c.id)} />)}</ul>
          </>
        )}
      </section>

      <section aria-labelledby="limits">
        <h2 id="limits">What this test can’t tell you</h2>
        <ul className="acc-limits">
          <li>How it does on your own notes. {which === "sample" ? "These were made up, and real ones may be harder." : "These were written by AI and answered by AI, so both may find the same things obvious. Real notes may be harder."} A better test would be real inspections labelled by property managers.</li>
          <li>Which answer is right when people disagree. Wear or damage is a judgement.</li>
          <li>How well it compares photos, turns speech into notes or picks a trade. Only labels and new marks were tested.</li>
          <li>Small differences. With {l.total + m.total} items, one or two going the other way changes the result.</li>
        </ul>
      </section>
    </>
  );
}

const ORDER: CaseResult["outcome"][] = ["wrong", "unsure", "failed"];
const MARKS: Record<string, string> = { new: "New mark", already_there: "Already there at move-in", cannot_tell: "Can’t tell" };
const word = (v: string | null) => (v === null ? "Not sure, nothing picked" : MARKS[v] ?? labelName(v as Label));

function Miss({ c, notes }: { c: CaseResult; notes: Notes | undefined }) {
  const side = (s: Notes["moveIn"]) => `${s.rating === null ? "Not rated" : `${s.rating} ${ratingWord(s.rating as 1)}`}${s.note ? `, “${s.note}”` : ", no note"}`;
  return (
    <li>
      <h3>{c.item}</h3>
      <dl>
        {notes && <><dt>Move-in</dt><dd>{side(notes.moveIn)}</dd><dt>Move-out</dt><dd>{side(notes.moveOut)}</dd></>}
        <dt>Right answer</dt><dd>{[c.answer, ...c.alsoAccept].map(word).join(" or ")}</dd>
        <dt>It said</dt><dd><b>{c.outcome === "failed" ? "No answer" : word(c.shown)}</b>{c.outcome === "wrong" ? " · no warning" : c.outcome === "unsure" ? " · left to a person" : c.outcome === "right" ? " · accepted" : ""}</dd>
        <dt>Its reason</dt><dd className="muted">{c.reason}</dd>
      </dl>
    </li>
  );
}
