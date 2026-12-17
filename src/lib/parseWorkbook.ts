import * as XLSX from "xlsx";
import { addDays, chooseSunday, datesFromFilename, isoFromUnknown, weekOfYear, weekday } from "./dates";
import { MILESTONES } from "./milestones";
import {
  THREES_SHIFT_SUNDAY,
  emptyMemo,
  emptySlice,
  type Anomaly,
  type Dataset,
  type ExtraService,
  type Memo,
  type ServiceKey,
  type Slice,
  type Weekend,
} from "./types";
import { compareServiceNames } from "./services";

const OFFICIAL = new Set(["Kids Elem", "Kids PreK", "Kids Nursery", "Volunteer", "Staff"]);

const MEMO_CATEGORIES = new Set([
  "Elevate Kids",
  "Elevate Volunteer",
  "Parents/Other Adults",
  "Midweek AWANA",
  "Special Event",
]);

const KNOWN_CATEGORIES = new Set([...OFFICIAL, ...MEMO_CATEGORIES]);

type SupplementalField = "elevateKids" | "elevateVolunteers" | "guests" | "awanaCounted" | "specialCounted";

/** Categories that follow In Grid: Y is in the weekend total, N stays a memo. */
function supplementalField(category: string): SupplementalField | null {
  if (category === "Elevate Kids") return "elevateKids";
  if (category === "Elevate Volunteer") return "elevateVolunteers";
  if (category === "Parents/Other Adults") return "guests";
  if (category === "Midweek AWANA") return "awanaCounted";
  if (category === "Special Event") return "specialCounted";
  return null;
}

/** Columns the Data table must have. Extra columns are fine; a missing one would drop or mis-file weekends. */
const REQUIRED_DATA_COLUMNS = [
  "Date",
  "Weekend Of (Sun)",
  "Year",
  "Month",
  "Service",
  "Section",
  "Room/Class",
  "Role",
  "Category",
  "In Grid",
  "Count",
  "Event",
  "Source File",
  "Notes/Context",
  "Fill method",
];

const MONTH_HEADERS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const OUTLIER_TAGS = new Set(["easter", "kids-blast", "winter-blast", "nursery-only"]);

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

export interface WeeklyParse {
  weekend: Weekend;
  warnings: string[];
}

export type WorkbookParse =
  | { kind: "master"; dataset: Dataset; warnings: string[] }
  | { kind: "weekly"; weekend: Weekend; warnings: string[] };

type Matrix = unknown[][];

function asText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return isoFromUnknown(value) ?? "";
  return String(value).replace(/\s+/g, " ").trim();
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function inGrid(value: unknown): boolean {
  const text = asText(value).toLowerCase();
  return text === "y" || text === "yes" || text === "true" || value === true || value === 1;
}

function serviceKey(name: string): ServiceKey {
  if (name === "Sat 5:00 PM") return "sat5";
  if (name === "Sun 9:00 AM") return "sun9";
  if (name === "Sun 10:45 AM") return "sun1045";
  return "other";
}

function isNumberedThreesRoom(room: string): boolean {
  return /(^|[^0-9])(111|113)([^0-9]|$)/.test(room);
}

