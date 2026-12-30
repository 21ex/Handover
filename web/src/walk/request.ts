/** One place that talks to the server and tells "no signal" apart from "the server said no". */

export class NoSignal extends Error {
  constructor() {
    super(
      typeof navigator !== "undefined" && navigator.onLine === false
        ? "No signal. Try again when you’re back online."
        : "Can’t reach Handover. Check the Wi-Fi and that Handover is running on the computer, then try again.",
    );
  }
}

export class Refused extends Error {
  /** "final" means trying again won't help: something about the change itself is wrong. */
  constructor(message: string, readonly status: number, readonly final: boolean) {
    super(message);
  }
}

let signal = typeof navigator === "undefined" || navigator.onLine !== false;
const watchers = new Set<() => void>();
export const hasSignal = () => signal;
export function onSignal(fn: () => void) {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}
export function setSignal(on: boolean) {
  if (signal === on) return;
  signal = on;
  watchers.forEach((fn) => fn());
}

const parse = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export async function request<T>(method: string, path: string, body?: unknown, opts: { changeId?: string; seconds?: number } = {}): Promise<T> {
  const isForm = body instanceof FormData;
  const headers: Record<string, string> = {};
  if (body !== undefined && !isForm) headers["content-type"] = "application/json";
  if (opts.changeId) headers["x-change-id"] = opts.changeId;

  let res: Response;
  let text: string;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout((opts.seconds ?? 20) * 1000),
    });
    text = await res.text();
  } catch {
    setSignal(false);
    throw new NoSignal();
  }

  const data = parse(text);
  if (res.ok && data !== undefined) {
    setSignal(true);
    return data as T;
  }
  if (typeof data?.error === "string") {
    setSignal(true);
    throw new Refused(data.error, res.status, res.status < 500 && ![408, 425, 429].includes(res.status));
  }
  if (res.status === 413) throw new Refused("This file is too large to send. Choose a smaller one.", 413, true);
  // A Wi-Fi login page or a proxy answered, not Handover.
  if (res.ok || res.status >= 500) {
    setSignal(false);
    throw new NoSignal();
  }
  throw new Refused("That didn’t go through. Reload the page and try again.", res.status, false);
}
