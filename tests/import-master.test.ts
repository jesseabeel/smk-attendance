import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { addDays } from "../src/lib/dates";
import { ParseError, parseWorkbookBytes } from "../src/lib/parseWorkbook";
import { formatRefreshSummary, refreshMasterFile } from "../src/lib/refreshMaster";
import type { Dataset } from "../src/lib/types";

const workbookPath = resolve("workbook/SMK Attendance Master 2021-2026.xlsx");
const jsonPath = resolve("src/data/attendance-data.json");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const DATA_HEADER = [
  "Date",
  "Weekend Of (Sun)",
  "Year",
  "Month",
  "Month Name",
  "Service",
  "Section",
  "Room/Class",
  "Role",
  "Category",
  "In Grid",
  "Count",
  "Weekend Flag",
  "Event",
  "Source File",
  "Notes/Context",
  "Fill method",
];

interface Seed {
  sunday: string;
  elem?: number;
  prek?: number;
  nursery?: number;
  volunteer?: number;
  staff?: number;
  elevateKids?: number;
  elevateVolunteers?: number;
  parents?: number;
  /** Put this weekend's guest row on "Weekend (not split by service)". */
  unsplitGuests?: boolean;
  category?: string;
  countText?: string;
}

function sundays(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(start, index * 7));
}

function dataRow(
  seed: Seed,
  category: string,
  section: string,
  count: number | string,
  grid: string,
  service = "Sat 5:00 PM",
): (string | number)[] {
  const year = Number(seed.sunday.slice(0, 4));
  const month = Number(seed.sunday.slice(5, 7));
  return [
    seed.sunday,
    seed.sunday,
    year,
    month,
    MONTHS[month - 1],
    service,
    section,
    "Room",
    "Children",
    category,
    grid,
    count,
    1,
    "",
    "seed.xlsx",
    "",
    "",
  ];
}

function monthLine(label: string, values: number[]): (string | number)[] {
  const yearTotal = values.reduce((sum, value) => sum + value, 0);
  return [label, ...values.map((value) => (value === 0 ? "" : value)), yearTotal === 0 ? "" : yearTotal];
}

function yearSheet(
  year: number,
  seeds: Seed[],
  tweak?: { januaryTotal?: number; dropHeader?: boolean; guestsCounted?: boolean; elevateCounted?: boolean },
): (string | number)[][] {
  if (tweak?.dropHeader) return [["This is not a year tab"]];
  const buckets = {
    elem: Array(12).fill(0) as number[],
    prek: Array(12).fill(0) as number[],
    nursery: Array(12).fill(0) as number[],
    volunteer: Array(12).fill(0) as number[],
    staff: Array(12).fill(0) as number[],
    weekends: Array(12).fill(0) as number[],
    elevate: Array(12).fill(0) as number[],
    elevateVol: Array(12).fill(0) as number[],
    parents: Array(12).fill(0) as number[],
  };
  for (const seed of seeds) {
    if (Number(seed.sunday.slice(0, 4)) !== year) continue;
    const month = Number(seed.sunday.slice(5, 7)) - 1;
    buckets.elem[month] += seed.elem ?? 0;
    buckets.prek[month] += seed.prek ?? 0;
    buckets.nursery[month] += seed.nursery ?? 0;
    buckets.volunteer[month] += seed.volunteer ?? 0;
    buckets.staff[month] += seed.staff ?? 0;
    buckets.elevate[month] += seed.elevateKids ?? 0;
    buckets.elevateVol[month] += seed.elevateVolunteers ?? 0;
    buckets.parents[month] += seed.parents ?? 0;
    if ((seed.elem ?? 0) + (seed.prek ?? 0) + (seed.nursery ?? 0) + (seed.volunteer ?? 0) + (seed.staff ?? 0) > 0) {
      buckets.weekends[month] += 1;
    }
  }
  const total = buckets.elem.map(
    (value, index) => value + buckets.prek[index] + buckets.nursery[index] + buckets.volunteer[index] + buckets.staff[index],
  );
  if (tweak?.guestsCounted) {
    for (let index = 0; index < total.length; index += 1) total[index] += buckets.parents[index];
  }
  if (tweak?.elevateCounted) {
    for (let index = 0; index < total.length; index += 1) total[index] += buckets.elevate[index] + buckets.elevateVol[index];
  }
  if (tweak?.januaryTotal != null) total[0] = tweak.januaryTotal;
  const zeros = Array(12).fill(0) as number[];
  return [
    [`SMK Weekend Attendance ${year}`],
    ["Monthly totals of every weekend service"],
    [],
    ["Monthly totals", ...MONTHS, "Year Total"],
    monthLine("Kids Elem", buckets.elem),
    monthLine("Kids PreK", buckets.prek),
    monthLine("Kids Nursery", buckets.nursery),
    monthLine("Volunteer", buckets.volunteer),
    monthLine("Staff", buckets.staff),
    monthLine("Total", total),
    monthLine("Weekends counted", buckets.weekends),
    [],
    ["Kept out of the Total (memo)", ...MONTHS, "Year Total"],
    monthLine(tweak?.elevateCounted ? "Elevate Kids (COUNTED in the Total)" : "Elevate Kids", buckets.elevate),
    monthLine(tweak?.elevateCounted ? "Elevate Volunteer (COUNTED in the Total)" : "Elevate Volunteer", buckets.elevateVol),
    monthLine(tweak?.guestsCounted ? "Guests/Parents (COUNTED in the Total)" : "Parents/Other Adults", buckets.parents),
    monthLine("Midweek AWANA (all roles)", zeros),
    monthLine("Special Event", zeros),
    monthLine("Christmas Eve services", zeros),
  ];
}

