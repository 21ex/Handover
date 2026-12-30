import { useEffect, useState, type ReactNode } from "react";
import { plural } from "../../../shared/compare.ts";
import { labelName, type Label } from "../../../shared/types.ts";
import { day, list, plainError } from "../desk/format.ts";
import { useHealth } from "../desk/Page.tsx";
import { Glass, Glyph, RoundButton, Screen, Sheet, TopBar, WaitScreen } from "../kit/index.tsx";
import { ratingWord } from "../ui.tsx";
import { request } from "../walk/request.ts";

/* The shape of eval/results.json, written by eval/run.ts. Every number on this page comes from it. */
interface CaseResult {
  id: string; kind: "label" | "new_mark"; item: string; answer: string; alsoAccept: string[];
  outcome: "right" | "unsure" | "wrong" | "failed"; shown: string | null; reason: string; failedChecks: string[];
  /** What each simple rule said. */
  rules: Record<string, string>;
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
  { which: "practice", name: "Practice", about: "The tool’s instructions could be changed while looking at these items, so expect a better result here than in real use." },
  { which: "sample", name: "Sample", about: "This is the apartment that comes with the tool, so it’s a quick check and not a fair test. The tool’s instructions were improved after a miss here, and the simple rules were written by someone who had read it." },
];
const LONG: Record<Which, string> = { held_back: "main test", practice: "practice items", sample: "sample apartment" };

export default function Accuracy(_: { id: string; room?: string }) {
  const [results, setResults] = useState<Results | null>(null);
  const [problem, setProblem] = useState("");
  const [notes, setNotes] = useState<Map<string, Notes>>(new Map());
  const [chosen, setChosen] = useState<Which | null>(null);
  useEffect(() => {
    request<Results>("GET", "/accuracy").then(setResults, (e) => setProblem(plainError(e)));
    // The notes live in the test set itself, so they're fetched only on this page.
    import("../../../eval/cases.json").then((m) => setNotes(new Map(m.default.cases.map((c) => [c.id, c.item as Notes]))), () => {});
  }, []);
  if (!results && !problem) return <WaitScreen />;

  const ran = results ? SETS.filter((s) => results[s.which]) : [];
  const set = ran.find((s) => s.which === chosen) ?? ran[0];
  const half = set && results![set.which];
  return (
    <Screen className="acc" title="How well the AI does · Handover" top={<TopBar left={<RoundButton name="All apartments" icon="back" to="/" />} />}>
      <h1>How well the AI does</h1>
      {!half ? <p className="acc-none">{problem || "The test hasn’t been run yet, so there’s nothing to show. Until it has, treat every suggestion as untested and read the notes yourself."}</p> : (
        <>
          {!results!.held_back && <p className="acc-none"><b>The main test hasn’t been run yet.</b> What’s here so far is {list(ran.map((s) => LONG[s.which]))}.</p>}
          <Result
            half={half} about={set.about} which={set.which} notes={notes} elsewhere={missesElsewhere(results!, set.which)}
            stale={ran.some((s) => results![s.which]!.ranAt > half.ranAt && results![s.which]!.prompts !== half.prompts)}
            sets={ran.length > 1 && (
              <div className="acc-sets" role="group" aria-label="Which items">
                {ran.map((s) => <button key={s.which} type="button" aria-pressed={s === set} onClick={() => setChosen(s.which)}>{s.name}</button>)}
              </div>
            )}
          />
        </>
      )}
    </Screen>
  );
}

/** Where else it got labels wrong, so a perfect score is never shown on its own. */
function missesElsewhere(results: Results, shown: Which): string {
  const others = SETS.filter((s) => s.which !== shown && results[s.which]?.labels.wrong);
  if (others.length === 0) return "";
  return `it got ${list(others.map((s) => `${results[s.which]!.labels.wrong} of ${results[s.which]!.labels.total} wrong in the ${LONG[s.which]}`))}`;
}

const accepts = (c: CaseResult, answer: string | undefined) => answer !== undefined && [c.answer, ...c.alsoAccept].includes(answer);

