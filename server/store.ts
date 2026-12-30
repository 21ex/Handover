import { randomBytes } from "node:crypto";
import { mkdir, open, readFile, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { canFinish } from "../shared/compare.ts";
import type { Inspection } from "../shared/types.ts";
import { splitOldNotes } from "./notes.ts";

/** Something a person can understand and act on. The message goes straight to the screen. */
export class Problem extends Error {
  status: 400 | 403 | 404 | 409 | 413 | 500 | 502 | 503;
  constructor(message: string, status: Problem["status"] = 400) {
    super(message);
    this.name = "Problem";
    this.status = status;
  }
}

export const newId = () => randomBytes(8).toString("hex");

/** Writes to a spare file first, then swaps it in, so a crash never leaves half a file. */
export async function writeWhole(file: string, data: string | Uint8Array): Promise<void> {
  const spare = `${file}.${newId()}.tmp`;
  try {
    const handle = await open(spare, "wx");
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(spare, file);
  } catch (error) {
    await rm(spare, { force: true }).catch(() => {});
    throw error;
  }
}

/** Always later than the one before, even within a millisecond or if the clock is set back. Screens compare these as text. */
export function nextStamp(previous = ""): string {
  const before = Date.parse(previous);
  return new Date(Number.isNaN(before) ? Date.now() : Math.max(Date.now(), before + 1)).toISOString();
}

interface Kept {
  inspection: Inspection;
  /** Ids of changes already applied, so a phone can safely send the same one again. */
  recentChanges: string[];
}
const CHANGES_REMEMBERED = 1000;

export type NewInspection = Omit<Inspection, "id" | "createdAt" | "updatedAt" | "finishedAt">;
type Listener = (updatedAt: string) => void;

/** One JSON file per inspection. Everything is held in memory and every change is on disk before it is confirmed. */
export class Store {
  private folder: string;
  private kept = new Map<string, Kept>();
  private queues = new Map<string, Promise<unknown>>();
  private listeners = new Map<string, Set<Listener>>();

  private constructor(folder: string) {
    this.folder = folder;
  }

  static async open(dataDir: string): Promise<Store> {
    const store = new Store(path.join(dataDir, "inspections"));
    await mkdir(store.folder, { recursive: true });
    for (const name of await readdir(store.folder)) {
      const file = path.join(store.folder, name);
      if (name.endsWith(".tmp")) await rm(file, { force: true });
      if (!name.endsWith(".json")) continue;
      try {
        const kept = JSON.parse(await readFile(file, "utf8")) as Kept;
        if (`${kept.inspection.id}.json` !== name || !Array.isArray(kept.inspection.items)) throw new Error("unexpected contents");
        store.kept.set(kept.inspection.id, { inspection: splitOldNotes(kept.inspection), recentChanges: kept.recentChanges ?? [] });
      } catch (error) {
        // Left where it is, so nothing is lost and someone can look at it.
        console.warn(`Skipped ${name} because it can’t be read: ${(error as Error).message}`);
      }
    }
    return store;
  }

  /** Newest first. */
  list(): Inspection[] {
    return [...this.kept.values()].map((k) => k.inspection).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  find(id: string): Inspection | undefined {
    return this.kept.get(id)?.inspection;
  }

  get(id: string): Inspection {
    const found = this.find(id);
    if (!found) throw new Problem("This inspection isn’t here any more. Go back to the list and open another.", 404);
    return found;
  }

  hasApplied(id: string, changeId: string | undefined): boolean {
    return Boolean(changeId && this.kept.get(id)?.recentChanges.includes(changeId));
  }

  /** The inspection a change id created, for an import that is sent twice. */
  createdBy(changeId: string | undefined): Inspection | undefined {
    if (!changeId) return undefined;
    return [...this.kept.values()].find((k) => k.recentChanges.includes(changeId))?.inspection;
  }

  async create(draft: NewInspection, changeId?: string): Promise<Inspection> {
    const now = nextStamp();
    const inspection: Inspection = {
      id: newId(),
      ...draft,
      items: draft.items.map((item) => ({ ...item, updatedAt: now })),
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
    };
    return this.inTurn(changeId ? `create/${changeId}` : inspection.id, async () => {
      const already = this.createdBy(changeId);
      if (already) return already;
      const kept = { inspection, recentChanges: changeId ? [changeId] : [] };
      await this.write(kept);
      this.kept.set(inspection.id, kept);
      return inspection;
    });
  }

  /**
   * Applies one change to a copy, saves it, then makes it current. Changes to one inspection wait for each other.
   * If `edit` throws or the disk write fails, nothing changes.
   */
  update(id: string, edit: (inspection: Inspection, stamp: string) => void, changeId?: string): Promise<Inspection> {
    return this.inTurn(id, async () => {
      const current = this.get(id);
      if (this.hasApplied(id, changeId)) return current;

      const next = structuredClone(current);
      const stamp = nextStamp(current.updatedAt);
      edit(next, stamp);
      if (next.finishedAt && !canFinish(next).ok) next.finishedAt = null;

      const changed = JSON.stringify(next) !== JSON.stringify(current);
      if (!changed && !changeId) return current;
      if (changed) {
        next.updatedAt = stamp;
        const before = new Map(current.items.map((item) => [item.id, JSON.stringify(item)]));
        for (const item of next.items) if (before.get(item.id) !== JSON.stringify(item)) item.updatedAt = stamp;
      }
      const recent = this.kept.get(id)!.recentChanges;
      const kept: Kept = {
        inspection: changed ? next : current,
        // Remembered even when nothing changed, so a late repeat can't undo a newer change.
        recentChanges: changeId ? [...recent, changeId].slice(-CHANGES_REMEMBERED) : recent,
      };
      await this.write(kept);
      this.kept.set(id, kept);
      if (changed) this.tell(id, stamp);
      return kept.inspection;
    });
  }

  remove(id: string): Promise<Inspection> {
    return this.inTurn(id, async () => {
      const gone = this.get(id);
      await rm(this.fileFor(id), { force: true });
      this.kept.delete(id);
      this.tell(id, nextStamp(gone.updatedAt));
      return gone;
    });
  }

  /** Calls back after every saved change. Returns a function that stops it. */
  subscribe(id: string, listener: Listener): () => void {
    const group = this.listeners.get(id) ?? new Set();
    this.listeners.set(id, group.add(listener));
    return () => {
      group.delete(listener);
      if (group.size === 0 && this.listeners.get(id) === group) this.listeners.delete(id);
    };
  }

  /** Waits for every save under way. */
  async idle(): Promise<void> {
    while (this.queues.size) await Promise.all(this.queues.values());
  }

  private tell(id: string, updatedAt: string) {
    for (const listener of [...(this.listeners.get(id) ?? [])]) listener(updatedAt);
  }

  private fileFor(id: string) {
    return path.join(this.folder, `${id}.json`);
  }

  private write(kept: Kept) {
    return writeWhole(this.fileFor(kept.inspection.id), JSON.stringify(kept, null, 2));
  }

  private inTurn<T>(key: string, work: () => Promise<T>): Promise<T> {
    const turn = (this.queues.get(key) ?? Promise.resolve()).then(work);
    const settled = turn.then(
      () => {},
      () => {},
    );
    this.queues.set(key, settled);
    void settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key);
    });
    return turn;
  }
}
