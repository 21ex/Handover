import ExcelJS from "exceljs";
import { COMMON_ROOMS } from "../shared/byhand.ts";

const HEADINGS = ["Item", "Room", "What to check", "Age at move-in", "Rating (1 to 5)", "Note"];
const WIDTHS = [18, 24, 28, 18, 18, 46];
const line = { style: "thin", color: { argb: "FFB7C4D1" } } as const;
const box = { top: line, bottom: line, left: line, right: line };

/** An Excel file to fill in: the apartment at the top, then the common rooms and items with no ratings. It loads as it is. */
export async function blankFile(): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Move-in", { views: [{ state: "frozen", ySplit: 8 }] });
  WIDTHS.forEach((width, n) => (sheet.getColumn(n + 1).width = width));

  sheet.addRow(["Fill in the boxes. Add rows, and delete the ones you don’t need. Leave a rating empty if you don’t know it."]);
  for (const [name, isDate] of [["Apartment", false], ["Building", false], ["Move-in date", true], ["Move-out date", true]] as const) {
    const row = sheet.addRow([name]);
    row.getCell(1).font = { bold: true };
    row.getCell(2).border = box;
    row.getCell(2).alignment = { horizontal: "left" };
    // Real dates, so 03/04 is never taken for the wrong month.
    if (isDate) row.getCell(2).numFmt = "yyyy-mm-dd";
  }
  sheet.addRow(["Ratings: 5 is excellent, 4 is good, 3 is fair, 2 is poor, 1 is unsafe."]);
  sheet.addRow([]);

  const head = sheet.addRow(HEADINGS);
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1825" } };
  });
  COMMON_ROOMS.flatMap((r) => r.items.map((name) => [r.name, name])).forEach(([room, name], n) => {
    const row = sheet.addRow([n + 1, room, name]);
    for (let col = 1; col <= HEADINGS.length; col++) row.getCell(col).border = box;
    row.getCell(5).dataValidation = {
      type: "whole", operator: "between", formulae: [1, 5], allowBlank: true, showErrorMessage: true,
      errorTitle: "Rating", error: "Type a whole number from 1 to 5, or leave it empty.",
    };
  });
  return Buffer.from(await book.xlsx.writeBuffer());
}