function masterBuffer(
  seeds: Seed[],
  options?: {
    years?: number[];
    omitYears?: number[];
    guestsCounted?: boolean;
    elevateCounted?: boolean;
    tweak?: { year: number; januaryTotal?: number; dropHeader?: boolean };
    header?: string[];
  },
): Buffer {
  const rows: (string | number)[][] = [options?.header ?? DATA_HEADER];
  for (const seed of seeds) {
    const add = (category: string, section: string, count: number | undefined, grid = "Y") => {
      if (!count) return;
      rows.push(dataRow(seed, category, section, seed.countText ?? count, grid));
    };
    if (seed.category) {
      rows.push(dataRow(seed, seed.category, "Other", seed.countText ?? seed.elem ?? 1, "Y"));
      continue;
    }
    add("Kids Elem", "Elementary", seed.elem);
    add("Kids PreK", "Preschool", seed.prek);
    add("Kids Nursery", "Nursery", seed.nursery);
    add("Volunteer", "Elementary", seed.volunteer);
    add("Staff", "Staff", seed.staff);
    const elevateGrid = options?.elevateCounted ? "Y" : "N";
    if (seed.elevateKids) rows.push(dataRow(seed, "Elevate Kids", "Elevate", seed.elevateKids, elevateGrid));
    if (seed.elevateVolunteers) rows.push(dataRow(seed, "Elevate Volunteer", "Elevate", seed.elevateVolunteers, elevateGrid));
    if (seed.parents) {
      rows.push(
        dataRow(
          seed,
          "Parents/Other Adults",
          "Parents",
          seed.parents,
          options?.guestsCounted ? "Y" : "N",
          seed.unsplitGuests ? "Weekend (not split by service)" : "Sat 5:00 PM",
        ),
      );
    }
    if (seed.countText && !seed.elem) rows.push(dataRow(seed, "Kids Elem", "Elementary", seed.countText, "Y"));
  }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["SMK summary"], ["Built Jan 01, 2027 from a test fixture."]]), "Summary");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Data");
  const years = new Set(options?.years ?? seeds.map((seed) => Number(seed.sunday.slice(0, 4))));
  for (const year of [...years].sort()) {
    if (options?.omitYears?.includes(year)) continue;
    const tweak = options?.tweak?.year === year ? options.tweak : undefined;
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet(
        yearSheet(year, seeds, { ...tweak, guestsCounted: options?.guestsCounted, elevateCounted: options?.elevateCounted }),
      ),
      String(year),
    );
  }
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function parseMaster(buffer: Buffer) {
  const parsed = parseWorkbookBytes(buffer, "master.xlsx");
  if (parsed.kind !== "master") throw new Error("expected master");
  return parsed.dataset;
}

