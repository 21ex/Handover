import type { AppConfig, Inspection, Label, Rating } from '../shared/types';

/** Calls the server. A failure becomes an Error whose message can be shown as it is. */
export async function call<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error("Can't reach the server. Check that npm run dev is still running.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? "The server didn't answer properly. Check the terminal, then try again.");
  }
  return body as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  config: () => call<AppConfig>('/config'),
  inspection: () => call<Inspection | null>('/inspection'),
  loadMoveIn: (file?: File) =>
    call<Inspection>('/load-move-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    }),
  saveMoveOut: (id: number, rating: Rating | null, note: string) =>
    call<Inspection>(`/items/${id}/move-out`, json('PUT', { rating, note })),
  decide: (id: number, label: Label | null) => call<Inspection>(`/items/${id}/decision`, json('PUT', { label })),
  suggest: () => call<Inspection>('/suggest', { method: 'POST' }),
  devFillMoveOut: () => call<Inspection>('/dev/fill-move-out', { method: 'POST' }),
  devSampleLabels: () => call<Inspection>('/dev/sample-labels', { method: 'POST' }),
};
