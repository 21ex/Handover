import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { canEditMoveIn } from "../shared/byhand.ts";
import { canFinish, changeOf, factsOf, fingerprint, fixList, isCurrent, questionFor } from "../shared/compare.ts";
import { RATINGS, TRADES, type Box, type Health, type Inspection, type Item, type Photo, type PlanRead, type PhotoCheck, type PhotoOrigin, type Rating, type RoomDraft, type Suggestion, type Trade, type When } from "../shared/types.ts";
import { blankFile } from "./blank.ts";
import { MAX_FILE_BYTES, readInspectionFile } from "./import.ts";
import { MAX_PHOTO_BYTES, type PhotoFiles } from "./photos.ts";
import { LONGEST, SHORTEST } from "../shared/measure.ts";
import { KINDS } from "../web/src/art/kind.ts";
import { floorPicture } from "./report/floor.ts";
import { contentDisposition, everythingCsv, fixListCsv, renderPdf, renderReport, reportFileName } from "./report.ts";
import { Problem, newId, type Store } from "./store.ts";

/** What the server needs from the AI. Tests pass a stand-in. */
export interface Ai {
  health(): Health["ai"];
  suggest(item: Item): Promise<Suggestion>;
  checkPhotos(item: Item, read: (p: Photo) => Promise<Buffer>): Promise<PhotoCheck>;
  draftRoom(room: string, items: Item[], transcript: string): Promise<RoomDraft>;
  suggestTrades(items: Item[]): Promise<Record<string, Trade>>;
  readPlan(photo: Photo, rooms: string[], read: (p: Photo) => Promise<Buffer>): Promise<PlanRead>;
}

export interface Parts {
  store: Store;
  photos: PhotoFiles;
  ai: Ai;
  /** The built screens and the test results, both optional. */
  distDir?: string;
  accuracyFile?: string;
  unclearFile?: string;
  /** The made-up apartment for trying the tool. */
  sampleFile?: string;
  phoneUrl?: () => string | undefined;
  /** How long an item has to be left alone before the AI is asked about it. */
  waitMs?: number;
}

// ---- Rules for one item ----

const itemOf = (inspection: Inspection, itemId: string): Item => {
  const item = inspection.items.find((i) => i.id === itemId);
  if (!item) throw new Problem("This item isn’t in the inspection any more. Reload the page.", 404);
  return item;
};

/** A finished report is a record. Only reopening it, or adding an item, makes it editable again. */
const locked = () => new Problem("This report is finished. Reopen it to change something.", 409);
function mustBeOpen(inspection: Inspection): Inspection {
  if (inspection.finishedAt) throw locked();
  return inspection;
}

/** What a photo check rests on: which photos there are, and the notes they are compared with. */
const photoFacts = (item: Item) =>
  JSON.stringify([item.moveIn.photos.map((p) => p.id), item.moveOut.photos.map((p) => p.id), item.moveIn.note.trim(), item.moveOut.note.trim()]);
const hasBothPhotos = (item: Item) => item.moveIn.photos.length > 0 && item.moveOut.photos.length > 0;
const photoCheckIsCurrent = (item: Item) => item.photoCheck?.basedOn === photoFacts(item);

/** What was in a file stays as it was in the file. What was typed in here can be put right until the move-out starts. */
function mustTakeMoveIn(inspection: Inspection) {
  mustBeOpen(inspection);
  if (!inspection.byHand) throw new Problem("This move-in record came from an Excel file, so it stays as it was in the file.", 409);
  if (!canEditMoveIn(inspection)) throw new Problem("The move-in record can’t be changed any more, because the move-out has started.", 409);
}

/** A new item, with nothing said about it at move-out yet. */
const newItem = (entry: { number: number; room: string; name: string } & Partial<Pick<Item, "ageAtMoveIn" | "addedLater">> & { rating?: Rating | null; note?: string }): Item => ({
  id: newId(),
  number: entry.number,
  room: entry.room,
  name: entry.name,
  ageAtMoveIn: entry.ageAtMoveIn ?? "",
  moveIn: { rating: entry.rating ?? null, note: entry.note ?? "", photos: [] },
  moveOut: { rating: null, note: "", photos: [], status: "todo", notCheckedReason: "", via: null, enteredAt: null },
  addedLater: entry.addedLater ?? false,
  suggestion: null,
  photoCheck: null,
  decision: null,
  trade: null,
  updatedAt: "",
});

type MoveOutEdit = z.infer<typeof MoveOutBody>;

/** Rating it, saying why it couldn't be checked, or undoing either. */
function enterMoveOut(item: Item, edit: MoveOutEdit, stamp: string) {
  const out = item.moveOut;
  const status = edit.status ?? (edit.rating ? "rated" : edit.rating === null && out.status === "rated" ? "todo" : out.status);
  // Notes and reasons are kept exactly as typed. Trimming them here would take away a space someone is still typing after.
  const reason = edit.notCheckedReason ?? out.notCheckedReason;
  const rating = status === "rated" ? (edit.rating === undefined ? out.rating : edit.rating) : null;

  if (status !== "rated" && edit.rating) throw new Problem("An item can’t have a rating and be marked as not checked. Choose one.");
  if (status === "rated" && rating === null) throw new Problem("Pick a rating from 1 to 5.");
  if (status === "not_checked" && !reason.trim()) throw new Problem("Say why it couldn’t be checked.");
  if (status !== "not_checked" && edit.notCheckedReason?.trim()) throw new Problem("A reason only goes with an item that couldn’t be checked.");

  const answer = () => JSON.stringify([out.status, out.rating, out.notCheckedReason]);
  const before = answer();
  const earlier = { ...out };
  out.status = status;
  out.rating = rating;
  out.notCheckedReason = status === "not_checked" ? reason : "";
  if (edit.ifEnteredAt !== undefined && answer() !== before && !isWhatTheySaw(earlier, edit.ifEnteredAt)) throw new Problem(keptInstead(earlier), 409);
  if (edit.note !== undefined) out.note = edit.note;
  if (edit.via !== undefined) out.via = edit.via;
  if (answer() !== before) out.enteredAt = stamp;
  if (status === "todo") out.via = out.enteredAt = null;
}

