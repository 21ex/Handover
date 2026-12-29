// TESTING ONLY. Delete this folder before we submit (see section 13 of PLAN.md).
// The labels here follow the item number, so they're deliberately meaningless.
// They let parts B and D see their screens before part C is ready.
import { readFileSync } from 'node:fs';
import { Router } from 'express';
import { needsDecision } from '../../shared/compare';
import type { Label } from '../../shared/types';
import { recordMoveOut } from '../changes';
import { readMoveOut } from '../loadExcel';
import { SAMPLE_FILE } from '../sampleFile';
import { requireInspection, saveInspection } from '../store';

export const devRoutes = Router();

devRoutes.post('/fill-move-out', async (_req, res) => {
  const inspection = requireInspection();
  const rows = new Map((await readMoveOut(readFileSync(SAMPLE_FILE))).map((row) => [row.id, row]));
  res.json(
    saveInspection({
      ...inspection,
      items: inspection.items.map((item) => {
        const row = rows.get(item.id);
        return row ? recordMoveOut(item, row.rating, row.note) : item;
      }),
    }),
  );
});

devRoutes.post('/sample-labels', (_req, res) => {
  const inspection = requireInspection();
  const order: Label[] = ['wear', 'damage', 'maintenance'];
  res.json(
    saveInspection({
      ...inspection,
      usingSampleLabels: true,
      items: inspection.items.map((item) => {
        if (!needsDecision(item)) return item;
        const label = order[item.id % 3]!;
        const unsure = item.id % 5 === 0;
        return {
          ...item,
          decision: null,
          suggestion: {
            label,
            somethingNew: true,
            reason: 'Sample reason, only here to test the layout.',
            quote: item.moveOut!.note.split(' ').slice(0, 3).join(' '),
            unsure,
            otherLabel: unsure ? order[(item.id + 1) % 3]! : null,
            problems: item.id === 14 ? ["Sample problem: the quoted words aren't in the note."] : [],
            model: 'sample',
            createdAt: new Date().toISOString(),
          },
        };
      }),
    }),
  );
});
