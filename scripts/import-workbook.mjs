import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseWorkbookBytes } from "../src/lib/parseWorkbook.ts";

const input = resolve(process.argv[2] ?? "workbook/SMK Attendance Master 2021-2026.xlsx");
const output = resolve(process.argv[3] ?? "src/data/attendance-data.json");
const bytes = readFileSync(input);
const parsed = parseWorkbookBytes(bytes, input.split("/").pop() ?? "SMK Attendance Master.xlsx");

if (parsed.kind !== "master") {
  console.error("Expected the SMK master workbook (Data + Summary sheets).");
  process.exit(1);
}

const dataset = parsed.dataset;
writeFileSync(output, `${JSON.stringify(dataset, null, 2)}\n`);

const byYear = new Map();
for (const weekend of dataset.weekends) {
  const current = byYear.get(weekend.year) ?? { total: 0, weekends: 0, keptOut: 0 };
  if (weekend.counted) {
    current.total += weekend.total;
    current.weekends += 1;
  } else current.keptOut += 1;
  byYear.set(weekend.year, current);
}

console.log(`Wrote ${output}`);
console.log(`Data rows ${dataset.dataRows} · counted weekends ${dataset.weekends.filter((weekend) => weekend.counted).length} · anomalies ${dataset.anomalies.length}`);
for (const year of [...byYear.keys()].sort()) {
  const row = byYear.get(year);
  const extra = row.keptOut ? `, ${row.keptOut} kept out of the total` : "";
  console.log(`  ${year}  ${row.total.toLocaleString("en-US")}  (${row.weekends} weekends${extra})`);
}
if (parsed.warnings.length) {
  for (const warning of parsed.warnings) console.log(`warning: ${warning}`);
}