/** `enteredAt` moves with every new rating or reason, and with nothing else. Null is an item nobody had answered. */
const isWhatTheySaw = (out: Item["moveOut"], seen: string | null) => (seen === null ? out.status === "todo" : out.enteredAt === seen);

function keptInstead(out: Item["moveOut"]): string {
  if (out.status === "todo") return "This item’s answer was cleared in the meantime. Look at it again.";
  if (out.status === "not_checked") return `This item was marked as not checked in the meantime (“${out.notCheckedReason.trim()}”). That was kept.`;
  return `This item was rated ${out.rating} ${RATINGS.find((r) => r.value === out.rating)!.word} in the meantime. That rating was kept.`;
}

/** After any edit: a decision made on other facts no longer stands, and neither does an answer about them. */
function dropWhatIsOutOfDate(item: Item, factsBefore: string) {
  if (factsOf(item) !== factsBefore) item.decision = null;
  if (item.suggestion && (!isCurrent(item) || !questionFor(item))) item.suggestion = null;
  if (item.photoCheck && (!photoCheckIsCurrent(item) || !hasBothPhotos(item))) item.photoCheck = null;
}

function checkDecision(item: Item, label: string | null) {
  const change = changeOf(item);
  if (change === "to_do") throw new Problem("This item hasn’t been walked yet. Rate it first.", 409);
  if (change === "cannot_compare") throw new Problem("This item can’t be compared, so it doesn’t get a label.", 409);
  if (!questionFor(item)) throw new Problem("Nothing is noted as changed on this item. Add a note first, then choose a label.", 409);
  if (change === "worse" && label === null) throw new Problem("This item got worse, so it needs one of the three labels.");
}

// ---- Asking the AI in the background ----

const AT_ONCE = 4;
const GIVE_UP_MS = 5 * 60_000;

/** Why a new try failed, when an earlier good answer was kept instead. Otherwise nothing. */
type Outcome = string | void;

/** Asks after things settle down, never more than a few at once, and only saves an answer that still fits. */
export class Assistant {
  private parts: Parts;
  private timers = new Map<string, NodeJS.Timeout>();
  private running = new Map<string, { about: string; done: Promise<Outcome> }>();
  private waiting: (() => void)[] = [];
  private busy = 0;
  private opened = new Set<string>();

  constructor(parts: Parts) {
    this.parts = parts;
  }

  /** Called after each save that could need an answer. */
  itemChanged(inspection: Inspection, itemId: string) {
    const item = itemOf(inspection, itemId);
    if (questionFor(item) && !isCurrent(item) && !item.decision) this.later(`suggest/${itemId}`, () => this.suggest(inspection.id, itemId));
    if (hasBothPhotos(item) && !photoCheckIsCurrent(item)) this.later(`photos/${itemId}`, () => this.checkPhotos(inspection.id, itemId));
    if (fixList(inspection.items).some((i) => !i.trade)) this.later(`trades/${inspection.id}`, () => this.suggestTrades(inspection.id));
  }

  /** The first time an inspection is opened after a start, ask again for anything the last run never got to. */
  inspectionOpened(inspection: Inspection) {
    if (inspection.finishedAt || this.opened.has(inspection.id)) return;
    this.opened.add(inspection.id);
    const ready = this.parts.ai.health().ready;
    const failedBefore = (answer: { status: string } | null) => ready && answer?.status === "failed";
    for (const item of inspection.items) {
      if (questionFor(item) && !item.decision && (!isCurrent(item) || failedBefore(item.suggestion)))
        this.later(`suggest/${item.id}`, () => this.suggest(inspection.id, item.id), 0);
      if (hasBothPhotos(item) && (!photoCheckIsCurrent(item) || (failedBefore(item.photoCheck) && !item.decision)))
        this.later(`photos/${item.id}`, () => this.checkPhotos(inspection.id, item.id), 0);
    }
    if (fixList(inspection.items).some((i) => !i.trade)) this.later(`trades/${inspection.id}`, () => this.suggestTrades(inspection.id), 0);
  }

  /** Answers that arrived while the report was finished were dropped, so look again for anything missing. */
  reopened(inspection: Inspection) {
    this.opened.delete(inspection.id);
    this.inspectionOpened(inspection);
  }

  /** `byHand` is a person asking again. Otherwise an item someone has already decided is left alone. */
  suggest(id: string, itemId: string, byHand = false): Promise<Outcome> {
    const wanted = () => {
      const item = this.itemIfOpen(id, itemId);
      if (!item || !questionFor(item)) return undefined;
      return byHand || (!item.decision && (!isCurrent(item) || item.suggestion?.status === "failed")) ? item : undefined;
    };
    const item = wanted();
    if (!item) return Promise.resolve();
    return this.start(`suggest/${itemId}`, fingerprint(item), async () => {
      const asked = wanted();
      if (!asked) return;
      const facts = fingerprint(asked);
      const answer = await inTime(this.parts.ai.suggest(structuredClone(asked))).catch((error): Suggestion => {
        console.error("The suggestion failed:", error);
        return {
          kind: questionFor(asked)!, status: "failed", label: null, alternative: null, mark: null, evidence: [], checkNext: "", checks: [],
          reason: "The suggestion couldn’t be made. Choose the label yourself, or ask again.",
          secondRead: null, model: "", at: new Date().toISOString(), basedOn: facts,
        };
      });
      let kept = undefined as Outcome;
      await this.save(id, itemId, (now) => {
        if (fingerprint(now) !== facts || !questionFor(now)) return;
        // Decided while the AI was thinking. A late "nothing new here" must not take the item out of the review.
        if (now.decision && !byHand) return;
        // A failed second try doesn't wipe out a good answer.
        if (answer.status === "failed" && isCurrent(now) && now.suggestion!.status !== "failed") kept = answer.reason;
        else now.suggestion = { ...answer, basedOn: facts };
      });
      return kept;
    });
  }

