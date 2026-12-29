import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppConfig, Inspection } from '../shared/types';
import { api } from './api';

interface InspectionState {
  inspection: Inspection | null;
  config: AppConfig;
  loading: boolean;
  /** True while a call is running. Use it to turn buttons off. */
  busy: boolean;
  /** What went wrong last, ready to show. */
  problem: string | null;
  clearProblem: () => void;
  /** Runs an api call and updates every screen. Returns true if it worked. */
  run: (action: () => Promise<Inspection | null>) => Promise<boolean>;
}

const Context = createContext<InspectionState | null>(null);

export function InspectionProvider({ children }: { children: ReactNode }) {
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [config, setConfig] = useState<AppConfig>({ devTools: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = useCallback(async (action: () => Promise<Inspection | null>) => {
    setBusy(true);
    setProblem(null);
    try {
      setInspection(await action());
      return true;
    } catch (error) {
      setProblem((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    api.config().then(setConfig, () => {});
    run(api.inspection).finally(() => setLoading(false));
  }, [run]);

  const value = useMemo(
    () => ({ inspection, config, loading, busy, problem, clearProblem: () => setProblem(null), run }),
    [inspection, config, loading, busy, problem, run],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useInspection(): InspectionState {
  const state = useContext(Context);
  if (!state) throw new Error('useInspection must be used inside InspectionProvider');
  return state;
}
