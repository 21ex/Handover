import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { summarize } from "../shared/compare.ts";
import type { Inspection } from "../shared/types.ts";

/* Saves the newest finished report into report/, and checks every rating and note in it against both sheets of an Excel file.
   With the tool running: npm run save-report [-- the-file.xlsx]. It never finishes a report itself: a person does that. */

const root = path.resolve(import.meta.dirname, "..");
const base = `http://localhost:${process.env.PORT || 4310}/api/inspections`;
const stop = (why: string): never => { console.error(why); process.exit(1); };
const all = (await fetch(base).then((r) => r.json(), () => stop("Start the tool first, with npm start."))) as Inspection[];
const done = all.filter((i) => i.finishedAt).sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))[0] ?? stop("No report is finished yet. Decide every change, press Finish on the report page, then run this again.");

const text = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" && "richText" in v ? (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("") : String(v)).trim();
const book = new ExcelJS.Workbook();
await book.xlsx.load((await readFile(path.resolve(root, process.argv[2] ?? "sample/maple-court-210.xlsx"))).buffer as ArrayBuffer);
const wrong: string[] = [];
let checked = 0;
for (const [side, name] of [["moveIn", "Move-in"], ["moveOut", "Move-out"]] as const) {
  const sheet = book.worksheets.find((s) => s.name.trim().toLowerCase() === name.toLowerCase()) ?? stop(`There is no sheet called ${name}.`);
  const head = new Map<string, number>();
  sheet.getRow(1).eachCell((c, n) => head.set(text(c.value).toLowerCase(), n));
  const at = (start: string) => [...head].find(([h]) => h.startsWith(start))?.[1] ?? stop(`${name} has no column called ${start}.`);
  sheet.eachRow((row, n) => {
    const number = Number(text(row.getCell(at("item")).value));
    if (n === 1 || !number) return;
    const item = done.items.find((i) => i.number === number);
    if (!item) return void wrong.push(`Item ${number} isn’t in the report.`);
    checked++;
    const rating = text(row.getCell(at("rating")).value), note = text(row.getCell(at("note")).value);
    if (rating !== text(item[side].rating)) wrong.push(`Item ${number}, ${name} rating: the file has ${rating || "none"}, the report has ${item[side].rating ?? "none"}.`);
    const said = side === "moveOut" && item.moveOut.status === "not_checked" ? item.moveOut.notCheckedReason : item[side].note;
    if (note !== said.trim()) wrong.push(`Item ${number}, ${name} note: the file has “${note}”, the report has “${said.trim()}”.`);
  });
}

await mkdir(path.join(root, "report"), { recursive: true });
for (const [from, to] of [["report.pdf", "report.pdf"], ["report.html", "report.html"], ["fix-list.csv", "fix-list.csv"], ["items.csv", "all-items.csv"]]) {
  const res = await fetch(`${base}/${done.id}/${from}`);
  if (!res.ok) stop(`${from} couldn’t be made: ${await res.text()}`);
  await writeFile(path.join(root, "report", to!), new Uint8Array(await res.arrayBuffer()));
}
const s = summarize(done.items);
console.log(`Saved ${done.unit} in report/. ${s.total} items: ${s.worse} worse, ${s.better} better, ${s.cannotCompare} can’t be compared, ${s.unsafe} unsafe. Labels: ${s.byLabel.wear} normal wear, ${s.byLabel.damage} damage, ${s.byLabel.maintenance} maintenance.`);
console.log(wrong.length ? `${wrong.length} differences from the Excel file:\n${wrong.join("\n")}` : `All ${checked} rows match the Excel file.`);