describe("weekly master import", () => {
  it("reproduces the workbook in the repo with no numeric changes on a second run", () => {
    const dir = mkdtempSync(join(tmpdir(), "smk-import-"));
    const output = join(dir, "attendance-data.json");
    refreshMasterFile(workbookPath, output);
    const before = readFileSync(output);
    const result = refreshMasterFile(workbookPath, output);
    expect(result.wrote).toBe(false);
    expect(readFileSync(output).equals(before)).toBe(true);
    expect(result.summary).toEqual([
      workbookPath,
      "Weekends added: 0",
      "Weekends changed: 0",
      "Weekends removed: 0",
      "Latest weekend: Dec 5–6, 2026 · 673",
      "2026: 32,153 across 49 weekends",
      `No weekend changes. Left ${output} unchanged.`,
    ]);
  }, 20_000);

  it("reports an added weekend and a changed total", () => {
    const previous = {
      weekends: [
        { sunday: "2026-12-06", saturday: "2026-12-05", total: 673, counted: true, otherServiceNames: ["Sun 11:00 AM", "Sun 8:00 AM"] },
      ],
    } as Dataset;
    const next = {
      weekends: [
        { sunday: "2026-12-06", saturday: "2026-12-05", total: 673, counted: true, otherServiceNames: ["Sun 8:00 AM", "Sun 11:00 AM"] },
        { sunday: "2026-12-13", saturday: "2026-12-12", total: 700, counted: true, year: 2026, otherServiceNames: [] },
      ],
    } as Dataset;
    const summary = formatRefreshSummary("master.xlsx", previous, next);
    expect(summary).toContain("Weekends added: 1");
    expect(summary).toContain("  Dec 12–13, 2026");
    expect(summary).toContain("Weekends changed: 0");
    expect(summary.some((line) => line.startsWith("Latest weekend:") && line.includes("700"))).toBe(true);

    const changed = formatRefreshSummary("master.xlsx", previous, {
      weekends: [{ sunday: "2026-12-06", saturday: "2026-12-05", total: 700, counted: true, year: 2026 }],
    } as Dataset);
    expect(changed).toContain("Weekends changed: 1");
    expect(changed).toContain("  Dec 5–6, 2026: 673 → 700");
  });

  it("keeps a later 2026 weekend and a new 2027 tab without a hardcoded year list", () => {
    const dates = [...sundays("2026-01-04", 50), "2027-01-03"];
    const seeds = dates.map((sunday, index) => ({
      sunday,
      elem: 100 + (index % 7),
      volunteer: 10,
      staff: 2,
      elevateKids: index === dates.length - 1 ? 4 : 0,
      parents: index === dates.length - 1 ? 1 : 0,
    }));
    const dataset = parseMaster(masterBuffer(seeds));
    const late2026 = dataset.weekends.find((weekend) => weekend.sunday === "2026-12-13");
    const first2027 = dataset.weekends.find((weekend) => weekend.sunday === "2027-01-03");
    expect(late2026?.counted).toBe(true);
    expect(late2026?.total).toBe((100 + (49 % 7)) + 10 + 2);
    expect(first2027?.year).toBe(2027);
    expect(first2027?.month).toBe(1);
    expect(first2027?.elem).toBe(100 + (50 % 7));
    expect(first2027?.memo.elevateKids).toBe(4);
    expect(first2027?.memo.parentsOtherAdults).toBe(1);
    expect(first2027?.total).toBe(first2027!.elem + 10 + 2);
    expect(dataset.weekends.filter((weekend) => weekend.year === 2027)).toHaveLength(1);
  });

  it("counts in-grid guests in the total and keeps out-of-grid guests as a memo", () => {
    const dates = sundays("2026-01-04", 50);
    const counted = dates.map((sunday, index) => ({ sunday, elem: 20, parents: index === 49 ? 85 : 0 }));
    const withGuests = parseMaster(masterBuffer(counted, { guestsCounted: true }));
    const latest = withGuests.weekends.find((weekend) => weekend.sunday === dates[49]);
    expect(latest?.guests).toBe(85);
    expect(latest?.total).toBe(105);
    expect(latest?.memo.parentsOtherAdults).toBe(0);
    expect(latest?.services.sat5.guests).toBe(85);
    expect(withGuests.weekends.filter((weekend) => weekend.sunday !== dates[49]).every((weekend) => weekend.guests == null && weekend.total === 20)).toBe(true);

    const memoOnly = dates.map((sunday, index) => ({ sunday, elem: 20, parents: index === 49 ? 4 : 0 }));
    const keptOut = parseMaster(masterBuffer(memoOnly));
    const memoWeekend = keptOut.weekends.find((weekend) => weekend.sunday === dates[49]);
    expect(memoWeekend?.guests).toBeUndefined();
    expect(memoWeekend?.total).toBe(20);
    expect(memoWeekend?.memo.parentsOtherAdults).toBe(4);
  });

  it("counts in-grid Elevate in the total but not in kids per volunteer, and leaves out-of-grid Elevate as a memo", () => {
    const dates = sundays("2026-01-04", 50);
    const counted = dates.map((sunday, index) => ({
      sunday,
      elem: 40,
      volunteer: 10,
      elevateKids: index === 49 ? 3 : 0,
      elevateVolunteers: index === 49 ? 2 : 0,
    }));
    const withElevate = parseMaster(masterBuffer(counted, { elevateCounted: true }));
    const latest = withElevate.weekends.find((weekend) => weekend.sunday === dates[49]);
    expect(latest?.elevateKids).toBe(3);
    expect(latest?.elevateVolunteers).toBe(2);
    expect(latest?.kids).toBe(40);
    expect(latest?.volunteer).toBe(10);
    expect(latest?.total).toBe(55);
    expect(latest?.memo.elevateKids).toBe(0);
    expect(latest?.memo.elevateVolunteers).toBe(0);

    const memoOnly = parseMaster(masterBuffer(counted));
    const keptOut = memoOnly.weekends.find((weekend) => weekend.sunday === dates[49]);
    expect(keptOut?.total).toBe(50);
    expect(keptOut?.elevateKids).toBeUndefined();
    expect(keptOut?.memo.elevateKids).toBe(3);
    expect(keptOut?.memo.elevateVolunteers).toBe(2);
  });

  it("counts an unsplit weekend guest without adding a fake service", () => {
    const dates = sundays("2026-01-04", 50);
    const seeds = dates.map((sunday, index) => ({
      sunday,
      elem: 10,
      parents: index === 49 ? 19 : 0,
      unsplitGuests: index === 49,
    }));
    const dataset = parseMaster(masterBuffer(seeds, { guestsCounted: true }));
    const latest = dataset.weekends.find((weekend) => weekend.sunday === dates[49]);
    expect(latest?.guests).toBe(19);
    expect(latest?.total).toBe(29);
    expect(latest?.kids).toBe(10);
    expect(latest?.volunteer).toBe(0);
    expect(latest?.notSplit?.guests).toBe(19);
    expect(latest?.services.other.guests ?? 0).toBe(0);
    expect(latest?.otherServiceNames).not.toContain("Weekend (not split by service)");
    expect(latest?.extraServices?.map((service) => service.name) ?? []).not.toContain("Weekend (not split by service)");
  });

  it("fails when a year tab total does not match the Data sheet", () => {
    const seeds = sundays("2026-01-04", 4).map((sunday) => ({ sunday, elem: 80, volunteer: 5 }));
    expect(() => parseMaster(masterBuffer(seeds, { tweak: { year: 2026, januaryTotal: 999 } }))).toThrow(ParseError);
    try {
      parseMaster(masterBuffer(seeds, { tweak: { year: 2026, januaryTotal: 999 } }));
    } catch (error) {
      expect(error).toBeInstanceOf(ParseError);
      expect((error as Error).message).toMatch(/2026 sheet’s Jan Total is 999/);
      expect((error as Error).message).toMatch(/not dropped/);
    }
  });

  it("fails when a new year has Data rows but no year tab", () => {
    const seeds = [
      { sunday: "2026-01-04", elem: 40 },
      { sunday: "2027-01-03", elem: 55 },
    ];
    expect(() => parseMaster(masterBuffer(seeds, { omitYears: [2027] }))).toThrow(/no sheet named 2027/);
  });

  it("fails when a year tab does not use the monthly layout", () => {
    const seeds = [{ sunday: "2027-01-03", elem: 55 }];
    expect(() => parseMaster(masterBuffer(seeds, { tweak: { year: 2027, dropHeader: true } }))).toThrow(/2027 sheet has no Monthly totals header/);
  });

  it("fails on an unknown category, a missing column, a non-numeric count, or a count with no date", () => {
    expect(() => parseMaster(masterBuffer([{ sunday: "2026-01-04", category: "Choir", elem: 9 }]))).toThrow(/category "Choir"/);
    expect(() =>
      parseMaster(masterBuffer([{ sunday: "2026-01-04", elem: 9 }], { header: DATA_HEADER.filter((column) => column !== "Count") })),
    ).toThrow(/missing column\(s\): Count/);
    expect(() => parseMaster(masterBuffer([{ sunday: "2026-01-04", countText: "n/a" }]))).toThrow(/not a number/);
    const rows = [DATA_HEADER, dataRow({ sunday: "2026-01-04" }, "Kids Elem", "Elementary", 12, "Y")];
    rows[1][1] = "";
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Summary"], ["Built Jan 01, 2027 from a test fixture."]]), "Summary");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Data");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(yearSheet(2026, [])), "2026");
    const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
    expect(() => parseMaster(buffer)).toThrow(/no Weekend Of \(Sun\) date/);
  });

  it("prints the same summary from the command and exits when the workbook is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "smk-cli-"));
    const output = join(dir, "attendance-data.json");
    execFileSync("npx", ["tsx", "scripts/import-master.mjs", workbookPath, output], { encoding: "utf8" });
    const stdout = execFileSync("npx", ["tsx", "scripts/import-master.mjs", workbookPath, output], { encoding: "utf8" });
    expect(stdout).toContain("Weekends added: 0");
    expect(stdout).toContain("Weekends changed: 0");
    expect(stdout).toContain("Latest weekend: Dec 5–6, 2026 · 673");
    expect(stdout).toContain("2026: 32,153 across 49 weekends");
    expect(stdout).toContain("unchanged");
    expect(() =>
      execFileSync("npx", ["tsx", "scripts/import-master.mjs", join(dir, "missing.xlsx")], {
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
      }),
    ).toThrow(/Workbook not found/);
  }, 20_000);
});
