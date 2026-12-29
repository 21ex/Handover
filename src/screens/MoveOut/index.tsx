// PART B owns this folder. See part B in section 9 of PLAN.md.
//
// Useful pieces:
//   const { inspection, busy, run } = useInspection()
//   run(() => api.saveMoveOut(item.id, rating, note))   rating is null for "Couldn't check this"
//   rooms(inspection.items) from shared/compare
//   RoomNav, ItemHeader, RatingPicker, ConditionScale, PhotoPair, Button from src/design
import { EmptyState } from '../../design';
import { useInspection } from '../../useInspection';

export function MoveOutScreen() {
  const { inspection } = useInspection();
  if (!inspection) return <LoadFirst />;
  return <EmptyState title="Move-out entry goes here">Part B builds this screen.</EmptyState>;
}

function LoadFirst() {
  return (
    <EmptyState title="Load the move-in record first" actions={<a className="btn btn--main" href="#/move-in">Go to move-in</a>}>
      The move-out is compared with it, item by item.
    </EmptyState>
  );
}
