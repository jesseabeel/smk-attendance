import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseWorkbookBytes } from "../src/lib/parseWorkbook";
import { applesToApples } from "../src/lib/metrics";
import type { Dataset, Weekend } from "../src/lib/types";

const workbookPath = resolve("workbook/SMK Attendance Master 2021-2026.xlsx");
const jsonPath = resolve("src/data/attendance-data.json");

const HEADLINE = {
  2021: { total: 28811, weekends: 51, elem: 11109, prek: 6456, nursery: 3450, volunteer: 6517, staff: 1279 },
  2022: { total: 32235, weekends: 51, elem: 13119, prek: 7180, nursery: 3942, volunteer: 6698, staff: 1296 },
  2023: { total: 37280, weekends: 52, elem: 15668, prek: 8312, nursery: 4788, volunteer: 6976, staff: 1536 },
  2024: { total: 37604, weekends: 52, elem: 15723, prek: 7796, nursery: 4968, volunteer: 7403, staff: 1714 },
  2025: { total: 36754, weekends: 52, elem: 15646, prek: 7399, nursery: 4619, volunteer: 7453, staff: 1637 },
  2026: { total: 32153, weekends: 49, elem: 13556, prek: 6143, nursery: 4801, volunteer: 6306, staff: 1347 },
} as const;

const MONTHLY_TOTALS: Record<number, number[]> = {
  2021: [2053, 1943, 1889, 2456, 2970, 2303, 1866, 3114, 2579, 3499, 2657, 1482],
  2022: [2673, 2862, 2941, 3121, 3357, 2212, 2347, 2703, 2722, 3041, 2517, 1739],
  2023: [2944, 2549, 2761, 4603, 3339, 3015, 2903, 2746, 3127, 3860, 3002, 2431],
  2024: [3027, 3011, 4309, 3029, 3079, 3439, 2775, 2811, 3750, 3073, 2795, 2506],
  2025: [2731, 2849, 3684, 3465, 2975, 3311, 2681, 3332, 2953, 2948, 3612, 2213],
  2026: [2668, 2793, 3410, 3362, 3520, 2420, 2305, 3054, 2503, 2479, 2966, 673],
};

const MONTHLY_WEEKENDS: Record<number, number[]> = {
  2021: [5, 4, 4, 4, 5, 4, 3, 5, 4, 5, 4, 4],
  2022: [5, 4, 4, 4, 5, 4, 4, 4, 4, 5, 4, 4],
  2023: [5, 4, 4, 5, 4, 4, 4, 4, 4, 5, 4, 5],
  2024: [4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5],
  2025: [4, 4, 5, 4, 4, 5, 4, 5, 4, 4, 5, 4],
  2026: [4, 4, 5, 4, 5, 4, 4, 5, 4, 4, 5, 1],
};

const MEMOS: Record<number, { elevateKids: number; elevateVolunteers: number; parents: number; awana: number; special: number; christmas: number }> = {
  2021: { elevateKids: 227, elevateVolunteers: 232, parents: 0, awana: 7466, special: 32, christmas: 40 },
  2022: { elevateKids: 340, elevateVolunteers: 311, parents: 0, awana: 8593, special: 427, christmas: 0 },
  2023: { elevateKids: 324, elevateVolunteers: 301, parents: 0, awana: 8788, special: 741, christmas: 0 },
  2024: { elevateKids: 485, elevateVolunteers: 325, parents: 0, awana: 10769, special: 265, christmas: 63 },
  2025: { elevateKids: 472, elevateVolunteers: 284, parents: 0, awana: 7742, special: 0, christmas: 47 },
  2026: { elevateKids: 320, elevateVolunteers: 209, parents: 41, awana: 4014, special: 0, christmas: 0 },
};

const PACE = {
  2021: 28626,
  2022: 32048,
  2023: 36532,
  2024: 36678,
  2025: 35316,
  2026: 32153,
} as const;

