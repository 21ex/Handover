// PART C owns this folder. See section 7 of PLAN.md.
//   POST /api/suggest   labels every item where needsDecision(item) is true, in one request
//   GET  /api/score     returns the latest test results
// Set usingSampleLabels to false when real suggestions are saved.
// Never return made-up labels when a call fails. Throw a Problem that says what to do.
import { Router } from 'express';
import { Problem } from '../store';

export const aiRoutes = Router();

aiRoutes.post('/suggest', () => {
  throw new Problem(501, "Suggested labels aren't built yet. They're in part C.");
});

aiRoutes.get('/score', () => {
  throw new Problem(501, "The test score isn't built yet. It's in part C.");
});