function isThreesRoom(room: string): boolean {
  return isNumberedThreesRoom(room) || /3['’]s/i.test(room);
}

function addVolunteer(slice: Slice, section: string, role: string, count: number) {
  const sec = section.toLowerCase();
  if (sec.includes("nursery")) slice.volNursery += count;
  else if (sec.includes("preschool") || sec.includes("prek") || sec.includes("pre-k")) slice.volPrek += count;
  else if (sec.includes("elementary") || sec.includes("elem")) slice.volElem += count;
  else if (sec.includes("check")) slice.volCheckin += count;
  else slice.volOther += count;

  const roleText = role.toLowerCase();
  if (roleText.includes("student")) slice.volStudent += count;
  else if (roleText.includes("estimat")) {
    slice.volEstimated += count;
    slice.volAdult += count;
  } else slice.volAdult += count;
}

function optionalSum(slice: Slice): number {
  return (slice.guests ?? 0) + (slice.elevateKids ?? 0) + (slice.elevateVolunteers ?? 0) + (slice.awanaCounted ?? 0) + (slice.specialCounted ?? 0);
}

function sliceTotal(slice: Slice): number {
  return slice.elem + slice.prek + slice.nursery + slice.volunteer + slice.staff + optionalSum(slice);
}

interface Bucket {
  dates: Set<string>;
  events: Set<string>;
  notes: Set<string>;
  sources: Set<string>;
  fills: Set<string>;
  services: Record<ServiceKey, Slice>;
  otherNames: Set<string>;
  named: Map<string, Slice>;
  memo: Memo;
  yearFromSheet: number | null;
  monthFromSheet: number | null;
}

function freshBucket(): Bucket {
  return {
    dates: new Set(),
    events: new Set(),
    notes: new Set(),
    sources: new Set(),
    fills: new Set(),
    services: {
      sat5: emptySlice(),
      sun9: emptySlice(),
      sun1045: emptySlice(),
      other: emptySlice(),
    },
    otherNames: new Set(),
    named: new Map(),
    memo: emptyMemo(),
    yearFromSheet: null,
    monthFromSheet: null,
  };
}

function finalizeWeekend(sunday: string, bucket: Bucket): Weekend {
  const services = bucket.services;
  const elem = services.sat5.elem + services.sun9.elem + services.sun1045.elem + services.other.elem;
  const prek = services.sat5.prek + services.sun9.prek + services.sun1045.prek + services.other.prek;
  const nursery =
    services.sat5.nursery + services.sun9.nursery + services.sun1045.nursery + services.other.nursery;
  const volunteer =
    services.sat5.volunteer + services.sun9.volunteer + services.sun1045.volunteer + services.other.volunteer;
  const staff = services.sat5.staff + services.sun9.staff + services.sun1045.staff + services.other.staff;
  const guests =
    (services.sat5.guests ?? 0) + (services.sun9.guests ?? 0) + (services.sun1045.guests ?? 0) + (services.other.guests ?? 0);
  const elevateKids =
    (services.sat5.elevateKids ?? 0) +
    (services.sun9.elevateKids ?? 0) +
    (services.sun1045.elevateKids ?? 0) +
    (services.other.elevateKids ?? 0);
  const elevateVolunteers =
    (services.sat5.elevateVolunteers ?? 0) +
    (services.sun9.elevateVolunteers ?? 0) +
    (services.sun1045.elevateVolunteers ?? 0) +
    (services.other.elevateVolunteers ?? 0);
  const awanaCounted =
    (services.sat5.awanaCounted ?? 0) +
    (services.sun9.awanaCounted ?? 0) +
    (services.sun1045.awanaCounted ?? 0) +
    (services.other.awanaCounted ?? 0);
  const specialCounted =
    (services.sat5.specialCounted ?? 0) +
    (services.sun9.specialCounted ?? 0) +
    (services.sun1045.specialCounted ?? 0) +
    (services.other.specialCounted ?? 0);
  const threes = services.sat5.threes + services.sun9.threes + services.sun1045.threes + services.other.threes;
  const threesRooms =
    services.sat5.threesRooms + services.sun9.threesRooms + services.sun1045.threesRooms + services.other.threesRooms;
  const saturdayCandidate = [...bucket.dates].filter((iso) => iso !== sunday).sort();
  const dayBefore = addDays(sunday, -1);
  const saturday = saturdayCandidate.includes(dayBefore)
    ? dayBefore
    : (saturdayCandidate[0] ?? (weekday(sunday) === 0 ? null : null));

  const extraServices = extraServicesFrom(bucket);
  const weekend: Weekend = {
    sunday,
    saturday,
    year: Number(sunday.slice(0, 4)),
    month: Number(sunday.slice(5, 7)),
    weekOfYear: weekOfYear(sunday),
    total: elem + prek + nursery + volunteer + staff + guests + elevateKids + elevateVolunteers + awanaCounted + specialCounted,
    kids: elem + prek + nursery,
    elem,
    prek,
    nursery,
    volunteer,
    staff,
    ...(guests > 0 ? { guests } : {}),
    ...(elevateKids > 0 ? { elevateKids } : {}),
    ...(elevateVolunteers > 0 ? { elevateVolunteers } : {}),
    ...(awanaCounted > 0 ? { awanaCounted } : {}),
    ...(specialCounted > 0 ? { specialCounted } : {}),
    services,
    otherServiceNames: [...bucket.otherNames].sort(compareServiceNames),
    ...(extraServices.length ? { extraServices } : {}),
    memo: bucket.memo,
    events: [...bucket.events].filter(Boolean).sort(),
    notes: [...bucket.notes].filter(Boolean).slice(0, 8),
    sourceFiles: [...bucket.sources].filter(Boolean).sort(),
    fillMethods: [...bucket.fills].filter(Boolean).sort(),
    tags: [],
    outlier: false,
    counted: elem + prek + nursery + volunteer + staff + guests + elevateKids + elevateVolunteers + awanaCounted + specialCounted > 0,
    threes,
    threesRooms,
  };
  applyTags(weekend);
  if (!weekend.counted && weekend.memo.christmasEve > 0) weekend.tags.push("christmas-eve-kept-out");
  return weekend;
}

function applyTags(weekend: Weekend) {
  const tags = new Set<string>();
  for (const event of weekend.events) {
    const text = event.toLowerCase();
    if (text.includes("easter")) tags.add("easter");
    if (text.includes("palm")) tags.add("palm-sunday");
    if (text.includes("kids fest")) tags.add("kids-fest");
    if (text.includes("partial")) tags.add("partial");
    if (text.includes("christmas")) tags.add("christmas");
  }
  if (weekend.sunday === "2022-12-04") tags.add("winter-blast");
  if (weekend.sunday === "2023-04-16" || weekend.sunday === "2023-05-07") tags.add("kids-blast");
  if (weekend.elem === 0 && weekend.prek === 0 && weekend.nursery > 0) tags.add("nursery-only");
  if (weekend.fillMethods.some((fill) => /estimat/i.test(fill))) tags.add("mp-estimate");
  if (weekend.fillMethods.some((fill) => /mp count/i.test(fill))) tags.add("mp-kids");
  if (weekend.sunday >= THREES_SHIFT_SUNDAY && weekend.threes > 0) tags.add("threes-in-nursery");
  weekend.tags = [...tags];
  weekend.outlier = weekend.tags.some((tag) => OUTLIER_TAGS.has(tag));
}

function sheetMatrix(sheet: XLSX.WorkSheet): Matrix {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null }) as Matrix;
}

function yearFromSheetName(name: string): number | null {
  const match = name.trim().match(/^(20\d{2})$/);
  return match ? Number(match[1]) : null;
}

function sheetNumber(value: unknown, context: string): number {
  if (value == null || value === "") return 0;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim().replace(/,/g, "");
    if (trimmed === "") return 0;
    if (Number.isFinite(Number(trimmed))) return Number(trimmed);
  }
  throw new ParseError(`${context} is "${asText(value)}", not a number. The year-tab layout was not recognized, so weekends on that sheet cannot be checked.`);
}

function isMemoLabel(label: string): boolean {
  return (
    /^elevate kids\b/i.test(label) ||
    /^elevate volunteer\b/i.test(label) ||
    /^parents\/other adults\b/i.test(label) ||
    /^guests\/parents\b/i.test(label) ||
    /^special event\b/i.test(label) ||
    /^midweek awana\b/i.test(label) ||
    /^christmas eve\b/i.test(label)
  );
}