function sumYear(weekends: Weekend[], year: number) {
  const rows = weekends.filter((weekend) => weekend.year === year);
  const memo = {
    elevateKids: 0,
    elevateVolunteers: 0,
    parents: 0,
    awana: 0,
    special: 0,
    christmas: 0,
  };
  const monthly = Array.from({ length: 12 }, () => 0);
  const monthCounts = Array.from({ length: 12 }, () => 0);
  const counted = rows.filter((weekend) => weekend.counted);
  const totals = { total: 0, elem: 0, prek: 0, nursery: 0, volunteer: 0, staff: 0, weekends: counted.length };
  for (const weekend of rows) {
    memo.elevateKids += weekend.memo.elevateKids;
    memo.elevateVolunteers += weekend.memo.elevateVolunteers;
    memo.parents += weekend.memo.parentsOtherAdults;
    memo.awana += weekend.memo.awana;
    memo.special += weekend.memo.specialEvent;
    memo.christmas += weekend.memo.christmasEve;
  }
  for (const weekend of counted) {
    totals.total += weekend.total;
    totals.elem += weekend.elem;
    totals.prek += weekend.prek;
    totals.nursery += weekend.nursery;
    totals.volunteer += weekend.volunteer;
    totals.staff += weekend.staff;
    monthly[weekend.month - 1] += weekend.total;
    monthCounts[weekend.month - 1] += 1;
  }
  return { totals, monthly, monthCounts, memo };
}

