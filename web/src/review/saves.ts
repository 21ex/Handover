import type { Label } from "../../../shared/types.ts";

/** What a person wants the record to say about one item. Null clears the label. */
export type Want = { label: Label | null; note: string } | null;

export interface Saving {
  want: Want;
  state: "sending" | "failed";
  problem: string;
}

/**
 * Saves labels one at a time per item. The last choice wins, and one that failed stays here until it is tried again,
 * so moving to another item never loses it or hides that it isn't saved. Knows nothing about the screen.
 */
export class Saves {
  private send: (itemId: string, want: Want) => Promise<unknown>;
  private explain: (e: unknown) => string;
  private now = new Map<string, Saving>();
  private running = new Map<string, Promise<boolean>>();
  private listeners = new Set<() => void>();
  private view: ReadonlyMap<string, Saving> = this.now;

  constructor(send: (itemId: string, want: Want) => Promise<unknown>, explain: (e: unknown) => string) {
    this.send = send;
    this.explain = explain;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  /** A new map after each change, so React can compare them. */
  all = () => this.view;
  get = (itemId: string) => this.now.get(itemId);

  /** True once this choice, or a later one on the same item, is saved. False if it couldn't be. */
  ask(itemId: string, want: Want): Promise<boolean> {
    this.set(itemId, { want, state: "sending", problem: "" });
    const already = this.running.get(itemId);
    if (already) return already;
    const run = this.work(itemId).finally(() => this.running.delete(itemId));
    this.running.set(itemId, run);
    return run;
  }

  retry(itemId: string): Promise<boolean> {
    const had = this.now.get(itemId);
    return had?.state === "failed" ? this.ask(itemId, had.want) : Promise.resolve(false);
  }

  /** Lets go of a choice that failed. */
  forget(itemId: string) {
    if (this.now.get(itemId)?.state === "failed") this.set(itemId, null);
  }

  private async work(itemId: string): Promise<boolean> {
    for (;;) {
      const { want } = this.now.get(itemId)!;
      try {
        await this.send(itemId, want);
      } catch (e) {
        if (this.now.get(itemId)!.want !== want) continue; // a later choice is waiting, so try that one
        this.set(itemId, { want, state: "failed", problem: this.explain(e) });
        return false;
      }
      if (this.now.get(itemId)!.want !== want) continue;
      this.set(itemId, null);
      return true;
    }
  }

  private set(itemId: string, saving: Saving | null) {
    if (saving) this.now.set(itemId, saving);
    else this.now.delete(itemId);
    this.view = new Map(this.now);
    this.listeners.forEach((fn) => fn());
  }
}
