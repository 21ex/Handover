/** The work-order mock-up shows the inspection's own jobs and adds nothing to them. */
import { expect, it } from "vitest";
import type { Inspection, Item } from "../shared/types.ts";
import { workOrders } from "../web/src/pages/workOrders.ts";

it("makes one work order for each job on the fix list, the unsafe ones first", () => {
  const item = (id: string, rating: number, note: string, trade: string | null, photos = 0) => ({ id, name: id, room: "Hall", trade, decision: null, moveIn: { rating: 5, note: "", photos: [] }, moveOut: { rating, note, status: "rated", photos: Array(photos).fill({}) } }) as unknown as Item;
  const orders = workOrders({ unit: "Apartment 5", building: "Oak House", sourceFile: "a.xlsx", items: [item("Door", 2, " ", null), item("Wall", 4, "Scuff", null), item("Alarm", 1, "Missing", "electrician", 2)] } as unknown as Inspection);
  expect(orders).toEqual([
    { itemId: "Alarm", unit: "Apartment 5, Oak House", room: "Hall", name: "Alarm", problem: "Missing", urgent: true, trade: "electrician", photos: 2 },
    { itemId: "Door", unit: "Apartment 5, Oak House", room: "Hall", name: "Door", problem: "No note was written", urgent: false, trade: null, photos: 0 },
  ]);
});