  checkPhotos(id: string, itemId: string, byHand = false): Promise<Outcome> {
    const wanted = () => {
      const item = this.itemIfOpen(id, itemId);
      if (!item || !hasBothPhotos(item)) return undefined;
      return byHand || !photoCheckIsCurrent(item) || item.photoCheck?.status === "failed" ? item : undefined;
    };
    const item = wanted();
    if (!item) return Promise.resolve();
    return this.start(`photos/${itemId}`, photoFacts(item), async () => {
      const asked = wanted();
      if (!asked) return;
      const facts = photoFacts(asked);
      const read = async (photo: Photo) => (await this.parts.photos.read(photo.file)).data;
      const answer = await inTime(this.parts.ai.checkPhotos(structuredClone(asked), read)).catch((error): PhotoCheck => {
        console.error("The photo check failed:", error);
        return {
          status: "failed", sameView: "no", differences: [], mismatch: "The photos couldn’t be compared. Look at them yourself, or ask again.",
          checkNext: "", model: "", at: new Date().toISOString(), basedOn: facts,
        };
      });
      let kept = undefined as Outcome;
      await this.save(id, itemId, (now) => {
        if (photoFacts(now) !== facts) return;
        if (answer.status === "failed" && photoCheckIsCurrent(now) && now.photoCheck!.status !== "failed") kept = answer.mismatch;
        else now.photoCheck = { ...answer, basedOn: facts };
      });
      return kept;
    });
  }

  private suggestTrades(id: string): Promise<Outcome> {
    const tried = new Set<string>();
    const lacking = () => {
      const inspection = this.parts.store.find(id);
      return !inspection || inspection.finishedAt ? [] : fixList(inspection.items).filter((i) => !i.trade && !tried.has(i.id));
    };
    // One request at a time for each inspection. Repairs added meanwhile go into the next round.
    return this.start(`trades/${id}`, "all", async () => {
      for (let asked = lacking(); asked.length > 0 && this.parts.ai.health().ready; asked = lacking()) {
        for (const item of asked) tried.add(item.id);
        const answer = await inTime(this.parts.ai.suggestTrades(structuredClone(asked)));
        await this.parts.store.update(id, (inspection) => {
          if (inspection.finishedAt) return;
          for (const item of fixList(inspection.items)) {
            const trade = answer[item.id];
            // Someone may have chosen while the AI was thinking. Their choice stays.
            if (!item.trade && TRADES.some((t) => t.value === trade)) item.trade = trade!;
          }
        });
      }
    });
  }

  /** Stops asking. Answers already on their way are dropped with the process. */
  stop() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  /** Waits until nothing is planned or running. */
  async idle(): Promise<void> {
    while (this.timers.size || this.running.size) {
      await Promise.all([...this.running.values()].map((r) => r.done));
      await new Promise((r) => setTimeout(r, 5));
    }
  }

  private itemIfOpen(id: string, itemId: string): Item | undefined {
    const inspection = this.parts.store.find(id);
    return inspection?.finishedAt ? undefined : inspection?.items.find((i) => i.id === itemId);
  }

  /** Drops the answer if the report was finished while the AI was thinking. */
  private save(id: string, itemId: string, edit: (item: Item) => void) {
    return this.parts.store.update(id, (inspection) => {
      if (inspection.finishedAt) return;
      const item = inspection.items.find((i) => i.id === itemId);
      if (item) edit(item);
    });
  }

  private later(key: string, ask: () => Promise<Outcome>, wait = this.parts.waitMs ?? 1200) {
    clearTimeout(this.timers.get(key));
    const timer = setTimeout(() => {
      this.timers.delete(key);
      void ask();
    }, wait);
    this.timers.set(key, timer);
  }

  /** Asking about the same facts twice joins the request already under way. Never rejects. */
  private start(key: string, about: string, work: () => Promise<Outcome>): Promise<Outcome> {
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
    const already = this.running.get(key);
    if (already?.about === about) return already.done;
    const run = { about, done: Promise.resolve() as Promise<Outcome> };
    run.done = this.inTurn(work)
      .catch((error): Outcome => {
        // Deleted while the AI was thinking, or AI is off. Neither needs a person to do anything.
        if (!(error instanceof Problem && error.status === 404) && error?.name !== "AiUnavailable") console.error("Background work failed:", error);
      })
      .finally(() => {
        if (this.running.get(key) === run) this.running.delete(key);
      });
    this.running.set(key, run);
    return run.done;
  }

  private async inTurn(work: () => Promise<Outcome>): Promise<Outcome> {
    if (this.busy >= AT_ONCE) await new Promise<void>((go) => this.waiting.push(go));
    else this.busy++;
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.busy--;
    }
  }
}

/** The AI has its own time limits. This one only stops a lost answer from holding a place in the line for good. */
async function inTime<T>(answer: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error("no answer in time")), GIVE_UP_MS);
    timer.unref();
  });
  try {
    return await Promise.race([answer, limit]);
  } finally {
    clearTimeout(timer);
  }
}

// ---- What a request may contain ----

const text = (what: string, longest: number) =>
  z.string({ error: `${what} has to be text.` }).max(longest, { error: `${what} is too long. Keep it under ${longest} letters.` });
const needed = (what: string, longest: number) => text(what, longest).trim().min(1, { error: `${what} is missing. Fill it in and try again.` });
const ratingOrNone = z.union([z.null(), ...RATINGS.map((r) => z.literal(r.value))], { error: "A rating has to be a whole number from 1 to 5." }) as z.ZodType<Rating | null>;
const label = z.enum(["wear", "damage", "maintenance"], { error: "The label has to be Normal wear, Damage or Maintenance." });

