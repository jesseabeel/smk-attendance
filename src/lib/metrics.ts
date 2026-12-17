import type { Filters, MetricKey, ServiceFilter, ServiceKey, Weekend } from "./types";

export function metricValue(weekend: Weekend, metric: MetricKey, service: ServiceFilter): number {
  if (service === "all") {
    if (metric === "total") return weekend.total;
    if (metric === "kids") return weekend.kids;
    if (metric === "elem") return weekend.elem;
    if (metric === "prek") return weekend.prek;
    if (metric === "nursery") return weekend.nursery;
    if (metric === "volunteer") return weekend.volunteer;
    return weekend.staff;
  }
  const slice = weekend.services[service];
  if (metric === "total") {
    return (
      slice.elem +
      slice.prek +
      slice.nursery +
      slice.volunteer +
      slice.staff +
      (slice.guests ?? 0) +
      (slice.elevateKids ?? 0) +
      (slice.elevateVolunteers ?? 0) +
      (slice.awanaCounted ?? 0) +
      (slice.specialCounted ?? 0)
    );
  }
  if (metric === "kids") return slice.elem + slice.prek + slice.nursery;
  if (metric === "elem") return slice.elem;
  if (metric === "prek") return slice.prek;
  if (metric === "nursery") return slice.nursery;
  if (metric === "volunteer") return slice.volunteer;
  return slice.staff;
}

export function countedWeekends(weekends: Weekend[]): Weekend[] {
  return weekends.filter((weekend) => weekend.counted);
}

export function applyRange(weekends: Weekend[], filters: Filters): Weekend[] {
  return countedWeekends(weekends).filter((weekend) => {
    if (filters.year !== "all" && weekend.year !== filters.year) return false;
    if (filters.from && weekend.sunday < filters.from) return false;
    if (filters.to && weekend.sunday > filters.to) return false;
    return true;
  });
}

/** Official totals stay in range. Trends drop special-event outliers when that toggle is on. */
export function applyTrend(weekends: Weekend[], filters: Filters): Weekend[] {
  const ranged = applyRange(weekends, filters);
  if (!filters.excludeOutliers) return ranged;
  return ranged.filter((weekend) => !weekend.outlier);
}

export function applyFilters(weekends: Weekend[], filters: Filters): Weekend[] {
  return applyTrend(weekends, filters);
}

export function sumBy(weekends: Weekend[], metric: MetricKey, service: ServiceFilter): number {
  return weekends.reduce((sum, weekend) => sum + metricValue(weekend, metric, service), 0);
}

export function average(weekends: Weekend[], metric: MetricKey, service: ServiceFilter): number | null {
  if (weekends.length === 0) return null;
  return sumBy(weekends, metric, service) / weekends.length;
}

export function rollingAverage(values: number[], window: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let index = 0; index < values.length; index += 1) {
    sum += values[index];
    if (index >= window) sum -= values[index - window];
    out.push(index >= window - 1 ? sum / window : null);
  }
  return out;
}

export interface PaceYear {
  year: number;
  weekends: number;
  total: number;
  average: number;
  through: string | null;
  deltaVsFocus: number | null;
}

/** Same count of counted weekends, earliest Sundays first, so partial years compare fairly. */
export function applesToApples(weekends: Weekend[], focusYear: number, metric: MetricKey, service: ServiceFilter): PaceYear[] {
  const byYear = new Map<number, Weekend[]>();
  for (const weekend of countedWeekends(weekends)) {
    const list = byYear.get(weekend.year) ?? [];
    list.push(weekend);
    byYear.set(weekend.year, list);
  }
  for (const list of byYear.values()) list.sort((a, b) => (a.sunday < b.sunday ? -1 : 1));
  const focus = byYear.get(focusYear) ?? [];
  const count = focus.length;
  const focusTotal = sumBy(focus, metric, service);
  const years = [...byYear.keys()].sort();
  return years.map((year) => {
    const slice = (byYear.get(year) ?? []).slice(0, count);
    const total = sumBy(slice, metric, service);
    return {
      year,
      weekends: slice.length,
      total,
      average: slice.length ? total / slice.length : 0,
      through: slice.at(-1)?.sunday ?? null,
      deltaVsFocus: year === focusYear || focusTotal === 0 ? null : total === 0 ? null : focusTotal / total - 1,
    };
  });
}

export function monthlyMatrix(weekends: Weekend[], metric: MetricKey, service: ServiceFilter) {
  const cells = new Map<string, { total: number; weekends: number }>();
  for (const weekend of weekends) {
    const key = `${weekend.year}-${weekend.month}`;
    const cell = cells.get(key) ?? { total: 0, weekends: 0 };
    cell.total += metricValue(weekend, metric, service);
    cell.weekends += 1;
    cells.set(key, cell);
  }
  return cells;
}

export function kidVolunteerRatio(kids: number, volunteers: number): number | null {
  if (volunteers <= 0) return null;
  return kids / volunteers;
}

