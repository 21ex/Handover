import { fixList, isUnsafe } from "../../../shared/compare.ts";
import type { Inspection, Trade } from "../../../shared/types.ts";

/** One job the way it could arrive in the software a property manager already uses. Everything in it comes from the inspection. */
export interface WorkOrder { itemId: string; unit: string; room: string; name: string; problem: string; urgent: boolean; trade: Trade | null; photos: number }

/** The fix list, one work order for each job. The unsafe ones come first, as they do there. */
export function workOrders(inspection: Inspection): WorkOrder[] {
  const unit = [inspection.unit, inspection.building].filter(Boolean).join(", ") || inspection.sourceFile;
  return fixList(inspection.items).map((i) => ({
    itemId: i.id,
    unit,
    room: i.room,
    name: i.name,
    problem: i.moveOut.note.trim() || "No note was written",
    urgent: isUnsafe(i),
    trade: i.trade,
    photos: i.moveOut.photos.length,
  }));
}
