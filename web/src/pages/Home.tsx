import { useEffect, useRef, useState, type DragEvent } from "react";
import { canFinish, plural, summarize } from "../../../shared/compare.ts";
import type { Inspection } from "../../../shared/types.ts";
import { day, plainError } from "../desk/format.ts";
import { Header } from "../desk/Header.tsx";
import { useHealth } from "../desk/Page.tsx";
import { go } from "../router.ts";
import { actions } from "../store.ts";
import { Busy, Link } from "../ui.tsx";

export default function Home(_: { id: string; room?: string }) {
  const health = useHealth();
  const [recent, setRecent] = useState<Inspection[] | null>(null);
  const [listProblem, setListProblem] = useState("");
  const load = () => actions.list().then((l) => { setRecent([...l].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); setListProblem(""); }, (e) => setListProblem(plainError(e)));
  useEffect(() => { void load(); }, []);

  return (
    <>
      <Header inspection={null} />
      <main id="main" className="desk-main home" tabIndex={-1}>
        <div className="home-lead">
          <h1>Start with the move-in record</h1>
          <p className="muted">Load the Excel file from the move-in inspection. Then walk the apartment with a phone, and come back here to go through what changed.</p>
        </div>
        <LoadFile />
        {health && !health.ai.ready && <p className="small muted ai-line">AI is off, so there are no suggested labels. {health.ai.why} Everything else works.</p>}

        <section className="recent" aria-labelledby="recent-head">
          <h2 id="recent-head">Recent inspections</h2>
          {listProblem ? <p className="problem" role="alert">{listProblem}</p>
            : recent === null ? <p className="muted"><Busy>Loading</Busy></p>
            : recent.length === 0 ? <p className="muted">None yet. The first file you load shows up here.</p>
            : <ul>{recent.map((i) => <Recent key={i.id} inspection={i} onRemoved={load} />)}</ul>}
        </section>
      </main>
    </>
  );
}

function LoadFile() {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState("");
  const [problem, setProblem] = useState("");

  const load = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || loading) return;
    setProblem("");
    if (files.length > 1) return setProblem("Load one file at a time. Each file is one apartment.");
    if (!/\.xlsx$/i.test(file.name)) {
      return setProblem(/\.(xls|xlsm|csv|numbers|ods)$/i.test(file.name)
        ? `${file.name} can’t be read as it is. Open it in Excel, save it as an Excel Workbook (.xlsx), and load that.`
        : `${file.name} isn’t an Excel file. Choose a file that ends in .xlsx.`);
    }
    setLoading(file.name);
    try {
      const made = await actions.importFile(file);
      go(`/i/${made.id}`);
    } catch (e) {
      setProblem(plainError(e));
      setLoading("");
    }
  };
  const drag = (e: DragEvent, by: number) => { e.preventDefault(); depth.current = Math.max(0, depth.current + by); setOver(depth.current > 0); };

  return (
    <>
      <div className="drop card" data-over={over || undefined}
        onDragEnter={(e) => drag(e, 1)} onDragLeave={(e) => drag(e, -1)} onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); void load(e.dataTransfer.files); }}>
        {loading ? <Busy>Reading {loading}</Busy> : (
          <>
            <button type="button" className="btn primary" onClick={() => input.current?.click()}>Load an Excel file</button>
            <p className="muted"><span className="drop-hint">{over ? "Let go to load it" : "or drag it here"}</span></p>
          </>
        )}
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { void load(e.target.files).then(() => { if (input.current) input.current.value = ""; }); }} />
      </div>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </>
  );
}

function Recent({ inspection, onRemoved }: { inspection: Inspection; onRemoved: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const s = summarize(inspection.items);
  const left = s.toDecide - s.decided;
  const state = inspection.finishedAt ? <>Finished</>
    : s.entered === 0 ? <>Not walked yet</>
    : s.entered < s.total ? <><b>{s.entered} of {s.total} walked</b>{left > 0 && ` · ${left} to decide`}</>
    : left > 0 ? <b>{left} {left === 1 ? "needs" : "need"} you</b>
    : canFinish(inspection).ok ? <b>Ready for the report</b> : <>Walked</>;
  const name = [inspection.unit, inspection.building].filter(Boolean).join(", ");
  const remove = () => actions.remove(inspection.id).then(onRemoved, (e) => setProblem(plainError(e)));

  if (asking) return (
    <li className="recent-ask">
      <p>Delete {name}? This removes its ratings, notes, photos and decisions for good. {problem && <b role="alert">{problem}</b>}</p>
      <span>
        <button type="button" className="btn" onClick={remove}>Delete</button>
        <button type="button" className="btn quiet" autoFocus onClick={() => setAsking(false)}>Keep it</button>
      </span>
    </li>
  );
  return (
    <li>
      <Link to={`/i/${inspection.id}${s.entered > 0 ? "/review" : ""}`} className="recent-open">
        <span><strong>{inspection.unit}</strong>{inspection.building && <span className="muted"> · {inspection.building}</span>}</span>
        <span className="muted small">{state} · {s.total} {plural(s.total, "item")}</span>
        <span className="muted small recent-when">{day(inspection.updatedAt)}</span>
      </Link>
      <button type="button" className="btn quiet" onClick={() => setAsking(true)} aria-label={`Delete ${name}`}>Delete</button>
    </li>
  );
}