/** A small building with one window for each item, in the order they were tested. The light is on where the answer was right. */
function Tower({ name, lights, right }: { name: string; lights: boolean[]; right: number }) {
  return (
    <figure className="acc-tower" data-best={right === lights.length || undefined}>
      <div aria-hidden>{lights.map((on, n) => <i key={n} data-on={on || undefined} style={{ animationDelay: `${n * 22}ms` }} />)}</div>
      <figcaption><b>{right} <small>of {lights.length}</small></b>{name}</figcaption>
    </figure>
  );
}

function Result({ half, about, which, notes, elsewhere, stale, sets }: { half: Half; about: string; which: Which; notes: Map<string, Notes>; elsewhere: string; stale: boolean; sets: ReactNode }) {
  const { labels: l, marks: m, safety: s } = half;
  const health = useHealth();
  const [every, setEvery] = useState(false);
  const misses = half.cases.filter((c) => c.outcome !== "right").sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome));
  const second = half.cases.filter((c) => c.outcome === "right" && c.shown !== c.answer);
  const best = l.rules.reduce((a, b) => (b.right > a.right ? b : a));
  const tested = half.cases.filter((c) => c.kind === "label");
  const example = tested.find((c) => c.outcome === "right" && c.alsoAccept.length === 0 && !accepts(c, c.rules[best.name]) && notes.has(c.id));
  const otherModel = health?.ai.ready && health.ai.model && health.ai.model !== half.model;
  const author = which === "sample" ? "" : ", written by the same AI model";
  const passed = m.newSentToPerson + m.oldSentToPerson;

  return (
    <>
      <div className="acc-towers">
        <Tower key={`${which}a`} name="AI" lights={tested.map((c) => c.outcome === "right")} right={l.right} />
        <Tower key={`${which}b`} name="Best simple rule" lights={tested.map((c) => accepts(c, c.rules[best.name]))} right={best.right} />
      </div>
      <p className="acc-main">
        {l.right === l.total ? <>That doesn’t mean it never misses. This is a small, made-up set{author}{elsewhere && `, and ${elsewhere}`}.</> : <>The rest: {list([
          l.wrong && `${l.wrong} ${l.wrong === 1 ? "was" : "were"} wrong`,
          l.unsure && `${l.unsure} ${l.unsure === 1 ? "was" : "were"} left to a person because it wasn’t sure`,
          l.failed && `${l.failed} got no answer`,
        ].filter((x): x is string => Boolean(x)))}. This is a small, made-up set{author}.</>}
        {l.right === best.right && " On these items the AI’s labels were no better than a rule."}
        {l.right < best.right && " On these items a rule did better than the AI."}
      </p>
      {sets}

      <Glass as="section" flat aria-labelledby="what">
        <h2 id="what">What was tested</h2>
        <p>{l.total + m.total} items: {l.total} that got worse and {m.total} with the same rating. Each has two ratings, two notes and a right answer written down before the test. {about}</p>
        <p>{which === "sample"
          ? "The apartment and its notes are made up. The right answers were decided while building the tool."
          : "The items, notes and right answers are made up. The same AI model wrote them in a separate session, without being shown the tool’s instructions, rules or code. For a few items a second answer also counts as right, because a fair manager could defend either."}</p>
        <p className="g-dim">Run on {day(half.ranAt)} with <span className="acc-keep">{half.model}</span>.{stale && " The tool’s instructions have changed since."}{otherModel && ` This computer now uses ${health.ai.model}, which these results don’t cover.`}</p>
        <button type="button" className="g-row" aria-haspopup="dialog" onClick={() => setEvery(true)}><span>See every item</span><Glyph name="forward" /></button>
      </Glass>

      {example && (
        <Glass as="section" flat aria-labelledby="one">
          <h2 id="one">One the rule got wrong</h2>
          <p className="acc-quote">“{notes.get(example.id)!.moveOut.note}”</p>
          <p className="g-dim">{example.item}</p>
          <dl className="acc-two">
            <div><dt>The rule said</dt><dd>{word(example.rules[best.name]!)}</dd></div>
            <div><dt>AI said</dt><dd>{word(example.shown)}</dd></div>
          </dl>
        </Glass>
      )}

      <Glass as="section" flat aria-labelledby="labels">
        <h2 id="labels">Choosing a label</h2>
        <p className="g-dim">Items that got worse. The simple rules have no AI in them and always give an answer.</p>
        <ul className="acc-scores">
          <Score name="This tool" how="Two reads by AI, then checks in code" right={l.right} total={l.total} us more={l.right < l.total ? `${l.unsure + l.failed} not sure or no answer, ${l.wrong} wrong` : undefined} />
          {l.rules.map((r) => <Score key={r.name} name={r.name} how={r.how} right={r.right} total={l.total} />)}
        </ul>
      </Glass>

      {m.total > 0 && (
        <Glass as="section" flat aria-labelledby="marks">
          <h2 id="marks">Spotting a new mark</h2>
          <p className="g-dim">Items with the same rating and a note.</p>
          <ul className="acc-scores">
            <Score name="This tool" how={passed > 0 ? `It also passed ${passed} to a person because it couldn’t tell` : "Two reads by AI, then checks in code"} right={m.right} total={m.total} us more={`${m.newFound} of ${m.newTotal} new marks found, ${m.oldCalledNew} of ${m.oldTotal} old marks called new`} />
            {m.rules.map((r) => <Score key={r.name} name={r.name} how={r.how} right={r.right} total={m.total} more={`${r.newFound} of ${m.newTotal} found, ${r.oldCalledNew} of ${m.oldTotal} old called new`} />)}
          </ul>
          {m.unclearTotal > 0 && <p className="g-dim">The notes can’t settle {m.unclearTotal} of these. The tool said so for {m.unclearRight}.</p>}
        </Glass>
      )}

      <Glass as="section" flat aria-labelledby="warn">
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
      </Glass>

      <Glass as="section" flat aria-labelledby="misses">
        <h2 id="misses">Every item it didn’t get right</h2>
        {misses.length === 0 ? <p>None in this set.</p> : <ul className="acc-misses">{misses.map((c) => <Miss key={c.id} c={c} notes={notes.get(c.id)} />)}</ul>}
        {second.length > 0 && (
          <>
            <p>{second.length === 1 ? "One counts" : `${second.length} count`} as right only because a second answer is accepted:</p>
            <ul className="acc-misses">{second.map((c) => <Miss key={c.id} c={c} notes={notes.get(c.id)} />)}</ul>
          </>
        )}
      </Glass>

      <Glass as="section" flat className="acc-limits" aria-labelledby="limits">
        <h2 id="limits">What this test can’t tell you</h2>
        <ul>
          <li>How it does on your own notes. {which === "sample" ? "These were made up, and real ones may be harder." : "These were written by AI and answered by AI, so both may find the same things obvious. Real notes may be harder."} A better test would be real inspections labelled by property managers.</li>
          <li>Which answer is right when people disagree. Wear or damage is a judgement.</li>
          <li>How well it compares photos, turns speech into notes or picks a trade. Only labels and new marks were tested.</li>
          <li>Small differences. With {l.total + m.total} items, one or two going the other way changes the result.</li>
        </ul>
      </Glass>
      {every && (
        <Sheet title="Every item" onClose={() => setEvery(false)}>
          <ul className="acc-every">
            {half.cases.map((c) => <li key={c.id}><span><b>{c.item}</b><small>{word(c.shown)}</small></span>{c.outcome === "right" ? <i className="g-tick"><Glyph name="check" /></i> : <i className="acc-off" />}<span className="sr-only">{c.outcome === "right" ? "right" : "not right"}</span></li>)}
          </ul>
        </Sheet>
      )}
    </>
  );
}

const Score = ({ name, how, right, total, more, us }: { name: string; how: string; right: number; total: number; more?: string; us?: boolean }) => (
  <li data-us={us || undefined}>
    <p><b>{name}</b><span>{how}</span>{more && <span>{more}</span>}</p>
    <strong>{right} of {total}</strong>
  </li>
);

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
        <dt>It said</dt><dd><b>{c.outcome === "failed" ? "No answer" : word(c.shown)}</b>{c.outcome === "wrong" ? ", no warning" : c.outcome === "unsure" ? ", left to a person" : c.outcome === "right" ? ", accepted" : ""}</dd>
        <dt>Its reason</dt><dd>{c.reason}</dd>
      </dl>
    </li>
  );
}