describe("SMK master workbook", () => {
  const bytes = readFileSync(workbookPath);
  const parsed = parseWorkbookBytes(bytes, "SMK Attendance Master 2021-2026.xlsx");
  if (parsed.kind !== "master") throw new Error("expected master");
  const dataset = parsed.dataset;

  it("matches every annual total, category, and weekend count", () => {
    expect(dataset.weekends.filter((weekend) => weekend.counted)).toHaveLength(51 + 51 + 52 + 52 + 52 + 49);
    for (const year of [2021, 2022, 2023, 2024, 2025, 2026] as const) {
      const { totals } = sumYear(dataset.weekends, year);
      expect(totals, String(year)).toEqual(HEADLINE[year]);
    }
  });

  it("matches every monthly total and weekend count on the Summary and year tabs", () => {
    for (const year of [2021, 2022, 2023, 2024, 2025, 2026] as const) {
      const { monthly, monthCounts } = sumYear(dataset.weekends, year);
      expect(monthly, `${year} totals`).toEqual(MONTHLY_TOTALS[year]);
      expect(monthCounts, `${year} weekends`).toEqual(MONTHLY_WEEKENDS[year]);
    }
  });

  it("keeps memo rows out of the official total and matches the year tabs", () => {
    for (const year of [2021, 2022, 2023, 2024, 2025, 2026] as const) {
      const { memo, totals } = sumYear(dataset.weekends, year);
      expect(memo, String(year)).toEqual(MEMOS[year]);
      expect(totals.elem + totals.prek + totals.nursery + totals.volunteer + totals.staff).toBe(totals.total);
    }
  });

  it("matches the December 5–6, 2026 weekend exactly", () => {
    const weekend = dataset.weekends.find((item) => item.sunday === "2026-12-06");
    expect(weekend).toBeTruthy();
    expect(weekend?.total).toBe(673);
    expect(weekend?.elem).toBe(304);
    expect(weekend?.prek).toBe(103);
    expect(weekend?.nursery).toBe(112);
    expect(weekend?.volunteer).toBe(127);
    expect(weekend?.staff).toBe(27);
    expect(weekend?.memo.elevateKids).toBe(2);
    expect(weekend?.memo.parentsOtherAdults).toBe(2);
    expect(weekend?.threes).toBe(38);
    expect(weekend?.total).toBe(304 + 103 + 112 + 127 + 27);
  });

  it("locks apples-to-apples pace at the first 49 counted weekends", () => {
    const pace = applesToApples(dataset.weekends, 2026, "total", "all");
    for (const row of pace) {
      expect(row.weekends).toBe(49);
      expect(row.total).toBe(PACE[row.year as keyof typeof PACE]);
    }
  });

  it("parses all 154 anomalies with the workbook's category and status counts", () => {
    expect(dataset.anomalies).toHaveLength(154);
    const categories = new Map<string, number>();
    const statuses = new Map<string, number>();
    for (const anomaly of dataset.anomalies) {
      categories.set(anomaly.category, (categories.get(anomaly.category) ?? 0) + 1);
      statuses.set(anomaly.status, (statuses.get(anomaly.status) ?? 0) + 1);
    }
    expect(categories.get("Explained")).toBe(123);
    expect(categories.get("Error: corrected")).toBe(20);
    expect(categories.get("Filled from MP")).toBe(6);
    expect(categories.get("Unexplained")).toBe(5);
    expect(statuses.get("Ask staff")).toBe(5);
    expect(statuses.get("Corrected")).toBe(20);
    expect(statuses.get("Filled from MP")).toBe(6);

    const open = dataset.anomalies.filter((anomaly) => anomaly.category === "Unexplained");
    expect(open.map((anomaly) => anomaly.status)).toEqual(["Ask staff", "Ask staff", "Ask staff", "Ask staff", "Ask staff"]);
    expect(open.map((anomaly) => anomaly.date)).toEqual([null, "2024-02-04", "2023-08-06", "2026-06-07", "2026-03-29"]);

    const sheet = XLSX.read(bytes, { type: "buffer", cellDates: true }).Sheets.Anomalies;
    const rows = XLSX.utils.sheet_to_json<(string | number | Date | null)[]>(sheet, {
      header: 1,
      raw: true,
      defval: null,
    });
    const body = rows.slice(4).filter((row) => typeof row[0] === "number");
    expect(body).toHaveLength(154);
    body.forEach((row, index) => {
      const anomaly = dataset.anomalies[index];
      expect(anomaly.category).toBe(String(row[9]).trim());
      expect(anomaly.status).toBe(String(row[13]).trim());
      expect(anomaly.why).toBe(String(row[10] ?? "").replace(/\s+/g, " ").trim());
      if (typeof row[5] === "number") expect(anomaly.value).toBe(row[5]);
    });
  });

  it("records the 3's room shift from August 23, 2026", () => {
    const shifted = dataset.weekends.filter((weekend) => weekend.sunday >= "2026-08-23" && weekend.threes > 0);
    expect(shifted).toHaveLength(16);
    const roomLevel = shifted.filter((weekend) => weekend.threesRooms > 0);
    const roomCounts = roomLevel.map((weekend) => weekend.threesRooms).sort((a, b) => a - b);
    expect(roomLevel).toHaveLength(15);
    expect(roomCounts[0]).toBe(28);
    expect(roomCounts[roomCounts.length - 1]).toBe(50);
    expect(roomCounts.reduce((sum, count) => sum + count, 0) / roomCounts.length).toBeCloseTo(39.2, 5);
    const mp = shifted.find((weekend) => weekend.sunday === "2026-11-15");
    expect(mp?.threes).toBe(36);
    expect(mp?.threesRooms).toBe(0);
    for (const weekend of shifted) {
      expect(weekend.nursery).toBeGreaterThanOrEqual(weekend.threes);
      expect(weekend.tags).toContain("threes-in-nursery");
    }
    const before = dataset.weekends.filter((weekend) => weekend.year === 2026 && weekend.sunday < "2026-08-23" && weekend.threes > 0);
    expect(before.length).toBeGreaterThan(0);
    for (const weekend of before) expect(weekend.prek).toBeGreaterThanOrEqual(weekend.threes);
  });

  it("tags the confirmed special events with their workbook totals", () => {
    const expectTotal = (sunday: string, total: number, tag: string) => {
      const weekend = dataset.weekends.find((item) => item.sunday === sunday);
      expect(weekend?.total, sunday).toBe(total);
      expect(weekend?.tags, sunday).toContain(tag);
      expect(weekend?.outlier, sunday).toBe(true);
    };
    expectTotal("2022-12-04", 796, "winter-blast");
    expectTotal("2023-04-16", 850, "kids-blast");
    expectTotal("2023-05-07", 961, "kids-blast");
    expectTotal("2024-12-29", 86, "nursery-only");
    const easter = dataset.weekends.filter((weekend) => weekend.tags.includes("easter"));
    expect(easter.length).toBeGreaterThanOrEqual(5);
    expect(easter.every((weekend) => weekend.outlier)).toBe(true);
  });

  it("keeps Easter 2025 holiday hours as named services, not a blank Sunday", () => {
    const weekend = dataset.weekends.find((item) => item.sunday === "2025-04-20");
    expect(weekend?.services.sun9.elem).toBe(0);
    expect(weekend?.services.sun1045.elem).toBe(0);
    expect(weekend?.extraServices?.map((service) => service.name)).toEqual(["Sun 8:00 AM", "Sun 9:30 AM", "Sun 11:00 AM"]);
    const byName = new Map((weekend?.extraServices ?? []).map((service) => [service.name, service]));
    expect(byName.get("Sun 8:00 AM")).toMatchObject({ elem: 74, prek: 23, nursery: 16, volunteer: 48, staff: 15 });
    expect(byName.get("Sun 9:30 AM")).toMatchObject({ elem: 165, prek: 84, nursery: 64, volunteer: 77, staff: 15 });
    expect(byName.get("Sun 11:00 AM")).toMatchObject({ elem: 184, prek: 71, nursery: 32, volunteer: 65, staff: 15 });
    const extraTotal = (weekend?.extraServices ?? []).reduce(
      (sum, service) => sum + service.elem + service.prek + service.nursery + service.volunteer + service.staff,
      0,
    );
    const other = weekend?.services.other;
    expect(extraTotal).toBe((other?.elem ?? 0) + (other?.prek ?? 0) + (other?.nursery ?? 0) + (other?.volunteer ?? 0) + (other?.staff ?? 0));
  });

  it("keeps service slices, including historical service times, inside the weekend total", () => {
    for (const weekend of dataset.weekends) {
      if (!weekend.counted) continue;
      const services = [weekend.services.sat5, weekend.services.sun9, weekend.services.sun1045, weekend.services.other];
      const total = services.reduce(
        (sum, slice) => sum + slice.elem + slice.prek + slice.nursery + slice.volunteer + slice.staff,
        0,
      );
      expect(total, weekend.sunday).toBe(weekend.total);
      const extraTotal = (weekend.extraServices ?? []).reduce(
        (sum, service) => sum + service.elem + service.prek + service.nursery + service.volunteer + service.staff,
        0,
      );
      const otherSlice = weekend.services.other;
      expect(extraTotal, weekend.sunday).toBe(otherSlice.elem + otherSlice.prek + otherSlice.nursery + otherSlice.volunteer + otherSlice.staff);
      const roomVols = services.reduce(
        (sum, slice) => sum + slice.volNursery + slice.volPrek + slice.volElem + slice.volCheckin + slice.volOther,
        0,
      );
      expect(roomVols, weekend.sunday).toBe(weekend.volunteer);
    }
  });

  it("matches the committed JSON used by the dashboard", () => {
    const committed = JSON.parse(readFileSync(jsonPath, "utf8")) as Dataset;
    const shippedBySunday = new Map(committed.weekends.map((weekend) => [weekend.sunday, weekend]));
    for (const weekend of dataset.weekends) {
      const shipped = shippedBySunday.get(weekend.sunday);
      expect(shipped, weekend.sunday).toBeTruthy();
      // The workbook copy in the repo still marks guests and Elevate out of the grid.
      // The shipped JSON counts both, and kids per volunteer stays on the room counts.
      const countedExtra = (shipped!.guests ?? 0) + (shipped!.elevateKids ?? 0) + (shipped!.elevateVolunteers ?? 0);
      expect(shipped!.total, weekend.sunday).toBe(weekend.total + countedExtra);
      expect(shipped!.kids, weekend.sunday).toBe(weekend.kids);
      expect(shipped!.volunteer, weekend.sunday).toBe(weekend.volunteer);
      expect(weekend.memo.elevateKids, weekend.sunday).toBe(shipped!.elevateKids ?? 0);
      expect(weekend.memo.elevateVolunteers, weekend.sunday).toBe(shipped!.elevateVolunteers ?? 0);
    }
    const extra = committed.weekends.filter((weekend) => !dataset.weekends.some((item) => item.sunday === weekend.sunday));
    expect(extra.map((weekend) => weekend.sunday)).toEqual(["2026-12-13"]);
    expect(extra[0]?.total).toBe(738);
    expect(extra[0]?.guests).toBe(85);
    expect(extra[0]?.elevateKids).toBe(3);
    const countedYears = [2021, 2022, 2023, 2024, 2025, 2026] as const;
    const expected = { 2021: 29289, 2022: 33085, 2023: 38016, 2024: 38414, 2025: 37510, 2026: 33461 };
    for (const year of countedYears) {
      const rows = committed.weekends.filter((weekend) => weekend.year === year && weekend.counted);
      const total = rows.reduce((sum, weekend) => sum + weekend.total, 0);
      expect(total, String(year)).toBe(expected[year]);
      if (year === 2026) {
        expect(rows).toHaveLength(50);
        expect(total / rows.length).toBeCloseTo(669.2, 1);
        expect(rows.find((weekend) => weekend.sunday === "2026-12-06")?.total).toBe(677);
        expect(rows.find((weekend) => weekend.sunday === "2026-12-13")?.total).toBe(738);
        expect(committed.weekends.find((weekend) => weekend.sunday === "2021-04-04")?.total).toBe(834);
        expect(committed.weekends.find((weekend) => weekend.sunday === "2022-04-17")?.total).toBe(1001);
        expect(committed.weekends.find((weekend) => weekend.sunday === "2022-04-24")?.total).toBe(841);
        expect(committed.weekends.find((weekend) => weekend.sunday === "2022-11-27")?.total).toBe(835);
        expect(committed.weekends.find((weekend) => weekend.sunday === "2023-10-22")?.total).toBe(793);
      }
    }
    expect(committed.anomalies.map((anomaly) => [anomaly.id, anomaly.category, anomaly.status, anomaly.date, anomaly.value])).toEqual(
      dataset.anomalies.map((anomaly) => [anomaly.id, anomaly.category, anomaly.status, anomaly.date, anomaly.value]),
    );
    const easter = committed.weekends.find((weekend) => weekend.sunday === "2025-04-20");
    expect(easter?.extraServices?.map((service) => [service.name, service.elem + service.prek + service.nursery + service.volunteer + service.staff])).toEqual([
      ["Sun 8:00 AM", 176],
      ["Sun 9:30 AM", 405],
      ["Sun 11:00 AM", 367],
    ]);
  });
});

