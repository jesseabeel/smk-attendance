import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { formatWeekend } from "./dates";
import { formatInt } from "./format";
import { ParseError, parseDatasetJson, parseWorkbookBytes } from "./parseWorkbook";
import { diffWeekends } from "./storage";
import type { Dataset, Weekend } from "./types";

const LIST_LIMIT = 8;

export interface RefreshResult {
  wrote: boolean;
  summary: string[];
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => canonical(item));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (key === "importedAt") continue;
      if (key === "otherServiceNames" && Array.isArray(record[key])) {
        out[key] = [...(record[key] as string[])].sort();
        continue;
      }
      out[key] = canonical(record[key]);
    }
    return out;
  }
  return value;
}

function sameDataset(previous: Dataset, next: Dataset): boolean {
  return JSON.stringify(canonical(previous)) === JSON.stringify(canonical(next));
}

function weekendKey(weekend: Weekend): string {
  return JSON.stringify(canonical(weekend));
}

/** Keep already-shipped weekend objects when their counts did not change, so a new week does not reshuffle older rows. */
function withStableWeekends(previous: Dataset | null, next: Dataset): Dataset {
  if (!previous) return next;
  const prior = new Map(previous.weekends.map((weekend) => [weekend.sunday, weekend]));
  return {
    ...next,
    weekends: next.weekends.map((weekend) => {
      const old = prior.get(weekend.sunday);
      if (old && weekendKey(old) === weekendKey(weekend)) return old;
      return weekend;
    }),
  };
}

function weekendLabel(dataset: Dataset | null, sunday: string): string {
  const weekend = dataset?.weekends.find((item) => item.sunday === sunday);
  if (!weekend) return sunday;
  return formatWeekend(weekend.saturday, weekend.sunday);
}

function listLines(items: string[]): string[] {
  if (items.length === 0) return [];
  const shown = items.slice(0, LIST_LIMIT);
  const lines = shown.map((item) => `  ${item}`);
  if (items.length > shown.length) lines.push(`  … and ${items.length - shown.length} more`);
  return lines;
}

export function formatRefreshSummary(fileLabel: string, previous: Dataset | null, next: Dataset): string[] {
  const diff = diffWeekends(previous?.weekends ?? [], next.weekends);
  const lines = [
    fileLabel,
    `Weekends added: ${diff.added.length}`,
    ...listLines(diff.added.map((sunday) => weekendLabel(next, sunday))),
    `Weekends changed: ${diff.changed.length}`,
    ...listLines(diff.changed.map((row) => `${weekendLabel(next, row.sunday)}: ${formatInt(row.from)} → ${formatInt(row.to)}`)),
    `Weekends removed: ${diff.removed.length}`,
    ...listLines(diff.removed.map((sunday) => weekendLabel(previous, sunday))),
  ];
  const counted = next.weekends.filter((weekend) => weekend.counted);
  const latest = counted.at(-1);
  if (!latest) {
    lines.push("Latest weekend: none");
    return lines;
  }
  const yearRows = counted.filter((weekend) => weekend.year === latest.year);
  const yearTotal = yearRows.reduce((sum, weekend) => sum + weekend.total, 0);
  lines.push(`Latest weekend: ${formatWeekend(latest.saturday, latest.sunday)} · ${formatInt(latest.total)}`);
  lines.push(`${latest.year}: ${formatInt(yearTotal)} across ${yearRows.length} weekends`);
  return lines;
}

export function refreshMasterFile(inputPath: string, outputPath: string): RefreshResult {
  const resolvedIn = resolve(inputPath);
  const resolvedOut = resolve(outputPath);
  if (!existsSync(resolvedIn)) {
    throw new ParseError(`Workbook not found: ${inputPath}`);
  }
  const parsed = parseWorkbookBytes(readFileSync(resolvedIn), basename(resolvedIn));
  if (parsed.kind !== "master") {
    throw new ParseError("Expected the SMK master workbook (Data and Summary sheets), not a single weekend sheet.");
  }
  const previous = existsSync(resolvedOut) ? parseDatasetJson(readFileSync(resolvedOut, "utf8")) : null;
  const next = withStableWeekends(previous, parsed.dataset);
  const summary = formatRefreshSummary(inputPath, previous, next);
  for (const warning of parsed.warnings) summary.push(`Warning: ${warning}`);
  const wrote = !previous || !sameDataset(previous, next);
  if (wrote) {
    writeFileSync(resolvedOut, `${JSON.stringify(next, null, 2)}\n`);
    summary.push(`Wrote ${outputPath}`);
  } else {
    summary.push(`No weekend changes. Left ${outputPath} unchanged.`);
  }
  return { wrote, summary };
}
