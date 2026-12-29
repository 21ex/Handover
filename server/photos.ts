// PART B owns this file.
//   POST   /api/items/:id/photos?side=moveIn|moveOut   the body is one JPEG
//   DELETE /api/items/:id/photos/:photoId
// Save files in PHOTO_DIR (from store.ts). The server already shows that folder at /photos.
// Both routes return the whole updated Inspection, the same as the other routes.
import { Router } from 'express';
import { Problem } from './store';

export const photoRoutes = Router();

photoRoutes.post('/items/:id/photos', () => {
  throw new Problem(501, "Adding photos isn't built yet. It's in part B.");
});

photoRoutes.delete('/items/:id/photos/:photoId', () => {
  throw new Problem(501, "Removing photos isn't built yet. It's in part B.");
});