function rowIsInTotal(label: string): boolean {
  return /counted in the total/i.test(label);
}

interface YearGrid {
  elem: number[];
  prek: number[];
  nursery: number[];
  volunteer: number[];
  staff: number[];
  guests: number[];
  total: number[];
  weekends: number[];
  elevateKids: number[];
  elevateVolunteers: number[];
  parents: number[];
  awana: number[];
  special: number[];
  christmas: number[];
  yearTotals: Record<string, number>;
  /** Whether that year-tab row is inside the official total. Plain older labels stay memo. */
  inTotal: {
    elevateKids: boolean;
    elevateVolunteers: boolean;
    parents: boolean;
    awana: boolean;
    special: boolean;
  };
}

function emptyMonths(): number[] {
  return Array.from({ length: 12 }, () => 0);
}

function emptyYearGrid(): YearGrid {
  return {
    elem: emptyMonths(),
    prek: emptyMonths(),
    nursery: emptyMonths(),
    volunteer: emptyMonths(),
    staff: emptyMonths(),
    guests: emptyMonths(),
    total: emptyMonths(),
    weekends: emptyMonths(),
    elevateKids: emptyMonths(),
    elevateVolunteers: emptyMonths(),
    parents: emptyMonths(),
    awana: emptyMonths(),
    special: emptyMonths(),
    christmas: emptyMonths(),
    yearTotals: {},
    inTotal: {
      elevateKids: false,
      elevateVolunteers: false,
      parents: false,
      awana: false,
      special: false,
    },
  };
}

function readMonthRow(row: unknown[], label: string, year: number): { months: number[]; yearTotal: number } {
  const months = MONTH_HEADERS.map((_, index) => sheetNumber(row[index + 1], `The ${year} sheet ${label} column ${MONTH_HEADERS[index]}`));
  const yearTotal = sheetNumber(row[13], `The ${year} sheet ${label} Year Total`);
  return { months, yearTotal };
}

function sheetForYear(workbook: XLSX.WorkBook, year: number): XLSX.WorkSheet | undefined {
  const name = workbook.SheetNames.find((sheetName) => yearFromSheetName(sheetName) === year);
  return name ? workbook.Sheets[name] : undefined;
}

function readYearGrid(workbook: XLSX.WorkBook, year: number): YearGrid {
  const sheet = sheetForYear(workbook, year);
  if (!sheet) {
    throw new ParseError(`The ${year} sheet is missing.`);
  }
  const rows = sheetMatrix(sheet);
  const headerIndex = rows.findIndex((row) => {
    if (asText(row?.[0]).toLowerCase() !== "monthly totals") return false;
    return MONTH_HEADERS.every((month, index) => asText(row?.[index + 1]).toLowerCase() === month.toLowerCase());
  });
  if (headerIndex < 0) {
    throw new ParseError(
      `The ${year} sheet has no Monthly totals header (Jan–Dec). Expected the same layout as the other year tabs. Refusing to import so weekends are not dropped.`,
    );
  }
  const header = rows[headerIndex] ?? [];
  if (!/year total/i.test(asText(header[13]))) {
    throw new ParseError(
      `The ${year} sheet’s Monthly totals header is missing the Year Total column. The year-tab layout was not recognized.`,
    );
  }

  const grid = emptyYearGrid();
  const official = new Map<string, "elem" | "prek" | "nursery" | "volunteer" | "staff" | "total" | "weekends">([
    ["Kids Elem", "elem"],
    ["Kids PreK", "prek"],
    ["Kids Nursery", "nursery"],
    ["Volunteer", "volunteer"],
    ["Staff", "staff"],
    ["Total", "total"],
    ["Weekends counted", "weekends"],
  ]);
  const seen = new Set<string>();
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const label = asText(rows[index]?.[0]);
    if (!label) break;
    const key = official.get(label);
    if (!key) {
      throw new ParseError(
        `The ${year} sheet has an unexpected row "${label}" in the monthly totals block. Expected Kids Elem, Kids PreK, Kids Nursery, Volunteer, Staff, Total, and Weekends counted.`,
      );
    }
    const parsed = readMonthRow(rows[index] ?? [], label, year);
    grid[key] = parsed.months;
    grid.yearTotals[label] = parsed.yearTotal;
    seen.add(label);
  }
  for (const label of official.keys()) {
    if (!seen.has(label)) {
      throw new ParseError(
        `The ${year} sheet is missing the "${label}" row under Monthly totals. The year-tab layout was not recognized, so weekends on that sheet cannot be checked.`,
      );
    }
  }

  const memoIndex = rows.findIndex((row, index) => {
    if (index <= headerIndex) return false;
    const label = asText(row?.[0]);
    return /kept out of the total/i.test(label) || /^counted in the total/i.test(label);
  });
  if (memoIndex < 0) {
    throw new ParseError(
      `The ${year} sheet is missing the block under the monthly totals that lists Elevate, guests, AWANA, and Christmas Eve. Those rows could not be checked.`,
    );
  }
  const memoHeader = rows[memoIndex] ?? [];
  if (!MONTH_HEADERS.every((month, index) => asText(memoHeader[index + 1]).toLowerCase() === month.toLowerCase())) {
    throw new ParseError(`The ${year} sheet’s memo header is not Jan–Dec. The year-tab layout was not recognized.`);
  }
  const memoSeen = new Set<string>();
  for (let index = memoIndex + 1; index < rows.length; index += 1) {
    const label = asText(rows[index]?.[0]);
    if (!label) break;
    if (!isMemoLabel(label)) {
      if (label.length > 40) break;
      throw new ParseError(
        `The ${year} sheet has an unexpected memo row "${label}". Expected Elevate Kids, Elevate Volunteer, Parents/Other Adults or Guests/Parents, Midweek AWANA, Special Event, and Christmas Eve services.`,
      );
    }
    const parsed = readMonthRow(rows[index] ?? [], label, year);
    const inTotal = rowIsInTotal(label);
    const target = /^midweek awana\b/i.test(label)
      ? "awana"
      : /^christmas eve\b/i.test(label)
        ? "christmas"
        : /^elevate kids\b/i.test(label)
          ? "elevateKids"
          : /^elevate volunteer\b/i.test(label)
            ? "elevateVolunteers"
            : /^guests\/parents\b/i.test(label) || (inTotal && /^parents\/other adults\b/i.test(label))
              ? "guests"
              : /^parents\/other adults\b/i.test(label)
                ? "parents"
                : "special";
    grid[target] = parsed.months;
    grid.yearTotals[label] = parsed.yearTotal;
    const shortKey =
      target === "guests"
        ? "guests"
        : target === "elevateKids"
          ? "Elevate Kids"
          : target === "elevateVolunteers"
            ? "Elevate Volunteer"
            : target === "awana"
              ? "Midweek AWANA (all roles)"
              : target === "special"
                ? "Special Event"
                : target === "christmas"
                  ? "Christmas Eve services"
                  : "Parents/Other Adults";
    grid.yearTotals[shortKey] = parsed.yearTotal;
    if (target === "elevateKids" || target === "elevateVolunteers" || target === "awana" || target === "special" || target === "parents") {
      grid.inTotal[target] = inTotal;
    }
    if (target === "guests") grid.inTotal.parents = true;
    memoSeen.add(target);
  }
  for (const target of ["elevateKids", "elevateVolunteers", "awana", "special", "christmas"] as const) {
    if (!memoSeen.has(target)) {
      throw new ParseError(
        `The ${year} sheet is missing a memo row (${target}). The year-tab layout was not recognized, so those counts cannot be checked.`,
      );
    }
  }
  if (!memoSeen.has("parents") && !memoSeen.has("guests")) {
    throw new ParseError(
      `The ${year} sheet is missing the Parents/Other Adults or Guests/Parents row, so those counts cannot be checked.`,
    );
  }
  return grid;
}

