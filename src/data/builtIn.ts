import raw from "./attendance-data.json";
import { isDataset } from "../lib/parseWorkbook";
import type { Dataset } from "../lib/types";

if (!isDataset(raw)) {
  throw new Error("Built-in attendance data failed validation.");
}

export const builtInDataset: Dataset = raw;
