// PART D owns this folder. See part D in section 9 of PLAN.md.
//
// To see this screen with data: load the move-in, then use the testing tools in the footer.
//
// Useful pieces:
//   const { inspection, busy, run } = useInspection()
//   run(api.suggest)                          asks the AI for labels (part C)
//   run(() => api.decide(item.id, label))     label is null for "No label needed"
//   statusOf, needsDecision, isUrgent, whyNotComparable, readyToFinish from shared/compare
//   ItemHeader, LabelTag, ConditionScale, PhotoPair, Button, Banner from src/design
import { EmptyState } from '../../design';

export function ReviewScreen() {
  return <EmptyState title="Review goes here">Part D builds this screen.</EmptyState>;
}