function tallyYear(weekends: Weekend[], year: number, inTotal: YearGrid["inTotal"]): YearGrid {
  const grid = emptyYearGrid();
  for (const weekend of weekends) {
    if (weekend.year !== year) continue;
    const month = weekend.month - 1;
    if (month < 0 || month > 11) {
      throw new ParseError(`Weekend ${weekend.sunday} has a month outside 1–12.`);
    }
    grid.elevateKids[month] += inTotal.elevateKids ? (weekend.elevateKids ?? 0) : weekend.memo.elevateKids;
    grid.elevateVolunteers[month] += inTotal.elevateVolunteers ? (weekend.elevateVolunteers ?? 0) : weekend.memo.elevateVolunteers;
    grid.parents[month] += inTotal.parents ? 0 : weekend.memo.parentsOtherAdults;
    grid.awana[month] += inTotal.awana ? (weekend.awanaCounted ?? 0) : weekend.memo.awana;
    grid.special[month] += inTotal.special ? (weekend.specialCounted ?? 0) : weekend.memo.specialEvent;
    grid.christmas[month] += weekend.memo.christmasEve;
    if (!weekend.counted) continue;
    grid.elem[month] += weekend.elem;
    grid.prek[month] += weekend.prek;
    grid.nursery[month] += weekend.nursery;
    grid.volunteer[month] += weekend.volunteer;
    grid.staff[month] += weekend.staff;
    grid.guests[month] += weekend.guests ?? 0;
    grid.total[month] += weekend.total;
    grid.weekends[month] += 1;
  }
  return grid;
}

