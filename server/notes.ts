import type { Inspection } from "../shared/types.ts";

/** Printed in the report, so it only says where the move-out came from. True before the walk and after it. */
export const MOVE_OUT_IS_WALKED = "Move-out ratings and notes are entered during the walk, not taken from the file.";
/** For the person who loaded the file. */
export const MOVE_OUT_SHEET_LEFT = "The file also has a move-out sheet. It wasn’t loaded, because the move-out is entered during the walk.";

/** Inspections saved earlier have the fuller sentence among the notes the report prints. */
export function splitOldNotes(inspection: Inspection): Inspection {
  if (!inspection.importNotes?.includes(MOVE_OUT_SHEET_LEFT)) return inspection;
  return {
    ...inspection,
    importNotes: inspection.importNotes.map((n) => (n === MOVE_OUT_SHEET_LEFT ? MOVE_OUT_IS_WALKED : n)),
    recordOnlyNotes: [...(inspection.recordOnlyNotes ?? []), MOVE_OUT_SHEET_LEFT],
  };
}