const MoveOutBody = z.object({
  rating: ratingOrNone.optional(),
  note: text("The note", 2000).optional(),
  status: z.enum(["todo", "rated", "not_checked"], { error: "That isn’t something an item can be marked as." }).optional(),
  notCheckedReason: text("The reason", 500).optional(),
  via: z.enum(["tap", "voice"], { error: "An entry is either tapped or spoken." }).nullable().optional(),
  /**
   * The item's moveOut.enteredAt in the server's copy this person was looking at. If someone has answered it since, the
   * change is refused instead of replacing their answer. For "same as move-in" and its undo, which are entered without a look at the newest rating.
   */
  ifEnteredAt: text("The time of the last answer", 40).nullable().optional(),
});
const NewItemBody = z.object({
  room: needed("The room", 80),
  name: needed("What to check", 120),
  ageAtMoveIn: text("The age", 80).trim().default(""),
  rating: ratingOrNone.default(null),
  note: text("The note", 2000).trim().default(""),
});
const MoveInBody = z.object({
  rating: ratingOrNone.optional(),
  note: text("The note", 2000).optional(),
  name: needed("What to check", 120).optional(),
  ageAtMoveIn: text("The age", 80).trim().optional(),
});
const isDate = (day: string) => /^(?:19|20|21)\d\d-\d\d-\d\d$/.test(day) && new Date(`${day}T00:00:00Z`).toJSON()?.startsWith(day);
const date = (what: string) => text(what, 10).trim().refine((day) => !day || isDate(day), { error: `${what} isn’t a real date. Choose it again.` });
const inOrder = (d: { moveInDate: string; moveOutDate: string }) => !d.moveInDate || !d.moveOutDate || d.moveInDate <= d.moveOutDate;
const OUT_OF_ORDER = { error: "The move-out date is before the move-in date. Change one of them." };
const Details = z.object({ unit: needed("The apartment", 80), building: text("The building", 120).trim(), moveInDate: date("The move-in date"), moveOutDate: date("The move-out date").default("") });
const DetailsBody = Details.refine(inOrder, OUT_OF_ORDER);
const NewApartmentBody = Details.extend({
  building: needed("The building", 120),
  moveInDate: date("The move-in date").min(1, { error: "The move-in date is missing. Fill it in and try again." }),
  rooms: z.array(z.object({
    name: needed("The name of a room", 80),
    items: z.array(needed("What to check", 120)).min(1, { error: "Every room needs at least one thing to check." }),
  })).min(1, { error: "Choose at least one room." }).max(60, { error: "That is more than 60 rooms. Leave some out." }),
}).refine(inOrder, OUT_OF_ORDER)
  .refine((a) => new Set(a.rooms.map((r) => r.name.toLowerCase())).size === a.rooms.length, { error: "Two rooms have the same name. Give one of them another name." })
  .refine((a) => a.rooms.reduce((sum, r) => sum + r.items.length, 0) <= 1000, { error: "That is more than 1000 items. Leave some out." });
const DecisionBody = z.object({ label: label.nullable(), note: text("The note", 2000).trim().default("") });
const TradeBody = z.object({ trade: z.enum(TRADES.map((t) => t.value) as [Trade, ...Trade[]], { error: "That isn’t one of the trades on the list. Pick one from the list." }) });
const share = z.number({ error: "A place on the plan has to be a number." }).min(0, { error: "That place is outside the plan. Pick a place on the plan." }).max(1, { error: "That place is outside the plan. Pick a place on the plan." });
const SpotBody = z.object({ spot: z.object({ x: share, y: share }).nullable() });
const SIDE = "A side of a room is between 0.5 and 30 metres (2 and 98 feet).";
const side = z.number({ error: SIDE }).min(SHORTEST, SIDE).max(LONGEST, SIDE);
const place = z.number().min(-2000).max(2000);
const Measures = { sizes: z.record(z.string().max(80), z.object({ w: side, d: side, from: z.enum(["plan", "typed"]) })).optional(), units: z.enum(["m", "ft"]).optional() };
const PlanRoomsBody = z.object({ rooms: z.record(z.string().max(80), z.object({ x: share, y: share, w: share, h: share, kind: z.enum(KINDS).optional() })), wide: z.number().min(1).max(200).nullish(), wideFrom: z.enum(["printed", "judged"]).optional(), ...Measures });
const LayoutBody = z.object({ layout: z.array(z.array(z.object({ name: z.string().min(1).max(80), kind: z.enum(KINDS), size: z.enum(["s", "m", "l"]), at: z.object({ x: place, y: place, w: side, h: side }).optional() })).min(1).max(12)).max(60).nullable(), ...Measures });
const OriginField = z.object({ found: z.enum(["ai", "record", "none"]), by: z.string().max(60) });
const FinishedBody = z.object({ finished: z.boolean({ error: "Say whether the report is finished or not." }) });
const DraftBody = z.object({ room: needed("The room", 80), transcript: needed("What was said about the room", 10_000) });

async function bodyOf<T>(c: Context, shape: z.ZodType<T>): Promise<T> {
  const sent = await c.req.json().catch(() => null);
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) throw new Problem("That couldn’t be read. Reload the page and try again.");
  const result = shape.safeParse(sent);
  if (!result.success) throw new Problem(result.error.issues[0]!.message);
  return result.data;
}

/** What the phone read in the original file. It is only kept when it makes sense, and a photo is never refused over it. */
function originOf(sent: FormDataEntryValue | null): PhotoOrigin | undefined {
  if (typeof sent !== "string") return undefined;
  try { return OriginField.safeParse(JSON.parse(sent)).data; } catch { return undefined; }
}

async function formOf(c: Context): Promise<FormData> {
  return c.req.raw.formData().catch(() => {
    throw new Problem("The file didn’t arrive in one piece. Try again.");
  });
}

/** A phone that lost signal sends the same change again with the same id. */
function changeIdOf(c: Context): string | undefined {
  const id = c.req.header("x-change-id")?.trim();
  if (id && id.length > 100) throw new Problem("The change id is too long. Reload the page and try again.");
  return id || undefined;
}

// ---- Who may change things ----

const DEV_SCREENS_PORT = "4311"; // `npm run dev` serves the screens here and passes requests on

/** Other websites open in the same browser must not be able to change anything. Tools without a browser send no origin. */
function fromAnotherSite(c: Context): boolean {
  const site = c.req.header("sec-fetch-site");
  if (site === "same-origin") return false;
  if (site === "cross-site") return true;
  const origin = c.req.header("origin");
  if (!origin) return false;
  if (!URL.canParse(origin)) return true;
  const from = new URL(origin);
  if (from.host === c.req.header("host")) return false;
  return !(from.port === DEV_SCREENS_PORT && isThisComputer(from.hostname));
}

function isThisComputer(host: string): boolean {
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return true;
  return Object.values(networkInterfaces()).some((list) => list?.some((a) => a.address === host));
}

// ---- The routes ----