function sumMonths(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function reconcileYearTabs(workbook: XLSX.WorkBook, weekends: Weekend[]) {
  const sheetYears = workbook.SheetNames.map((name) => yearFromSheetName(name)).filter((year): year is number => year != null);
  if (sheetYears.length === 0) {
    throw new ParseError(
      "This workbook has Data and Summary sheets but no year tabs (sheets named 2021, 2022, and so on). The master layout was not recognized, so weekends cannot be checked against the monthly totals.",
    );
  }

  const dataYears = new Set(weekends.map((weekend) => weekend.year));
  for (const year of [...dataYears].sort()) {
    if (!sheetYears.includes(year)) {
      const counted = weekends.filter((weekend) => weekend.year === year && weekend.counted).length;
      throw new ParseError(
        `Data includes ${counted} counted weekend${counted === 1 ? "" : "s"} in ${year}, but there is no sheet named ${year}. Add a ${year} tab with the same monthly layout as the other year tabs before importing, so a weekend cannot be dropped.`,
      );
    }
  }

  const comparable: { label: string; sheetKey: string; field: keyof YearGrid }[] = [
    { label: "Kids Elem", sheetKey: "Kids Elem", field: "elem" },
    { label: "Kids PreK", sheetKey: "Kids PreK", field: "prek" },
    { label: "Kids Nursery", sheetKey: "Kids Nursery", field: "nursery" },
    { label: "Volunteer", sheetKey: "Volunteer", field: "volunteer" },
    { label: "Staff", sheetKey: "Staff", field: "staff" },
    { label: "Guests", sheetKey: "guests", field: "guests" },
    { label: "Total", sheetKey: "Total", field: "total" },
    { label: "Weekends counted", sheetKey: "Weekends counted", field: "weekends" },
    { label: "Elevate Kids", sheetKey: "Elevate Kids", field: "elevateKids" },
    { label: "Elevate Volunteer", sheetKey: "Elevate Volunteer", field: "elevateVolunteers" },
    { label: "Parents/Other Adults", sheetKey: "Parents/Other Adults", field: "parents" },
    { label: "Midweek AWANA", sheetKey: "Midweek AWANA (all roles)", field: "awana" },
    { label: "Special Event", sheetKey: "Special Event", field: "special" },
    { label: "Christmas Eve services", sheetKey: "Christmas Eve services", field: "christmas" },
  ];

  for (const year of sheetYears.sort()) {
    const sheet = readYearGrid(workbook, year);
    const data = tallyYear(weekends, year, sheet.inTotal);
    for (const row of comparable) {
      const fromSheet = sheet[row.field];
      const fromData = data[row.field];
      if (!Array.isArray(fromSheet) || !Array.isArray(fromData)) continue;
      for (let month = 0; month < 12; month += 1) {
        if (fromSheet[month] !== fromData[month]) {
          throw new ParseError(
            `The ${year} sheet’s ${MONTH_HEADERS[month]} ${row.label} is ${fromSheet[month].toLocaleString("en-US")}, but the Data sheet sums to ${fromData[month].toLocaleString("en-US")}. Refusing to import so a weekend is not dropped. Add the weekend to the Data table, recalculate the year tab in Excel, and save.`,
          );
        }
      }
      const sheetYearTotal = sheet.yearTotals[row.sheetKey];
      const dataYearTotal = sumMonths(fromData);
      if (sheetYearTotal != null && sheetYearTotal !== dataYearTotal) {
        throw new ParseError(
          `The ${year} sheet’s Year Total for ${row.label} is ${sheetYearTotal.toLocaleString("en-US")}, but the Data sheet sums to ${dataYearTotal.toLocaleString("en-US")}. Refusing to import so a weekend is not dropped. Recalculate the year tab in Excel and save.`,
        );
      }
    }
  }
}

function parseMaster(workbook: XLSX.WorkBook, fileName: string): Dataset {
  const dataSheet = workbook.Sheets.Data;
  const summarySheet = workbook.Sheets.Summary;
  const anomalySheet = workbook.Sheets.Anomalies;
  if (!dataSheet || !summarySheet) {
    throw new ParseError("This workbook is missing the Data or Summary sheet, so it is not the SMK master.");
  }

  const headerRow = (sheetMatrix(dataSheet)[0] ?? []).map((cell) => asText(cell));
  const missingColumns = REQUIRED_DATA_COLUMNS.filter((column) => !headerRow.includes(column));
  if (missingColumns.length > 0) {
    throw new ParseError(
      `The Data sheet is missing column(s): ${missingColumns.join(", ")}. Expected the SMK master table (Weekend Of (Sun), Category, Count, In Grid, and the other room columns). Refusing to import so weekends are not dropped.`,
    );
  }

  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(dataSheet, {
    defval: null,
    raw: true,
  });
  const buckets = new Map<string, Bucket>();

  records.forEach((row, index) => {
    const sheetRow = index + 2;
    const rawCount = row.Count;
    const count = asNumber(rawCount);
    if (count == null) {
      if (rawCount != null && asText(rawCount) !== "") {
        throw new ParseError(
          `Data row ${sheetRow} has a count of "${asText(rawCount)}" that is not a number. Blank cells are allowed; other values are not.`,
        );
      }
      return;
    }
    const sunday = isoFromUnknown(row["Weekend Of (Sun)"]);
    if (!sunday) {
      throw new ParseError(
        `Data row ${sheetRow} has a count of ${count} but no Weekend Of (Sun) date, so that weekend would be dropped.`,
      );
    }
    const category = asText(row.Category);
    if (!KNOWN_CATEGORIES.has(category)) {
      throw new ParseError(
        `Data row ${sheetRow} (${sunday}) has category "${category || "(blank)"}", which is not an official row (Kids Elem, Kids PreK, Kids Nursery, Volunteer, Staff) or a memo row (Elevate, Parents/Other Adults, Midweek AWANA, Special Event). Refusing to drop ${count} from that weekend.`,
      );
    }
    let bucket = buckets.get(sunday);
    if (!bucket) {
      bucket = freshBucket();
      buckets.set(sunday, bucket);
    }
    const rawDate = isoFromUnknown(row.Date);
    if (rawDate) bucket.dates.add(rawDate);
    bucket.dates.add(sunday);

    const year = asNumber(row.Year);
    const month = asNumber(row.Month);
    if (year != null) bucket.yearFromSheet = year;
    if (month != null) bucket.monthFromSheet = month;

    const event = asText(row.Event);
    if (event) bucket.events.add(event);
    const note = asText(row["Notes/Context"]);
    if (note) bucket.notes.add(note.length > 220 ? `${note.slice(0, 217)}…` : note);
    const source = asText(row["Source File"]);
    if (source) bucket.sources.add(source);
    const fill = asText(row["Fill method"]);
    if (fill) bucket.fills.add(fill);

    const section = asText(row.Section);
    const role = asText(row.Role);
    const room = asText(row["Room/Class"]);
    const serviceName = asText(row.Service);
    const counted = inGrid(row["In Grid"]);

    const supplemental = supplementalField(category);
    if (supplemental) {
      if (!counted) {
        if (supplemental === "elevateKids") bucket.memo.elevateKids += count;
        else if (supplemental === "elevateVolunteers") bucket.memo.elevateVolunteers += count;
        else if (supplemental === "guests") bucket.memo.parentsOtherAdults += count;
        else if (supplemental === "awanaCounted") bucket.memo.awana += count;
        else bucket.memo.specialEvent += count;
        return;
      }
      const key = serviceKey(serviceName);
      const targets = [bucket.services[key]];
      if (key === "other" && serviceName) {
        bucket.otherNames.add(serviceName);
        targets.push(namedSlice(bucket, serviceName));
      }
      for (const slice of targets) slice[supplemental] = (slice[supplemental] ?? 0) + count;
      return;
    }
    if (!counted && OFFICIAL.has(category)) {
      bucket.memo.christmasEve += count;
      return;
    }
    if (!OFFICIAL.has(category)) {
      throw new ParseError(
        `Data row ${sheetRow} (${sunday}) has category "${category}" with In Grid = Y, and that category is not mapped into a total. Refusing to drop ${count}.`,
      );
    }

    const key = serviceKey(serviceName);
    const targets = [bucket.services[key]];
    if (key === "other" && serviceName) {
      bucket.otherNames.add(serviceName);
      targets.push(namedSlice(bucket, serviceName));
    }
    for (const slice of targets) {
      if (category === "Kids Elem") slice.elem += count;
      else if (category === "Kids PreK") slice.prek += count;
      else if (category === "Kids Nursery") slice.nursery += count;
      else if (category === "Volunteer") {
        slice.volunteer += count;
        addVolunteer(slice, section, role, count);
      } else if (category === "Staff") slice.staff += count;

      if (category.startsWith("Kids") && isThreesRoom(room)) {
        slice.threes += count;
        if (isNumberedThreesRoom(room)) slice.threesRooms += count;
      }
    }
  });

  const weekends = [...buckets.entries()]
    .map(([sunday, bucket]) => finalizeWeekend(sunday, bucket))
    .sort((a, b) => (a.sunday < b.sunday ? -1 : 1));

  reconcileYearTabs(workbook, weekends);

  if (weekends.length < 50) {
    throw new ParseError(`The Data sheet only produced ${weekends.length} weekends. The master should hold every counted weekend from 2021 onward.`);
  }

  const summaryRows = sheetMatrix(summarySheet);
  const builtLine = summaryRows.map((row) => asText(row?.[0])).find((text) => /Built\s+[A-Za-z]+\s+\d{1,2},\s+\d{4}/.test(text)) ?? "";
  const builtMatch = builtLine.match(/Built\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/);
  if (!builtMatch) {
    throw new ParseError(
      'The Summary sheet does not say when the workbook was built. Expected a line like "Built Dec 09, 2026".',
    );
  }

  return {
    schemaVersion: 1,
    importedAt: new Date().toISOString(),
    sourceLabel: fileName || "SMK Attendance Master",
    workbookBuilt: builtMatch[1],
    dataRows: records.length,
    notes: readNotes(workbook),
    milestones: MILESTONES,
    anomalies: anomalySheet ? readAnomalies(anomalySheet) : [],
    weekends,
  };
}

function readNotes(workbook: XLSX.WorkBook): string[] {
  const sheet = workbook.Sheets.Notes;
  if (!sheet) return [];
  const rows = sheetMatrix(sheet);
  const notes: string[] = [];
  for (const row of rows) {
    const text = asText(row?.[0]);
    if (!text) continue;
    if (/AAMk|message id/i.test(text)) continue;
    notes.push(text);
  }
  return notes;
}

function readAnomalies(sheet: XLSX.WorkSheet): Anomaly[] {
  const rows = sheetMatrix(sheet);
  const headerIndex = rows.findIndex(
    (row) => asText(row?.[0]) === "#" && asText(row?.[9]).toLowerCase() === "category",
  );
  if (headerIndex < 0) {
    throw new ParseError("The Anomalies sheet is missing its header row (#, Severity, Type, Category, Status).");
  }
  const anomalies: Anomaly[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const id = asNumber(row[0]);
    if (id == null) continue;
    const periodValue = row[3];
    const iso = isoFromUnknown(periodValue);
    anomalies.push({
      id,
      severity: asText(row[1]),
      type: asText(row[2]),
      date: iso,
      period: iso ?? asText(periodValue),
      detail: asText(row[4]),
      value: asNumber(row[5]),
      comparedTo: asNumber(row[6]),
      pctDiff: asNumber(row[7]),
      sourceFile: asText(row[8]),
      category: asText(row[9]),
      why: asText(row[10]),
      evidence: asText(row[11]),
      recommendedFix: asText(row[12]),
      status: asText(row[13]),
      changeMade: asText(row[14]),
    });
  }
  return anomalies;
}

type SectionName =
  | "nursery"
  | "prek"
  | "elem"
  | "checkin"
  | "staff"
  | "elevate"
  | "parents"
  | "awana"
  | "special";

function matchSection(label: string): SectionName | null {
  const text = label.trim().toLowerCase().replace(/[:]+$/, "").trim();
  if (!text || text.length > 48) return null;
  if (/^(kids\s+)?nursery\b/.test(text)) return "nursery";
  if (/^(kids\s+)?(preschool|prek|pre-k)\b/.test(text)) return "prek";
  if (/^(kids\s+)?elementary\b/.test(text)) return "elem";
  if (/^check[-\s]?in\b/.test(text)) return "checkin";
  if (/^(smk\s+)?staff\b/.test(text)) return "staff";
  if (/^elevate\b/.test(text)) return "elevate";
  if (/^parents?\b/.test(text)) return "parents";
  if (/^(midweek\s+)?awana\b/.test(text)) return "awana";
  if (/^special event\b/.test(text)) return "special";
  return null;
}

type RoleName = "child" | "student" | "adult" | "staff";

function matchRole(value: unknown): RoleName | null {
  const text = asText(value).toLowerCase();
  if (!text || text.length > 40) return null;
  if (/gravity|student/.test(text)) return "student";
  if (/adult/.test(text)) return "adult";
  if (/^staff\b|smk staff/.test(text)) return "staff";
  if (/child|kid/.test(text)) return "child";
  return null;
}

interface ServiceColumn {
  key: ServiceKey;
  name: string;
  start: number;
  end: number;
  roles: Map<number, RoleName>;
}

function parseWeekly(workbook: XLSX.WorkBook, fileName: string): WeeklyParse {
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new ParseError("The workbook has no sheets.");
  const matrix = sheetMatrix(workbook.Sheets[sheetName]);
  if (matrix.length < 5) {
    throw new ParseError("This sheet is too short to be an SMK weekend attendance file.");
  }

  let headerRow = -1;
  const found: { key: ServiceKey; name: string; col: number }[] = [];
  for (let rowIndex = 0; rowIndex < Math.min(matrix.length, 30); rowIndex += 1) {
    const row = matrix[rowIndex] ?? [];
    const hits: { key: ServiceKey; name: string; col: number }[] = [];
    for (let col = 0; col < row.length; col += 1) {
      const text = asText(row[col]);
      if (!text || text.length > 42 || !/\d{1,2}:\d{2}/.test(text)) continue;
      let key: ServiceKey = "other";
      if (/10:45/.test(text)) key = "sun1045";
      else if (/9:00/.test(text) && !/10:45/.test(text)) key = "sun9";
      else if (/5:00/.test(text)) key = "sat5";
      hits.push({ key, name: text, col });
    }
    if (hits.length >= 2) {
      headerRow = rowIndex;
      found.push(...hits);
      break;
    }
  }
  if (headerRow < 0) {
    throw new ParseError(
      "Could not find Saturday 5:00, Sunday 9:00, and Sunday 10:45 headers. Upload the SMK master workbook, or a weekend sheet that uses those service headers.",
    );
  }

  found.sort((a, b) => a.col - b.col);
  const columns: ServiceColumn[] = found.map((hit, index) => ({
    key: hit.key,
    name: hit.name,
    start: hit.col,
    end: (found[index + 1]?.col ?? (matrix[headerRow]?.length ?? hit.col + 4)) - 1,
    roles: new Map<number, RoleName>(),
  }));

  for (let rowIndex = headerRow + 1; rowIndex < Math.min(matrix.length, headerRow + 5); rowIndex += 1) {
    const row = matrix[rowIndex] ?? [];
    let roleHits = 0;
    for (const column of columns) {
      for (let col = column.start; col <= column.end; col += 1) {
        const role = matchRole(row[col]);
        if (role) {
          column.roles.set(col, role);
          roleHits += 1;
        }
      }
    }
    if (roleHits >= 3) break;
  }

  for (const column of columns) {
    if (column.roles.size > 0) continue;
    const defaults: RoleName[] = ["child", "student", "adult"];
    defaults.forEach((role, offset) => {
      const col = column.start + offset;
      if (col <= column.end) column.roles.set(col, role);
    });
  }

  const bucket = freshBucket();
  const warnings: string[] = [];
  let section: SectionName | null = null;
  let fileTotal: number | null = null;
  let usedRows = 0;
  const firstCol = Math.min(...columns.map((column) => column.start));

  for (let rowIndex = headerRow + 1; rowIndex < matrix.length; rowIndex += 1) {
    const row = matrix[rowIndex] ?? [];
    const label = rowLabel(row, firstCol);
    if (!label && !row.some((cell) => typeof cell === "number")) continue;
    const sectionName = label ? matchSection(label) : null;
    const totalRow = /total|subtotal|grand/i.test(label);
    const numeric = row.some((cell, index) => index >= firstCol && typeof cell === "number");
    const staffDistribution =
      section === "staff" &&
      numeric &&
      !totalRow &&
      sectionName != null &&
      (sectionName === "nursery" || sectionName === "prek" || sectionName === "elem" || sectionName === "checkin");

    if (!staffDistribution && totalRow && /weekend total/i.test(label)) {
      fileTotal = rightmostNumber(row);
      continue;
    }
    if (!staffDistribution && sectionName && !numeric) {
      section = sectionName;
      continue;
    }
    if (!staffDistribution && sectionName && totalRow) {
      section = sectionName;
      continue;
    }
    // Nursery / Preschool / Elementary lines that already have room rows above them
    // are subtotals. Check-in, Elevate, Staff, and Parents are often a single count row.
    if (
      !staffDistribution &&
      sectionName &&
      numeric &&
      isBareSection(label) &&
      (sectionName === "nursery" || sectionName === "prek" || sectionName === "elem")
    ) {
      section = sectionName;
      continue;
    }
    if (!numeric) continue;
    const active = staffDistribution ? "staff" : (sectionName ?? section);
    if (!active) continue;

    for (const column of columns) {
      for (let col = column.start; col <= column.end; col += 1) {
        const count = asNumber(row[col]);
        if (count == null || count === 0) continue;
        addWeeklyCount(bucket, column, col, active, label, count);
        usedRows += 1;
      }
    }
    if (columnHasOtherName(columns)) {
      for (const column of columns) {
        if (column.key === "other") bucket.otherNames.add(column.name);
      }
    }
  }

  if (usedRows === 0) {
    throw new ParseError("Service headers were found, but no room counts were readable under them.");
  }

  const dateCandidates = datesFromFilename(fileName);
  for (let rowIndex = 0; rowIndex < Math.min(matrix.length, 8); rowIndex += 1) {
    for (const cell of matrix[rowIndex] ?? []) {
      const iso = isoFromUnknown(cell);
      if (iso && iso >= "2018-01-01" && iso <= "2040-12-31") dateCandidates.push(iso);
    }
  }
  const sunday = chooseSunday(dateCandidates);
  if (!sunday) {
    throw new ParseError(
      "The weekend date was not in the file name or the top of the sheet. Rename the file like “SMK Weekend Attendance 12.5.26 and 12.6.26.xlsx”, or put the Saturday and Sunday dates in the header.",
    );
  }

  bucket.sources.add(fileName);
  for (const iso of dateCandidates) bucket.dates.add(iso);
  bucket.dates.add(sunday);
  const weekend = finalizeWeekend(sunday, bucket);
  if (weekend.total <= 0) {
    throw new ParseError("The room rows did not add up to an official weekend total.");
  }
  const withMemo =
    weekend.total +
    weekend.memo.elevateKids +
    weekend.memo.elevateVolunteers +
    weekend.memo.parentsOtherAdults +
    weekend.memo.awana +
    weekend.memo.specialEvent;
  if (fileTotal != null && fileTotal !== weekend.total && fileTotal !== withMemo) {
    warnings.push(
      `The sheet's Weekend Totals cell is ${fileTotal.toLocaleString("en-US")}, while the room rows sum to ${weekend.total.toLocaleString("en-US")} official (${withMemo.toLocaleString("en-US")} with memo rows). Room rows are the master workbook's source of truth, so the room sum is what will be saved.`,
    );
  }
  if (!columns.some((column) => column.key === "sat5") || !columns.some((column) => column.key === "sun9")) {
    warnings.push("One of the three regular services was not found. Check the preview before applying.");
  }
  return { weekend, warnings };
}

function isBareSection(label: string): boolean {
  const text = label.trim().toLowerCase().replace(/[:]+$/, "");
  return /^(kids\s+)?(nursery|preschool|prek|pre-k|elementary|check[-\s]?in|staff|elevate|parents?|awana|special event)$/.test(
    text,
  );
}

function rowLabel(row: unknown[], firstServiceCol: number): string {
  for (let col = 0; col < firstServiceCol; col += 1) {
    if (typeof row[col] === "string" && row[col]) return asText(row[col]);
  }
  return "";
}

function rightmostNumber(row: unknown[]): number | null {
  for (let index = row.length - 1; index >= 0; index -= 1) {
    const value = asNumber(row[index]);
    if (value != null) return value;
  }
  return null;
}

function columnHasOtherName(columns: ServiceColumn[]): boolean {
  return columns.some((column) => column.key === "other");
}

function addWeeklyCount(
  bucket: Bucket,
  column: ServiceColumn,
  col: number,
  section: SectionName,
  label: string,
  count: number,
) {
  const role = column.roles.get(col) ?? "child";
  const slices = [bucket.services[column.key]];
  if (column.key === "other" && column.name) {
    bucket.otherNames.add(column.name);
    slices.push(namedSlice(bucket, column.name));
  }

  if (section === "staff") {
    for (const slice of slices) slice.staff += count;
    return;
  }
  if (section === "checkin") {
    for (const slice of slices) {
      slice.volunteer += count;
      if (role === "student") slice.volStudent += count;
      else slice.volAdult += count;
      slice.volCheckin += count;
    }
    return;
  }
  if (section === "elevate") {
    if (role === "child") bucket.memo.elevateKids += count;
    else bucket.memo.elevateVolunteers += count;
    return;
  }
  if (section === "parents") {
    bucket.memo.parentsOtherAdults += count;
    return;
  }
  if (section === "awana") {
    bucket.memo.awana += count;
    return;
  }
  if (section === "special") {
    bucket.memo.specialEvent += count;
    return;
  }

  if (role === "staff") {
    for (const slice of slices) slice.staff += count;
    return;
  }
  if (role === "student" || role === "adult") {
    const sectionLabel = section === "nursery" ? "Nursery" : section === "prek" ? "Preschool" : "Elementary";
    for (const slice of slices) {
      slice.volunteer += count;
      addVolunteer(slice, sectionLabel, role === "student" ? "Student Volunteer" : "Adult Volunteer", count);
    }
    return;
  }

  for (const slice of slices) {
    if (section === "nursery") slice.nursery += count;
    else if (section === "prek") slice.prek += count;
    else slice.elem += count;
    if (isThreesRoom(label)) {
      slice.threes += count;
      if (isNumberedThreesRoom(label)) slice.threesRooms += count;
    }
  }
}

function namedSlice(bucket: Bucket, name: string): Slice {
  const existing = bucket.named.get(name);
  if (existing) return existing;
  const slice = emptySlice();
  bucket.named.set(name, slice);
  return slice;
}

function extraServicesFrom(bucket: Bucket): ExtraService[] {
  const rows: ExtraService[] = [];
  for (const [name, slice] of bucket.named) {
    const total = sliceTotal(slice);
    if (total <= 0) continue;
    rows.push({
      name,
      elem: slice.elem,
      prek: slice.prek,
      nursery: slice.nursery,
      volunteer: slice.volunteer,
      staff: slice.staff,
      ...(slice.guests ? { guests: slice.guests } : {}),
      ...(slice.elevateKids ? { elevateKids: slice.elevateKids } : {}),
      ...(slice.elevateVolunteers ? { elevateVolunteers: slice.elevateVolunteers } : {}),
      ...(slice.awanaCounted ? { awanaCounted: slice.awanaCounted } : {}),
      ...(slice.specialCounted ? { specialCounted: slice.specialCounted } : {}),
    });
  }
  return rows.sort((a, b) => compareServiceNames(a.name, b.name));
}

export function parseWorkbookBytes(data: ArrayBuffer | Uint8Array, fileName: string): WorkbookParse {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const workbook = XLSX.read(bytes, { type: "array", cellDates: true });
  const names = workbook.SheetNames;
  if (names.includes("Data") && names.includes("Summary")) {
    const dataset = parseMaster(workbook, fileName);
    const warnings: string[] = [];
    if (dataset.anomalies.length === 0) warnings.push("No anomalies were found on this master.");
    return { kind: "master", dataset, warnings };
  }
  const weekly = parseWeekly(workbook, fileName);
  return { kind: "weekly", weekend: weekly.weekend, warnings: weekly.warnings };
}

export function isDataset(value: unknown): value is Dataset {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<Dataset>;
  return record.schemaVersion === 1 && Array.isArray(record.weekends) && record.weekends.length > 0;
}

export function parseDatasetJson(text: string): Dataset {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ParseError("That file is not valid JSON.");
  }
  if (!isDataset(value)) {
    throw new ParseError("This JSON is not an SMK attendance dataset exported from this dashboard.");
  }
  return value;
}

export function sliceTotalOf(slice: Slice): number {
  return sliceTotal(slice);
}
