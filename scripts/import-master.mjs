import { ParseError } from "../src/lib/parseWorkbook.ts";
import { refreshMasterFile } from "../src/lib/refreshMaster.ts";

const input = process.argv[2];
const output = process.argv[3] ?? "src/data/attendance-data.json";

if (!input) {
  console.error("Usage: npm run import-master -- path/to/master.xlsx");
  process.exit(1);
}

try {
  const result = refreshMasterFile(input, output);
  console.log(result.summary.join("\n"));
} catch (error) {
  if (error instanceof ParseError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
