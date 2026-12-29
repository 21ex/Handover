import { useEffect, useState } from 'react';
import { api } from './api';
import { Banner, Button } from './design';
import { DesignScreen } from './screens/Design';
import { MoveInScreen } from './screens/MoveIn';
import { MoveOutScreen } from './screens/MoveOut';
import { ReportScreen } from './screens/Report';
import { ReviewScreen } from './screens/Review';
import { ScoreScreen } from './screens/Score';
import { useInspection } from './useInspection';
import './App.css';

const STEPS = [
  ['move-in', 'Move-in', MoveInScreen],
  ['move-out', 'Move-out', MoveOutScreen],
  ['review', 'Review', ReviewScreen],
  ['report', 'Report', ReportScreen],
] as const;

const OTHERS = [
  ['score', 'AI test score', ScoreScreen],
  ['design', 'Design reference', DesignScreen],
] as const;

const currentPage = () => location.hash.replace('#/', '') || 'move-in';

export function App() {
  const { inspection, config, loading, busy, problem, clearProblem, run } = useInspection();
  const [page, setPage] = useState(currentPage);

  useEffect(() => {
    const update = () => {
      setPage(currentPage());
      clearProblem();
      scrollTo(0, 0);
    };
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, [clearProblem]);

  const Screen = [...STEPS, ...OTHERS].find(([id]) => id === page)?.[2] ?? MoveInScreen;

  return (
    <>
      <header className="top on-dark">
        <a className="top__name" href="#/move-in">
          TenantBuddy
        </a>
        <nav className="top__steps" aria-label="Steps">
          {STEPS.map(([id, name]) => (
            <a key={id} href={`#/${id}`} aria-current={page === id ? 'page' : undefined}>
              {name}
            </a>
          ))}
        </nav>
        {inspection && (
          <p className="top__unit">
            {inspection.building}, apartment {inspection.unit}
          </p>
        )}
      </header>

      {inspection?.usingSampleLabels && (
        <div className="top__banner">
          <Banner>
            <strong>Sample data.</strong> These labels are placeholders for testing. They didn't come from AI.
          </Banner>
        </div>
      )}
      {problem && (
        <div className="top__banner">
          <Banner kind="problem" action={<Button kind="quiet" onClick={clearProblem}>Dismiss</Button>}>
            {problem}
          </Banner>
        </div>
      )}

      <main className="page">{loading ? <p className="muted">Loading the inspection</p> : <Screen />}</main>

      <footer className="foot">
        <a href="#/score">AI test score</a>
        {config.devTools && (
          <div className="foot__tools">
            <span className="muted">Testing tools:</span>
            <button type="button" disabled={busy || !inspection} onClick={() => run(api.devFillMoveOut)}>
              Fill the move-out from the file
            </button>
            <button type="button" disabled={busy || !inspection} onClick={() => run(api.devSampleLabels)}>
              Add sample labels
            </button>
            <a href="#/design">Design reference</a>
          </div>
        )}
      </footer>
    </>
  );
}