describe("weekly sheet upload", () => {
  it("reads a weekend grid and keeps memo rows out of the total", () => {
    const rows: (string | number | null)[][] = [
      ["SMK Weekend Attendance", null, null, null, null, null, null, null],
      ["12/5/2026", null, null, null, null, null, "12/6/2026", null],
      [],
      [null, "Sat 5:00 PM", null, null, null, null, "Sun 9:00 AM", null, null, null, null, null, "Sun 10:45 AM"],
      [null, "Children", "Gravity", "Adults", null, null, "Children", "Student", "Adults", null, null, null, "Children", "Gravity", "Adults"],
      ["Nursery"],
      ["116 Infants", 4, 0, 2, null, null, 10, 1, 4, null, null, null, 12, 0, 5],
      ["111 - 3's", 5, 1, 2, null, null, 8, 0, 3, null, null, null, 9, 1, 3],
      ["Preschool"],
      ["4s", 6, 1, 2, null, null, 14, 2, 4, null, null, null, 16, 1, 4],
      ["Elementary"],
      ["1st Grade", 8, 2, 2, null, null, 20, 3, 4, null, null, null, 22, 2, 5],
      ["Check-In"],
      ["Check-In", 1, 0, 3, null, null, 2, 0, 4, null, null, null, 2, 0, 5],
      ["Staff"],
      ["Nursery", 1, 0, 0, null, null, 2, 0, 0, null, null, null, 2, 0, 0],
      ["Elementary", 0, 1, 0, null, null, 0, 2, 0, null, null, null, 0, 1, 0],
      ["Elevate"],
      ["Elevate", 0, 0, 0, null, null, 0, 0, 0, null, null, null, 2, 0, 1],
      ["Parents"],
      ["Parents / Other Adults", 0, 0, 0, null, null, 0, 0, 0, null, null, null, 2, 0, 0],
      ["Weekend Totals", null, null, null, null, null, null, null, null, null, null, null, null, null, 120],
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
    const file = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const parsed = parseWorkbookBytes(file, "SMK Weekend Attendance 12.5.26 and 12.6.26.xlsx");
    expect(parsed.kind).toBe("weekly");
    if (parsed.kind !== "weekly") return;
    const weekend = parsed.weekend;
    expect(weekend.sunday).toBe("2026-12-06");
    expect(weekend.saturday).toBe("2026-12-05");
    // Kids: nursery 4+5+10+8+12+9 = 48, prek 6+14+16 = 36, elem 8+20+22 = 50
    expect(weekend.nursery).toBe(48);
    expect(weekend.prek).toBe(36);
    expect(weekend.elem).toBe(50);
    expect(weekend.threes).toBe(5 + 8 + 9);
    // Room volunteers 54 (gravity + adults) plus check-in 17.
    expect(weekend.volunteer).toBe(71);
    expect(weekend.staff).toBe(9);
    expect(weekend.memo.elevateKids).toBe(2);
    expect(weekend.memo.elevateVolunteers).toBe(1);
    expect(weekend.memo.parentsOtherAdults).toBe(2);
    expect(weekend.total).toBe(weekend.elem + weekend.prek + weekend.nursery + weekend.volunteer + weekend.staff);
    expect(weekend.tags).toContain("threes-in-nursery");
    expect(weekend.total).not.toBe(weekend.total + weekend.memo.elevateKids);
  });
});
