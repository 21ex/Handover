import { readFileSync } from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { AppConfig, Rating } from '../shared/types';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file yet. The app still runs, only the AI needs a key.
}

// These read settings when they load, so they come after .env.
const { aiRoutes } = await import('./ai/index');
const { recordDecision, recordMoveOut } = await import('./changes');
const { ExcelProblem, loadMoveIn } = await import('./loadExcel');
const { photoRoutes } = await import('./photos');
const { SAMPLE_FILE } = await import('./sampleFile');
const { getInspection, PHOTO_DIR, Problem, requireItem, saveInspection, saveItem } = await import('./store');

const devTools = process.env.DEV_TOOLS === 'true';
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use('/photos', express.static(PHOTO_DIR));

app.get('/api/config', (_req, res) => {
  res.json({ devTools } satisfies AppConfig);
});

app.get('/api/inspection', (_req, res) => {
  res.json(getInspection());
});

// Send an .xlsx file as the body, or nothing to use the file from the brief. Starts fresh.
app.post('/api/load-move-in', express.raw({ type: 'application/octet-stream', limit: '10mb' }), async (req, res) => {
  const uploaded = Buffer.isBuffer(req.body) && req.body.length > 0;
  res.json(saveInspection(await loadMoveIn(uploaded ? req.body : readFileSync(SAMPLE_FILE))));
});

const moveOutBody = z.object({
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.null()], {
    error: 'The rating must be 1 to 5, or empty if it was not checked.',
  }),
  note: z.string().max(1000, 'Keep the note under 1,000 characters.'),
});

app.put('/api/items/:id/move-out', (req, res) => {
  const { rating, note } = moveOutBody.parse(req.body);
  res.json(saveItem(recordMoveOut(requireItem(Number(req.params.id)), rating as Rating | null, note)));
});

const decisionBody = z.object({ label: z.enum(['wear', 'damage', 'maintenance']).nullable() });

app.put('/api/items/:id/decision', (req, res) => {
  const { label } = decisionBody.parse(req.body);
  const item = requireItem(Number(req.params.id));
  try {
    res.json(saveItem(recordDecision(item, label)));
  } catch (error) {
    throw new Problem(409, (error as Error).message);
  }
});

app.use('/api', photoRoutes);
app.use('/api', aiRoutes);
if (devTools) app.use('/api/dev', (await import('./dev/index')).devRoutes);

app.use('/api', (req, _res) => {
  throw new Problem(404, `There is no ${req.method} ${req.originalUrl}.`);
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof Problem) return void res.status(error.status).json({ error: error.message });
  if (error instanceof ExcelProblem) return void res.status(400).json({ error: error.message });
  if (error instanceof z.ZodError) {
    return void res.status(400).json({ error: error.issues[0]?.message ?? 'Something in that entry is not valid.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Something went wrong on the server. The details are in the terminal.' });
});

const port = Number(process.env.PORT ?? 8787);
app.listen(port, '127.0.0.1', () => console.log(`Server ready on port ${port}`));