export interface AgeRatio {
  label: string;
  kids: number;
  volunteers: number;
  ratio: number | null;
  band: [number, number];
  tone: "deep" | "good" | "watch" | "thin";
}

export function ageRatios(weekends: Weekend[], service: ServiceFilter): AgeRatio[] {
  const groups = [
    { label: "Nursery", kids: "nursery" as const, vols: "volNursery" as const, band: [2, 4] as [number, number] },
    { label: "Preschool", kids: "prek" as const, vols: "volPrek" as const, band: [5, 6] as [number, number] },
    { label: "Elementary", kids: "elem" as const, vols: "volElem" as const, band: [8, 10] as [number, number] },
  ];
  return groups.map((group) => {
    let kids = 0;
    let volunteers = 0;
    for (const weekend of weekends) {
      if (service === "all") {
        kids += weekend[group.kids];
        volunteers +=
          weekend.services.sat5[group.vols] +
          weekend.services.sun9[group.vols] +
          weekend.services.sun1045[group.vols] +
          weekend.services.other[group.vols];
      } else {
        const slice = weekend.services[service];
        kids += slice[group.kids];
        volunteers += slice[group.vols];
      }
    }
    const ratio = kidVolunteerRatio(kids, volunteers);
    return { label: group.label, kids, volunteers, ratio, band: group.band, tone: ratioTone(ratio, group.band) };
  });
}

export function ratioTone(ratio: number | null, band: [number, number]): AgeRatio["tone"] {
  if (ratio == null) return "watch";
  if (ratio < band[0]) return "deep";
  if (ratio <= band[1]) return "good";
  if (ratio <= band[1] * 1.15) return "watch";
  return "thin";
}

export function overallHealth(ages: AgeRatio[]): { tone: AgeRatio["tone"]; label: string } {
  if (ages.some((age) => age.tone === "thin")) {
    const name = ages.find((age) => age.tone === "thin")?.label ?? "a classroom";
    return { tone: "thin", label: `Thin · ${name}` };
  }
  if (ages.some((age) => age.tone === "watch")) {
    const name = ages.find((age) => age.tone === "watch")?.label ?? "a classroom";
    return { tone: "watch", label: `Watch · ${name}` };
  }
  if (ages.every((age) => age.tone === "deep" || age.tone === "good")) {
    return { tone: "good", label: "Healthy" };
  }
  return { tone: "watch", label: "Watch" };
}

export function lastN<T>(items: T[], count: number): T[] {
  return items.slice(Math.max(0, items.length - count));
}

export function serviceKeysFor(service: ServiceFilter): ServiceKey[] {
  if (service === "all") return ["sat5", "sun9", "sun1045", "other"];
  return [service];
}

export interface RetentionWindow {
  sunday: string;
  label: string;
  eventKids: number;
  beforeAvg: number | null;
  afterAvg: number | null;
  afterVsBefore: number | null;
}

export function retentionAround(
  weekends: Weekend[],
  sunday: string,
  label: string,
  metric: MetricKey,
  service: ServiceFilter,
): RetentionWindow | null {
  const index = weekends.findIndex((weekend) => weekend.sunday === sunday);
  if (index < 0) return null;
  const before = weekends.slice(Math.max(0, index - 4), index);
  const after = weekends.slice(index + 2, index + 5);
  const beforeAvg = average(before, metric, service);
  const afterAvg = average(after, metric, service);
  return {
    sunday,
    label,
    eventKids: metricValue(weekends[index], metric, service),
    beforeAvg,
    afterAvg,
    afterVsBefore: beforeAvg && afterAvg != null && beforeAvg !== 0 ? afterAvg / beforeAvg - 1 : null,
  };
}

export function seasonDip(
  weekends: Weekend[],
  year: number,
  metric: MetricKey,
  service: ServiceFilter,
): { spring: number | null; summer: number | null; delta: number | null; springN: number; summerN: number } {
  const spring = weekends.filter((weekend) => weekend.year === year && weekend.month >= 3 && weekend.month <= 5);
  const summer = weekends.filter((weekend) => weekend.year === year && weekend.month >= 6 && weekend.month <= 8);
  const springAvg = average(spring, metric, service);
  const summerAvg = average(summer, metric, service);
  return {
    spring: springAvg,
    summer: summerAvg,
    delta: springAvg && summerAvg != null && springAvg !== 0 ? summerAvg / springAvg - 1 : null,
    springN: spring.length,
    summerN: summer.length,
  };
}

export function shiftAdjustedKids(weekend: Weekend): { nursery: number; prek: number; elem: number } {
  if (weekend.sunday >= "2026-08-23" && weekend.threes > 0) {
    return {
      nursery: Math.max(0, weekend.nursery - weekend.threes),
      prek: weekend.prek + weekend.threes,
      elem: weekend.elem,
    };
  }
  return { nursery: weekend.nursery, prek: weekend.prek, elem: weekend.elem };
}