export function createApp(parts: Parts) {
  const { store, photos, ai } = parts;
  const assistant = new Assistant(parts);
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof Problem) return c.json({ error: error.message }, error.status, error.status === 403 ? { connection: "close" } : undefined);
    console.error(error);
    const full = (error as NodeJS.ErrnoException).code === "ENOSPC";
    return c.json({ error: full ? "Nothing was saved because this computer’s disk is full. Free some space and try again." : "Something went wrong and nothing was saved. Try again." }, 500);
  });

  // For phones on weak Wi-Fi. It only touches text: photos, PDFs and the live updates go out as they are.
  // The report page is nearly all photos, so squeezing it takes a second and saves little.
  const squeeze = compress();
  app.use((c, next) => (c.req.path.endsWith("/report.html") ? next() : squeeze(c, next)));

  app.use(async (c, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method) && fromAnotherSite(c))
      throw new Problem("Changes can only be made from the tool’s own pages. Open Handover and make the change there.", 403);
    await next();
    c.header("x-content-type-options", "nosniff");
  });
  app.use("/api/*", async (c, next) => {
    await next();
    if (!c.res.headers.has("cache-control")) c.header("cache-control", "no-store");
  });

  const limit = (megabytes: number, message: string) =>
    bodyLimit({
      maxSize: megabytes * 1024 * 1024,
      onError: async (c) => {
        await letItArrive(c.req.raw.body);
        return c.json({ error: message }, 413, { connection: "close" });
      },
    });
  const roomForForm = 1; // the form around a file takes a little space too
  const fileLimit = limit(MAX_FILE_BYTES / 1024 / 1024 + roomForForm, "This file is bigger than 10 MB. Remove any pictures from it and load it again.");
  const photoLimit = limit(MAX_PHOTO_BYTES / 1024 / 1024 + roomForForm, "That photo is bigger than 12 MB. Choose a smaller one.");
  const textLimit = limit(1, "That is too much text to save at once. Make it shorter and try again.");

  /** Edits one item, clears what no longer fits, saves, and asks the AI about it if needed. */
  async function changeItem(c: Context, edit: (item: Item, stamp: string) => void): Promise<Inspection> {
    const itemId = c.req.param("itemId")!;
    const saved = await store.update(
      c.req.param("id")!,
      (inspection, stamp) => {
        const item = itemOf(inspection, itemId);
        const facts = factsOf(item);
        const before = JSON.stringify(item);
        edit(item, stamp);
        if (inspection.finishedAt) {
          // Checked here and not earlier, so finishing at the same moment can't slip past. Changing nothing is fine.
          if (JSON.stringify(item) !== before) throw locked();
          return;
        }
        dropWhatIsOutOfDate(item, facts);
        if (inspection.byHand && item.moveOut.rating !== null) inspection.moveInLockedAt ??= stamp;
      },
      changeIdOf(c),
    );
    assistant.itemChanged(saved, itemId);
    return saved;
  }

  app.get("/api/health", (c) => c.json({ ok: true, phoneUrl: parts.phoneUrl?.(), ai: ai.health() } satisfies Health));

  app.get("/api/inspections", (c) => c.json(store.list()));

  app.post("/api/inspections/import", fileLimit, async (c) => {
    const file = (await formOf(c)).get("file");
    const changeId = changeIdOf(c);
    const already = store.createdBy(changeId);
    if (already) return c.json(already);
    if (!(file instanceof File)) throw new Problem("No file arrived. Choose the Excel file with the move-in inspection.");
    const imported = await readInspectionFile(Buffer.from(await file.arrayBuffer()), file.name);
    return c.json(await store.create(imported, changeId));
  });

  /** The same as loading the sample file by hand: only its move-in record, with no photos, move-out ratings or decisions. */
  app.post("/api/inspections/sample", async (c) => {
    const changeId = changeIdOf(c);
    const already = store.createdBy(changeId);
    if (already) return c.json(already);
    const file = parts.sampleFile && (await readFile(parts.sampleFile).catch(() => null));
    if (!file) throw new Problem("The sample file isn’t on this computer. Load your own Excel file instead.", 404);
    return c.json(await store.create(await readInspectionFile(file, path.basename(parts.sampleFile!)), changeId));
  });

  /** An apartment typed in here instead of loaded from a file. Nothing is rated yet. */
  app.post("/api/inspections", textLimit, async (c) => {
    const { rooms, ...details } = await bodyOf(c, NewApartmentBody);
    const items = rooms.flatMap((r) => r.items.map((name) => ({ room: r.name, name }))).map((item, n) => newItem({ ...item, number: n + 1 }));
    return c.json(await store.create({ ...details, sourceFile: "", rooms: rooms.map((r) => r.name), items, importNotes: [], byHand: true }, changeIdOf(c)));
  });

  app.get("/api/blank.xlsx", async (c) =>
    c.body(new Uint8Array(await blankFile()), 200, {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": contentDisposition("Move-in record.xlsx", "attachment"),
    }));

  app.put("/api/inspections/:id/details", textLimit, async (c) => {
    const details = await bodyOf(c, DetailsBody);
    return c.json(await store.update(c.req.param("id"), (inspection) => void Object.assign(mustBeOpen(inspection), details), changeIdOf(c)));
  });

  app.get("/api/inspections/:id", (c) => {
    const inspection = store.get(c.req.param("id"));
    assistant.inspectionOpened(inspection);
    return c.json(inspection);
  });

  app.delete("/api/inspections/:id", async (c) => {
    const gone = await store.remove(c.req.param("id"));
    await photos.remove([...gone.items.flatMap((i) => [...i.moveIn.photos, ...i.moveOut.photos]), ...(gone.floorPlan ? [gone.floorPlan.photo] : [])].map((p) => p.file));
    return c.json({ ok: true });
  });

  app.get("/api/inspections/:id/events", (c) => {
    const id = c.req.param("id");
    const seen = c.req.header("last-event-id");
    const now = store.get(id).updatedAt;
    return streamSSE(c, async (stream) => {
      // Says hello with the current version, so a phone that was offline catches up when it reconnects.
      const toSend: string[] = seen === now ? [] : [now];
      let wake = () => {};
      const stop = store.subscribe(id, (updatedAt) => {
        toSend.push(updatedAt);
        wake();
      });
      stream.onAbort(() => {
        stop();
        wake();
      });
      while (!stream.aborted) {
        const next = toSend.shift();
        if (next) {
          await stream.writeSSE({ data: JSON.stringify({ updatedAt: next }), id: next });
          continue;
        }
        let quiet: NodeJS.Timeout | undefined;
        const heard = await new Promise<boolean>((done) => {
          wake = () => done(true);
          quiet = setTimeout(() => done(false), 25_000);
        });
        clearTimeout(quiet);
        if (!heard) await stream.write(": still here\n\n");
      }
      stop();
    });
  });

  /** Only for a record entered by hand, and only until the move-out starts. */
  app.patch("/api/inspections/:id/items/:itemId/move-in", textLimit, async (c) => {
    const { rating, note, name, ageAtMoveIn } = await bodyOf(c, MoveInBody);
    return c.json(await store.update(c.req.param("id"), (inspection) => {
      mustTakeMoveIn(inspection);
      const item = itemOf(inspection, c.req.param("itemId"));
      if (rating !== undefined) item.moveIn.rating = rating;
      if (note !== undefined) item.moveIn.note = note;
      if (name !== undefined) item.name = name;
      if (ageAtMoveIn !== undefined) item.ageAtMoveIn = ageAtMoveIn;
    }, changeIdOf(c)));
  });

  app.delete("/api/inspections/:id/items/:itemId", async (c) => {
    let gone: Item | undefined;
    const saved = await store.update(c.req.param("id"), (inspection) => {
      mustTakeMoveIn(inspection);
      gone = itemOf(inspection, c.req.param("itemId"));
      if (inspection.items.length === 1) throw new Problem("This is the only item. Add another one first, then remove this one.", 409);
      inspection.items = inspection.items.filter((i) => i !== gone);
      inspection.rooms = inspection.rooms.filter((r) => inspection.items.some((i) => i.room === r));
    }, changeIdOf(c));
    if (gone) await photos.remove([...gone.moveIn.photos, ...gone.moveOut.photos].map((p) => p.file));
    return c.json(saved);
  });

  app.patch("/api/inspections/:id/items/:itemId/move-out", textLimit, async (c) => {
    const edit = await bodyOf(c, MoveOutBody);
    if (Object.entries(edit).every(([name, v]) => name === "ifEnteredAt" || v === undefined)) throw new Problem("There was nothing to save. Change something first, then save.");
    return c.json(await changeItem(c, (item, stamp) => enterMoveOut(item, edit, stamp)));
  });

  app.post("/api/inspections/:id/items", textLimit, async (c) => {
    const entry = await bodyOf(c, NewItemBody);
    const wasFinished = store.get(c.req.param("id")).finishedAt;
    const saved = await store.update(
      c.req.param("id"),
      (inspection) => {
        const addedLater = !canEditMoveIn(inspection);
        const known = inspection.rooms.find((r) => r.toLowerCase() === entry.room.toLowerCase());
        if (!known) inspection.rooms.push(entry.room);
        inspection.finishedAt = null; // the new item hasn't been looked at yet
        inspection.items.push(newItem({
          ...entry,
          number: Math.max(0, ...inspection.items.map((i) => i.number)) + 1,
          room: known ?? entry.room,
          // While a record is still being typed in, this is part of it.
          addedLater,
        }));
      },
      changeIdOf(c),
    );
    if (wasFinished && !saved.finishedAt) assistant.reopened(saved);
    return c.json(saved);
  });

  app.post("/api/inspections/:id/items/:itemId/photos/:when", photoLimit, async (c) => {
    const { id, itemId, when } = c.req.param();
    const form = await formOf(c); // always read to the end, or the connection can't be used again
    if (when !== "moveIn" && when !== "moveOut") throw new Problem("A photo is either from move-in or from move-out. Pick one of the two.");
    itemOf(store.get(id!), itemId!); // before saving a file for an item that isn't there
    if (store.hasApplied(id!, changeIdOf(c))) return c.json(store.get(id!));
    mustBeOpen(store.get(id!)); // before saving a file that would only be thrown away

    const file = form.get("photo");
    if (!(file instanceof File)) throw new Problem("No photo arrived. Take it again.");
    const [width, height] = ["width", "height"].map((side) => Number(form.get(side)));
    if (![width, height].every((n) => Number.isInteger(n) && n! > 0 && n! <= 20_000)) throw new Problem("The size of the photo is missing. Take it again.");

    const photo = await photos.save(Buffer.from(await file.arrayBuffer()), { width: width!, height: height! });
    const origin = originOf(form.get("origin"));
    if (origin) photo.origin = origin;
    const isKept = (i: Inspection) => itemOf(i, itemId!)[when as When].photos.some((p) => p.id === photo.id);
    try {
      const saved = await changeItem(c, (item) => void item[when as When].photos.push(photo));
      // The same photo sent twice at the same moment: the first one counts.
      if (!isKept(saved)) await photos.remove([photo.file]);
      return c.json(saved);
    } catch (error) {
      await photos.remove([photo.file]);
      throw error;
    }
  });

  app.delete("/api/inspections/:id/items/:itemId/photos/:photoId", async (c) => {
    const { photoId } = c.req.param();
    const gone: string[] = [];
    const saved = await changeItem(c, (item) => {
      for (const side of [item.moveIn, item.moveOut]) {
        gone.push(...side.photos.filter((p) => p.id === photoId).map((p) => p.file));
        side.photos = side.photos.filter((p) => p.id !== photoId);
      }
      if (gone.length === 0) throw new Problem("This photo was already removed. Reload the page to see what is there now.", 404);
    });
    await photos.remove(gone);
    return c.json(saved);
  });

  app.post("/api/inspections/:id/items/:itemId/suggest", async (c) => {
    const { id, itemId } = c.req.param();
    const item = itemOf(store.get(id), itemId);
    mustBeOpen(store.get(id));
    if (!questionFor(item)) throw new Problem("There is nothing to suggest for this item. Choose the label yourself.", 409);
    const failed = await assistant.suggest(id, itemId, true);
    if (failed) throw new Problem(`${failed} The earlier suggestion is still here.`, 503);
    return c.json(mustBeOpen(store.get(id)));
  });

  app.post("/api/inspections/:id/items/:itemId/check-photos", async (c) => {
    const { id, itemId } = c.req.param();
    const item = itemOf(store.get(id), itemId);
    mustBeOpen(store.get(id));
    if (!hasBothPhotos(item)) throw new Problem("Add a photo from both dates first, then they can be compared.", 409);
    const failed = await assistant.checkPhotos(id, itemId, true);
    if (failed) throw new Problem(`${failed} The earlier answer is still here.`, 503);
    return c.json(mustBeOpen(store.get(id)));
  });

  app.post("/api/inspections/:id/draft-room", textLimit, async (c) => {
    const inspection = mustBeOpen(store.get(c.req.param("id"))); // the entries couldn't be saved
    const { room, transcript } = await bodyOf(c, DraftBody);
    const here = inspection.items.filter((i) => i.room.toLowerCase() === room.toLowerCase());
    if (here.length === 0) throw new Problem(`There is no room called “${room}” in this inspection. Reload the page and try again.`, 404);
    try {
      return c.json(await inTime(ai.draftRoom(here[0]!.room, structuredClone(here), transcript)));
    } catch (error) {
      if ((error as Error).name === "AiUnavailable") throw new Problem((error as Error).message, 503);
      console.error("The room draft failed:", error);
      throw new Problem("The notes couldn’t be turned into entries. Your words are still here. Try again, or enter the items by hand.", 502);
    }
  });

  app.put("/api/inspections/:id/items/:itemId/decision", textLimit, async (c) => {
    const choice = await bodyOf(c, DecisionBody);
    const saved = await changeItem(c, (item, stamp) => {
      checkDecision(item, choice.label);
      const suggested = isCurrent(item) && item.suggestion!.status !== "failed" ? item.suggestion!.label : null;
      item.decision = { ...choice, suggested, at: stamp };
    });
    return c.json(saved);
  });
  app.delete("/api/inspections/:id/items/:itemId/decision", async (c) => c.json(await changeItem(c, (item) => void (item.decision = null))));

  app.put("/api/inspections/:id/items/:itemId/trade", textLimit, async (c) => {
    const { trade } = await bodyOf(c, TradeBody);
    return c.json(await changeItem(c, (item) => void (item.trade = trade)));
  });

  /** Where in its room a person put the mark. Null goes back to the item's own place. */
  app.put("/api/inspections/:id/items/:itemId/spot", textLimit, async (c) => {
    const { spot } = await bodyOf(c, SpotBody);
    return c.json(await changeItem(c, (item) => void (item.spot = spot)));
  });

  // ---- The manager's own floor plan ----

  /** Sizes that were printed on a drawing go when the drawing goes. */
  const dropRead = (inspection: Inspection) => {
    if (inspection.sizes) inspection.sizes = Object.fromEntries(Object.entries(inspection.sizes).filter(([, s]) => s.from !== "plan"));
  };

  /** The real sizes of rooms, and what they are shown in. Left as they are when they weren't sent. */
  const measure = (inspection: Inspection, sizes?: Inspection["sizes"], units?: Inspection["units"]) => {
    if (sizes) {
      const known = new Set(inspection.items.map((i) => i.room));
      inspection.sizes = Object.fromEntries(Object.entries(sizes).filter(([name]) => known.has(name)));
    }
    if (units) inspection.units = units;
  };

  app.post("/api/inspections/:id/floor-plan", photoLimit, async (c) => {
    const id = c.req.param("id");
    const form = await formOf(c);
    mustBeOpen(store.get(id));
    const file = form.get("photo");
    if (!(file instanceof File)) throw new Problem("No picture arrived. Choose the floor plan again.");
    const [width, height] = ["width", "height"].map((side) => Number(form.get(side)));
    if (![width, height].every((n) => Number.isInteger(n) && n! > 0 && n! <= 20_000)) throw new Problem("The size of the picture is missing. Choose it again.");
    const photo = await photos.save(Buffer.from(await file.arrayBuffer()), { width: width!, height: height! });
    let old: string | undefined;
    try {
      const saved = await store.update(id, (inspection) => {
        mustBeOpen(inspection);
        old = inspection.floorPlan?.photo.file;
        inspection.floorPlan = { photo, rooms: {} };
        dropRead(inspection);
      }, changeIdOf(c));
      if (old) await photos.remove([old]);
      return c.json(saved);
    } catch (error) {
      await photos.remove([photo.file]);
      throw error;
    }
  });
  app.put("/api/inspections/:id/floor-plan/rooms", textLimit, async (c) => {
    const { rooms, wide, wideFrom, sizes, units } = await bodyOf(c, PlanRoomsBody);
    return c.json(await store.update(c.req.param("id"), (inspection) => {
      mustBeOpen(inspection);
      if (!inspection.floorPlan) throw new Problem("Add a floor plan first.", 409);
      const known = new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)]);
      for (const [name, b] of Object.entries(rooms)) {
        if (!known.has(name)) throw new Problem(`There is no room called “${name}” in this inspection. Reload the page and try again.`, 404);
        if (b.w < 0.02 || b.h < 0.02 || b.x + b.w > 1.001 || b.y + b.h > 1.001) throw new Problem(`${name} doesn’t fit on the plan. Move it or make it smaller.`);
      }
      inspection.floorPlan.rooms = rooms;
      if (wide !== undefined) Object.assign(inspection.floorPlan, { wide, wideFrom });
      measure(inspection, sizes, units);
      inspection.layout = null; // the last one a person made is the one that shows
    }, changeIdOf(c)));
  });
  /** The floor put together from ready-made rooms. Null goes back to the drawing, or to the example. */
  app.put("/api/inspections/:id/layout", textLimit, async (c) => {
    const { layout, sizes, units } = await bodyOf(c, LayoutBody);
    return c.json(await store.update(c.req.param("id"), (inspection) => {
      mustBeOpen(inspection);
      const known = new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)]), seen = new Set<string>();
      for (const { name } of layout?.flat() ?? []) {
        if (!known.has(name)) throw new Problem(`There is no room called “${name}” in this inspection. Reload the page and try again.`, 404);
        if (seen.has(name)) throw new Problem(`${name} is on the floor twice. Reload the page and try again.`);
        seen.add(name);
      }
      inspection.layout = layout?.length ? layout : null;
      measure(inspection, sizes, units);
    }, changeIdOf(c)));
  });
  /** Saves nothing. The person sees the boxes on the plan first. */
  app.post("/api/inspections/:id/floor-plan/read", async (c) => {
    const inspection = mustBeOpen(store.get(c.req.param("id")));
    if (!inspection.floorPlan) throw new Problem("Add a floor plan first.", 409);
    const names = [...new Set(inspection.items.map((i) => i.room))];
    try {
      return c.json(await inTime(ai.readPlan(inspection.floorPlan.photo, names, readPhoto)));
    } catch (error) {
      if ((error as Error).name === "AiUnavailable") throw new Problem((error as Error).message, 503);
      console.error("Reading the floor plan failed:", error);
      throw new Problem("The plan couldn’t be read. Draw the rooms yourself, or ask again.", 502);
    }
  });
  app.delete("/api/inspections/:id/floor-plan", async (c) => {
    let gone: string | undefined;
    const saved = await store.update(c.req.param("id"), (inspection) => {
      mustBeOpen(inspection);
      gone = inspection.floorPlan?.photo.file;
      inspection.floorPlan = null;
      dropRead(inspection);
    }, changeIdOf(c));
    if (gone) await photos.remove([gone]);
    return c.json(saved);
  });

  app.put("/api/inspections/:id/finished", textLimit, async (c) => {
    const { finished } = await bodyOf(c, FinishedBody);
    const wasFinished = store.get(c.req.param("id")).finishedAt;
    const saved = await store.update(
      c.req.param("id"),
      (inspection, stamp) => {
        if (finished) mustBeComplete(inspection);
        inspection.finishedAt = finished ? (inspection.finishedAt ?? stamp) : null;
      },
      changeIdOf(c),
    );
    if (wasFinished && !saved.finishedAt) assistant.reopened(saved);
    return c.json(saved);
  });

  // ---- Files to take away. Shown in the page unless ?download is added. ----

  const readPhoto = async (photo: Photo) => (await photos.read(photo.file)).data;
  const howToOpen = (c: Context) => (c.req.query("download") === undefined ? "inline" : "attachment");

  /** The 3D floor as a picture, taken from this tool's own page. Without a browser the report draws it flat. */
  const floorOf = (c: Context, inspection: Inspection) => floorPicture(inspection, (c.env as { incoming?: { socket?: { localPort?: number } } } | undefined)?.incoming?.socket?.localPort);
  app.get("/api/inspections/:id/report.html", async (c) => {
    const inspection = store.get(c.req.param("id"));
    mustBeComplete(inspection);
    c.header("content-disposition", contentDisposition(reportFileName(inspection, "html"), howToOpen(c)));
    return c.html(await renderReport(inspection, readPhoto, await floorOf(c, inspection)));
  });
  app.get("/api/inspections/:id/report.pdf", async (c) => {
    const inspection = store.get(c.req.param("id"));
    mustBeComplete(inspection);
    const pdf = await renderPdf(await renderReport(inspection, readPhoto, await floorOf(c, inspection))).catch((error) => {
      if (error?.code === "no_browser") throw new Problem(error.message, 503);
      console.error("The PDF failed:", error);
      throw new Problem("The PDF couldn’t be made. Try again, or download the web page and print it.", 500);
    });
    return c.body(new Uint8Array(pdf), 200, {
      "content-type": "application/pdf",
      "content-disposition": contentDisposition(reportFileName(inspection, "pdf"), howToOpen(c)),
    });
  });
  app.get("/api/inspections/:id/fix-list.csv", (c) => {
    const inspection = store.get(c.req.param("id"));
    return c.body(fixListCsv(inspection), 200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": contentDisposition(reportFileName(inspection, "csv")),
    });
  });

  app.get("/api/inspections/:id/items.csv", (c) => {
    const inspection = store.get(c.req.param("id"));
    return c.body(everythingCsv(inspection), 200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": contentDisposition(reportFileName(inspection, "csv").replace(/fix[- ]list/i, "all items")),
    });
  });

  app.get("/api/accuracy", async (c) => {
    const results = parts.accuracyFile && (await readFile(parts.accuracyFile, "utf8").catch(() => null));
    if (!results) throw new Problem("The AI hasn’t been tested yet, so there is no result to show. You can still choose every label yourself.", 404);
    const unclear = parts.unclearFile && (await readFile(parts.unclearFile, "utf8").catch(() => null));
    return c.json({ ...JSON.parse(results), unclear: unclear ? JSON.parse(unclear) : null });
  });

  app.get("/photos/:file", async (c) => {
    const { data, type } = await photos.read(c.req.param("file"));
    // Names are random and never reused, so a copy never goes out of date.
    return c.body(new Uint8Array(data), 200, { "content-type": type, "cache-control": "private, max-age=31536000, immutable" });
  });

  app.all("/api/*", () => {
    throw new Problem("There is nothing at this address. Go back to the list of apartments.", 404);
  });

  // ---- The screens. Any other address is a page inside the tool. ----

  if (parts.distDir) {
    const dist = parts.distDir;
    app.use("*", serveStatic({
      root: dist,
      onFound: (file, c) => c.header("cache-control", file.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache"),
    }));
    app.get("*", async (c) => {
      if (path.extname(c.req.path)) return c.text("Not found", 404);
      const page = await readFile(path.join(dist, "index.html"), "utf8").catch(() => null);
      if (!page) return c.text("The screens haven’t been built yet. Stop this and run “npm start”.", 503);
      return c.html(page, 200, { "cache-control": "no-cache" });
    });
  }

  return { app, assistant };
}

/** A browser only reads the answer once its upload is done. Cutting it off would show a network error instead of the reason. */
async function letItArrive(body: ReadableStream<Uint8Array> | null) {
  if (!body || body.locked) return;
  const reader = body.getReader();
  for (let size = 0; size < 100 * 1024 * 1024; ) {
    const { done, value } = await reader.read();
    if (done) return;
    size += value.length;
  }
}

function mustBeComplete(inspection: Inspection) {
  const { ok, missing } = canFinish(inspection);
  if (!ok) throw new Problem(`The report isn’t ready yet: ${missing.join(" and ")}.`, 409);
}
